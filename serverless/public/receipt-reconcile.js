import { collection, doc, getDocFromServer, getDocsFromServer, limit, query } from 'firebase/firestore';
import { linkManualExpense } from './receipt-store.js';
import { receiptItemMilli, reconcilePurchase } from './purchases.js';

const byId=id=>document.getElementById(id);
const number=new Intl.NumberFormat('ar-KW',{maximumFractionDigits:3});

export function initializeReconciliation({db,auth, household,open,items,manualEntries}) {
  const dialog=byId('reconcileDialog');
  const status=byId('reconcileStatus');
  const receiptScope=collection(db,household+'/receipts');
  let receiptRef, sourceRows=[], priorExpenses=[], session=0;
  byId('closeReconcile').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    session++; receiptRef=null; sourceRows=[];priorExpenses=[];
    byId('reconcileLine').replaceChildren();byId('reconcileTarget').replaceChildren();status.textContent='';
  });
  function currentLine() {
    return sourceRows.find(row=>row.index===byId('reconcileLine').value);
  }
  function currentItem() {
    return items().find(item=>item.id===byId('reconcileTarget').value);
  }
  function preview() {
    const line=currentLine(),item=currentItem();
    const root=byId('reconcilePreview');
    const admitted=receiptItemMilli(line,item?.unit);
    if(!line||!item){
      root.textContent=line?'لا يرتبط هذا السطر بالقائمة حتى تختار غرضاً.':'';
      byId('applyReconcile').disabled=true;
      return;
    }
    if(!admitted){
      root.textContent='الوحدة أو الكمية غير متوافقة. سيبقى سجل الفاتورة محفوظاً.';
      byId('applyReconcile').disabled=true;
      return;
    }
    const remaining=Math.max(0,Math.round(item.quantity*1000)-admitted);
    root.textContent=remaining?'ستبقى '+number.format(remaining/1000)+' '+item.unit+' في قائمة المشتريات.':
      'سيُسجّل هذا الغرض كمشترى باسم الشخص المحدد في الفاتورة.';
    byId('applyReconcile').disabled=false;
  }
  function chooseLine() {
    const line=currentLine();
    const list=items().filter(item=>['pending','postponed'].includes(item.status));
    const select=byId('reconcileTarget');
    select.replaceChildren(new Option('غرض غير مخطط له أو لا حاجة للربط',''),
      ...list.map(item=>new Option(item.name+' · '+number.format(item.quantity)+' '+item.unit,item.id)));
    if(line?.genericId && list.some(item=>item.id===line.genericId)) select.value=line.genericId;
    const matching=priorExpenses.filter(expense=>line && expense.spending.totalFils===line.totalFils && line.totalFils>0);
    byId('reconcileExpense').replaceChildren(new Option('اختر مصروفاً سابقاً',''),
      ...matching.map((expense,index)=>new Option(expense.name+' · '+expense.spending.retailer,
        String(priorExpenses.indexOf(expense)))));
    byId('applyExpenseLink').disabled=!matching.length;
    preview();
  }
  byId('applyExpenseLink').onclick=async()=>{
    const line=currentLine(), selected=byId('reconcileExpense').value, uid=auth.currentUser?.uid;
    if(!line||!selected||!uid||!receiptRef)return;
    const expense=priorExpenses[Number(selected)], view=session;
    if(!expense)return;
    try {
      await linkManualExpense(db,receiptScope,receiptRef.id,Number(line.index),expense,uid);
      if(view!==session)return;
      status.textContent='تمّ الربط. سيُحتسب المبلغ في الفاتورة فقط.';
      priorExpenses=priorExpenses.filter(entry=>entry!==expense);
      chooseLine();
    } catch {
      if(view===session)status.textContent='تعذر الربط. تحقّق من المبلغ أو من ربط سابق.';
    }
  };
  byId('reconcileLine').onchange=chooseLine;
  byId('reconcileTarget').onchange=preview;
  byId('reconcileForm').onsubmit=async event=>{
    event.preventDefault();
    const line=currentLine(), target=currentItem();
    const active=session, uid=auth.currentUser?.uid;
    if(!line||!target||!uid||!receiptRef)return;
    const apply=byId('applyReconcile');
    apply.disabled=true;status.textContent='جارٍ تحديث القائمة…';
    try {
      const outcome=await reconcilePurchase(db,doc(db,household+'/items',target.id),receiptRef,Number(line.index),uid,target,{genericConfirmed:line.genericId!==target.id});
      if(active!==session)return;
      status.textContent={completed:'تم تسجيل الغرض كمشترى.',partial:'تم خصم الكمية المشتراة.',conflict:'تغيّر الغرض. راجع القائمة المحدثة.',
        'already-applied':'تم ربط هذا السطر سابقاً.',incompatible:'الوحدة أو الكمية غير متوافقة.'}[outcome];
      if(['completed','partial','already-applied'].includes(outcome)) {
        sourceRows=sourceRows.filter(row=>row.index!==line.index);
        const option=[...byId('reconcileLine').options].find(entry=>entry.value===line.index);
        option?.remove();
        chooseLine();
      } else preview();
    } catch {
      if(active===session){status.textContent='تعذر تحديث القائمة. يمكنك إعادة المحاولة بأمان.';preview();}
    }
  };
  return async id=>{
    const active=++session, uid=auth.currentUser?.uid;
    receiptRef=doc(receiptScope,id);
    byId('reconcileLine').replaceChildren();byId('reconcileTarget').replaceChildren();
    byId('reconcileForm').hidden=true;
    byId('reconcileExpenses').hidden=true;
    status.textContent='جارٍ تحميل الأسطر…';
    open(dialog);
    const valid=()=>active===session&&dialog.open&&auth.currentUser?.uid===uid;
    try {
      const [receipt,snapshot]=await Promise.all([getDocFromServer(receiptRef),
        getDocsFromServer(query(collection(receiptRef,'lines'),limit(112)))]);
      const expenses=receipt.data()?.day?await manualEntries(receipt.data().day.slice(0,7)).catch(()=>[]):[];
      if(valid())priorExpenses=expenses;
      if(!valid())return;
      if(receipt.data()?.status!=='approved'||receipt.data().importedBy!==uid){
        status.textContent='يمكن لمن اعتمد الفاتورة تحديث القائمة من هذا السجل.';
        return;
      }
      sourceRows=snapshot.docs.map(line=>({index:line.id,...line.data()})).filter(line=>line.quantityMilli>0)
        .sort((a,b)=>Number(a.index)-Number(b.index));
      byId('reconcileLine').replaceChildren(...sourceRows.map(line=>new Option(line.label+' · '+number.format(line.quantityMilli/1000)+' '+line.unit,line.index)));
      status.textContent=sourceRows.length?'':'لا توجد أسطر مشتريات قابلة للربط.';
      chooseLine();
      byId('reconcileForm').hidden=false;
      byId('reconcileExpenses').hidden=false;
    } catch {if(valid())status.textContent='تعذر تحميل أسطر الفاتورة.';}
  };
}
