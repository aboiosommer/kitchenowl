import { collection, doc, getDocFromServer, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore';
import { profileReference } from './profiles.js';

export const priorities = ['urgent', 'normal', 'low'];
export const cancellationReasons = {
  unneeded:'لم نعد بحاجة إليه', at_home:'متوفر في المنزل', mistake:'أُضيف بالخطأ',
  expensive:'السعر مرتفع', alternative:'تم اختيار بديل', other:'سبب آخر',
};
const day=86_400_000, kuwaitOffset=3_600_000*3;
const cycleOf = item => item.cycle ?? 'legacy';

export function kuwaitDate(now = Date.now()) {
  return new Date(Number(now) + kuwaitOffset).toISOString().slice(0,10);
}
export function kuwaitDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date=new Date(value+'T00:00:00+03:00');
  return Number.isFinite(date.valueOf()) && kuwaitDate(date)===value ? date : null;
}
export function dueDate(option, custom, now = Date.now()) {
  if (option==='none') return null;
  if (option==='custom') return kuwaitDay(custom);
  const initial=kuwaitDay(kuwaitDate(now));
  if (option==='month') {
    const local=new Date(initial.valueOf()+kuwaitOffset);
    const y=local.getUTCFullYear(), m=local.getUTCMonth()+1, d=local.getUTCDate();
    const max=new Date(Date.UTC(y,m+1,0)).getUTCDate();
    return new Date(Date.UTC(y,m,Math.min(d,max))-kuwaitOffset);
  }
  const days={tomorrow:1,three:3,week:7}[option];
  return days ? new Date(initial.valueOf()+days*day) : null;
}
export function isDue(item, now = Date.now()) {
  return item.status==='postponed' && Boolean(item.postponement?.dueAt) &&
    item.postponement.dueAt.toMillis() <= Number(now);
}
export function parseFils(input) {
  const ascii=input.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0)%16)).replace(/[٫,]/g,'.');
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(ascii)) return null;
  const [whole,part='']=ascii.split('.');
  return Number(whole)*1000+Number(part.padEnd(3,'0'));
}

function sameRevision(current, expected) {
  return current.status===expected.status && cycleOf(current)===cycleOf(expected) &&
    (current.revision ?? 0)===(expected.revision ?? 0) &&
    Boolean(current.updatedAt?.isEqual(expected.updatedAt));
}
function activityPayload(itemId,current,next,uid,timestamp,kind) {
  const settingsChanged=kind==='edited' && ((current.priority ?? 'normal')!==next.priority || (current.notes ?? '')!==next.notes);
  return {
        ...(next.lastChange?.name ? {actorName:next.lastChange.name} : {}),
        ...(settingsChanged ? {changes:{previousPriority:current.priority ?? 'normal',
          priority:next.priority,previousNote:current.notes ?? '',note:next.notes}} : {}),
        itemId,itemName:next.name,cycle:cycleOf(next),revision:next.revision,
        actorUid:uid,at:timestamp,kind,from:current?.status ?? null,to:next.status,
        previousQuantity:current?.quantity ?? null,quantity:next.quantity,
        previousUnit:current?.unit ?? null,unit:next.unit,priority:next.priority,
        postponement:next.postponement,cancellation:next.cancellation,spending:next.spending,
  };
}
async function trustedActor(transaction, db, target, uid, kind, revision) {
  const profile = await transaction.get(profileReference(db,target.parent.parent.path,uid));
  return {uid, name:profile.data()?.displayName ?? null, kind, revision};
}
async function commitChange(db, target, uid, expected, change, command) {
  if (!uid) return 'conflict';
  const activity=collection(target.parent.parent,'activity');
  const event=command?.operationId ? doc(activity,command.operationId) : doc(activity);
  const newCycle = doc(collection(target,'purchases')).id;
  try {
    return await runTransaction(db, async transaction => {
      if(command?.replay) {
        const previous=(await transaction.get(event)).data();
        if(previous) return previous.actorUid===uid && previous.itemId===target.id &&
          ['added','repeated'].includes(previous.kind) && previous.quantity===command.selection.quantity &&
          previous.unit===command.selection.unit ? 'already-applied' : 'conflict';
      }
      const [itemSnapshot, profileSnapshot] = await Promise.all([
        transaction.get(target),
        transaction.get(profileReference(db,target.parent.parent.path,uid)),
      ]);
      const current=itemSnapshot.data();
      if (expected && (!current || !sameRevision(current,expected))) return 'conflict';
      const outcome=change(current,newCycle);
      if (typeof outcome==='string') return outcome;
      const {kind,changes}=outcome;
      const revision=(current?.revision ?? 0)+1;
      const lastChange={uid,name:profileSnapshot.data()?.displayName ?? null,kind,revision};
      const timestamp=serverTimestamp();
      const next={
        priority:'normal',notes:'',postponement:null,cancellation:null,spending:null,
        ...current,...changes,updatedAt:timestamp,revision,eventId:event.id,lastChange,
      };
      delete next.recentReceipt;
      if (kind==='repeated') transaction.set(doc(target,'purchases',cycleOf(current)),current);
      transaction.set(target,next);
      transaction.set(event,activityPayload(target.id,current,next,uid,timestamp,kind));
      return kind;
    });
  } catch (error) {
    // Some SDKs report a rules rejection for a racing commit before retrying.
    if (error.code!=='permission-denied' && error.code!=='aborted') throw error;
    // A losing transaction can be rejected before the winner is visible.
    // Only classify a race after reading an authoritative replacement revision.
    const waits = expected ? [0, 40, 120, 280] : [0];
    for (const wait of waits) {
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      const current=(await getDocFromServer(target)).data();
      if (current && (!expected || !sameRevision(current,expected))) return 'conflict';
    }
    throw error;
  }
}
export function saveShoppingItem(db,target,item,selection,uid,expected,command) {
  const {quantity,unit}=selection;
  const selected=selection.commercialPreference?{commercialPreference:selection.commercialPreference}:{};
  return commitChange(db,target,uid,expected,(current,cycle)=>{
    if (!current) return {kind:'added',changes:{name:item.name,category:item.category,...selected,quantity,unit,status:'pending',addedBy:uid,completedBy:null,cycle}};
    if (current.status==='pending') return 'already-pending';
    if (current.status==='postponed' || current.status==='cancelled') return 'restore-required';
    if (!expected || current.status!=='completed') return 'conflict';
    return {kind:'repeated',changes:{...selected,quantity,unit,status:'pending',completedBy:null,cycle,spending:null}};
  },command ? {...command,selection} : undefined);
}
const eligible = {
  edited:['pending','postponed'], completed:['pending','postponed'], postponed:['pending','postponed'],
  cancelled:['pending','postponed'], restored:['postponed','cancelled'], undone:['completed'],
};
function recordTransition(current,uid,action,details) {
  if (!current || !eligible[action]?.includes(current.status)) return 'conflict';
  const timestamp=serverTimestamp();
  switch(action) {
    case 'edited': {
      const {quantity,unit,priority,notes}=details;
      if (quantity===current.quantity && unit===current.unit && priority===(current.priority ?? 'normal') && notes===(current.notes ?? '')) return 'unchanged';
      return {quantity,unit,priority,notes};
    }
    case 'completed':
      return {status:'completed',completedBy:uid,postponement:null,spending:details.spending ?? null};
    case 'postponed':
      return {status:'postponed',postponement:{actorUid:uid,at:timestamp,from:current.status,dueAt:details.due ? Timestamp.fromDate(details.due) : null,reason:details.reason ?? ''}};
    case 'cancelled':
      return {status:'cancelled',postponement:null,cancellation:{actorUid:uid,at:timestamp,from:current.status,reason:details.reason || null,explanation:details.explanation ?? ''}};
    case 'restored':
      return {status:'pending',postponement:null,cancellation:null};
    case 'undone':
      return {status:'pending',completedBy:null,spending:null};
    default:
      return 'conflict';
  }
}
export function actOnShoppingItem(db,target,uid,expected,action,details={}) {
  if (!expected) return Promise.resolve('conflict');
  return commitChange(db,target,uid,expected,current=>{
    const changes=recordTransition(current,uid,action,details);
    return typeof changes==='string' ? changes : {kind:action,changes};
  });
}
export function transitionShoppingItem(db,target,uid,expected) {
  return actOnShoppingItem(db,target,uid,expected,expected?.status==='completed'?'undone':'completed');
}

export function receiptItemMilli(line,itemUnit) {
  if(!line || line.quantityMilli<=0) return null;
  if(line.unit===itemUnit) return line.quantityMilli;
  if(line.unit==='كغ'&&itemUnit==='غرام') return line.quantityMilli*1000;
  if(line.unit==='غرام'&&itemUnit==='كغ'&&line.quantityMilli%1000===0) return line.quantityMilli/1000;
  return null;
}

export async function reconcilePurchase(db,itemRef,receiptRef,lineIndex,uid,expected,{genericConfirmed=false}={}) {
  if(!uid||!expected||!['pending','postponed'].includes(expected.status))return 'conflict';
  const lineRef=doc(receiptRef,'lines',String(lineIndex));
  const marker=doc(receiptRef,'applied',String(lineIndex));
  const event=doc(collection(itemRef.parent.parent,'activity'));
  return runTransaction(db,async transaction=>{
    const [used,receiptDoc,lineDoc,currentDoc]=await Promise.all([
      transaction.get(marker),transaction.get(receiptRef),transaction.get(lineRef),transaction.get(itemRef),
    ]);
    if(used.exists())return 'already-applied';
    const receipt=receiptDoc.data(),line=lineDoc.data(), current=currentDoc.data();
    if(!current||!sameRevision(current,expected)||receipt?.schema!==2||receipt.status!=='approved'||
      receipt.importedBy!==uid||!line||(!genericConfirmed && line.genericId!==itemRef.id))return 'conflict';
    const ordered=Math.round(current.quantity*1000);
    const purchased=receiptItemMilli(line,current.unit);
    if(!Number.isSafeInteger(ordered)||ordered<=0||current.quantity!==ordered/1000||!purchased)return 'incompatible';
    const full=purchased>=ordered;
    const proof={receiptId:receiptRef.id,lineIndex,confirmed:genericConfirmed};
    const timestamp=serverTimestamp(),revision=(current.revision??0)+1;
    const eventKind=full?'completed':'edited';
    const lastChange=await trustedActor(transaction,db,itemRef,uid,eventKind,revision);
    const next={priority:'normal',notes:'',postponement:null,cancellation:null,spending:null,...current,
      updatedAt:timestamp,revision,eventId:event.id,recentReceipt:proof,lastChange,
      ...(full?{status:'completed',completedBy:receipt.purchaserUid,postponement:null}:{quantity:(ordered-purchased)/1000}),
    };
    transaction.set(itemRef,next);
    transaction.set(event,{...activityPayload(itemRef.id,current,next,uid,timestamp,eventKind),receipt:proof});
    transaction.set(marker,{itemId:itemRef.id,actorUid:uid,at:timestamp,revision});
    return full?'completed':'partial';
  });
}
