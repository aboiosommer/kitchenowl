import { collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  runTransaction, serverTimestamp, startAfter, where } from 'firebase/firestore';
import { orderedReceiptLines, receiptFingerprint, receiptLimit } from './receipt-data.js';
import { profileReference } from './profiles.js';

const fanout=4;
const parallelLimit=8;

async function createStage(db, ref, payload, accept) {
  return runTransaction(db,async transaction=>{
    const existing=(await transaction.get(ref)).data();
    if (existing) {
      if (!accept(existing)) throw Error('RECEIPT_STAGE_CONFLICT');
      return existing;
    }
    transaction.set(ref,payload);
    return payload;
  });
}

function matches(existing, payload) {
  return Object.entries(payload).every(([key,value])=>existing[key]===value);
}

async function writeTier(db, base, group, records, current) {
  const scope=collection(base,group);
  for (let index=0;index<records.length;index+=parallelLimit) {
    if (!current()) throw Error('RECEIPT_IMPORT_INTERRUPTED');
    await Promise.all(records.slice(index,index+parallelLimit).map((payload,offset)=>
      createStage(db,doc(scope,String(index+offset)),payload,saved=>matches(saved,payload))));
  }
}

function groupSubtotals(records, getFils, getCount) {
  const grouped=[];
  for(let index=0;index<records.length;index+=fanout) {
    const group=records.slice(index,index+fanout);
    grouped.push({count:group.reduce((total,row)=>total+getCount(row),0),
      subtotalFils:group.reduce((total,row)=>total+getFils(row),0)});
  }
  return grouped;
}

async function receiptActorName(transaction, db, receipts, uid) {
  const profile = await transaction.get(profileReference(db, receipts.parent.path, uid));
  return profile.data()?.displayName ?? null;
}

export async function commitReceipt(db, receipts, record, {importer,purchaser=importer,reference='',current=()=>true,progress=()=>{}}) {
  const {lines,...totals}=record;
  if (!importer || !lines.length || lines.length>receiptLimit) throw Error('INVALID_RECEIPT');
  const ordered=orderedReceiptLines(lines);
  const id=await receiptFingerprint(record,reference);
  const root=doc(receipts,id);
  if (!current()) throw Error('RECEIPT_IMPORT_INTERRUPTED');
  const anchor={...totals,schema:2,lineCount:ordered.length,importedBy:importer,purchaserUid:purchaser};
  const draft=await createStage(db,root,{...anchor,status:'draft',createdAt:serverTimestamp()},
    saved=>saved.status==='approved'||saved.status==='void'||matches(saved,anchor));
  if (draft.status!=='draft') return {status:'duplicate',id};
  progress('lines');
  await writeTier(db,root,'lines',ordered,current);
  const blocks=groupSubtotals(ordered,row=>row.totalFils,()=>1);
  progress('verify');
  await writeTier(db,root,'blocks',blocks,current);
  const parts=groupSubtotals(blocks,row=>row.subtotalFils,row=>row.count);
  await writeTier(db,root,'parts',parts,current);
  if (!current()) throw Error('RECEIPT_IMPORT_INTERRUPTED');
  try {
    const status=await runTransaction(db,async transaction=>{
      const latest=(await transaction.get(root)).data();
      if (latest?.status!=='draft') return 'duplicate';
      if (latest.importedBy!==importer || !current()) throw Error('RECEIPT_IMPORT_INTERRUPTED');
      const name=await receiptActorName(transaction,db,receipts,importer);
      if (!current()) throw Error('RECEIPT_IMPORT_INTERRUPTED');
      transaction.update(root,{status:'approved',approvedAt:serverTimestamp(),approval:{uid:importer,name}});
      return 'approved';
    });
    return {status,id};
  } catch (error) {
    const saved=await getDocFromServer(root);
    if (saved.data()?.status==='approved') return {status:'duplicate',id};
    throw error;
  }
}

export async function voidReceipt(db, receipts, id, uid, reason, current=()=>true) {
  if (!uid || !['void','correction'].includes(reason)) throw Error('INVALID_RECEIPT_VOID');
  const ref=doc(receipts,id);
  return runTransaction(db,async transaction=>{
    const saved=(await transaction.get(ref)).data();
    if (!current() || saved?.status!=='approved') throw Error('RECEIPT_VOID_INTERRUPTED');
    const name=await receiptActorName(transaction,db,receipts,uid);
    if (!current()) throw Error('RECEIPT_VOID_INTERRUPTED');
    transaction.update(ref,{status:'void',voidedBy:uid,voidedAt:serverTimestamp(),voidedName:name,voidReason:reason});
  });
}

export async function readMonth(receipts, month, current=()=>true, {includeVoided=false}={}) {
  const rows=[];
  let cursor=null;
  const pageSize=100;
  do {
    if (!current()) return [];
    const page=await getDocsFromServer(query(receipts,where('day','>=',month+'-01'),where('day','<=',month+'-31'),
      orderBy('day'),...(cursor?[startAfter(cursor)]:[]),limit(pageSize)));
    for (const row of page.docs) {
      const receipt=row.data();
      if(receipt.status==='approved' || (includeVoided && receipt.status==='void')) rows.push({...receipt,id:row.id});
    }
    cursor=page.size===pageSize?page.docs.at(-1):null;
  } while(cursor);
  return rows;
}

export async function indexReceiptPrices(db,receipts,id,current=()=>true) {
  const ref=doc(receipts,id);
  const receipt=(await getDocFromServer(ref)).data();
  if(receipt?.schema!==2||receipt.status!=='approved'||receipt.discountFils>0) return;
  const all=await getDocsFromServer(query(collection(ref,'lines'),limit(receiptLimit)));
  const rows=all.docs.map(line=>({index:Number(line.id),...line.data()})).filter(line=>
    line.commercialId&&['عبوة','حبة','علبة','كرتون'].includes(line.unit)&&
    line.quantityMilli>0&&line.quantityMilli%1000===0&&line.totalFils>=0);
  for(let index=0;index<rows.length;index+=parallelLimit){
    if(!current())return;
    await Promise.all(rows.slice(index,index+parallelLimit).map(line=>{
      const history=doc(receipts.parent,'barcodes',line.commercialId,'history',id+'-'+line.index);
      const observation={receiptId:id,index:line.index,day:receipt.day,retailer:receipt.retailer,
        quantityMilli:line.quantityMilli,totalFils:line.totalFils,discountFils:line.discountFils};
      return createStage(db,history,observation,stored=>matches(stored,observation));
    }));
  }
}

export async function linkManualExpense(db,receipts,id,lineIndex,item,uid) {
  const cycle=item.cycle??'legacy';
  const ref=doc(receipts.parent,'spendingLinks',item.id,'cycles',cycle);
  const reverse=doc(receipts,id,'expenseLinks',String(lineIndex));
  const match={receiptId:id,lineIndex,totalFils:item.spending.totalFils,linkedBy:uid};
  return runTransaction(db,async tx=>{
    const [left,right]=await Promise.all([tx.get(ref),tx.get(reverse)]);
    if(left.exists()||right.exists()){
      if(left.exists()&&right.exists()&&matches(left.data(),match)&&right.data().itemId===item.id&&right.data().cycle===cycle)return;
      throw Error('EXPENSE_ALREADY_LINKED');
    }
    tx.set(ref,{...match,linkedAt:serverTimestamp()});
    tx.set(reverse,{itemId:item.id,cycle,linkedBy:uid,linkedAt:serverTimestamp()});
  });
}

export async function outstandingManualExpenses(db,entries,month,dayFor,household='households/home') {
  const candidates=month?entries.filter(row=>dayFor(row).startsWith(month+'-')):entries;
  const remaining=[];
  for(let index=0;index<candidates.length;index+=parallelLimit){
    const batch=await Promise.all(candidates.slice(index,index+parallelLimit).map(async row=>{
      const reference=doc(db,household+'/spendingLinks',row.id,'cycles',row.cycle??'legacy');
      const link=(await getDocFromServer(reference)).data();
      if(!link)return row;
      const receipt=(await getDocFromServer(doc(db,household+'/receipts',link.receiptId))).data();
      return receipt?.status==='approved' && receipt.day.slice(0,7)===dayFor(row).slice(0,7) ? null : row;
    }));
    remaining.push(...batch.filter(Boolean));
  }
  return remaining;
}

export async function spendingByCategory(receipts,rows,categoryFor,current=()=>true) {
  const totals=new Map();
  const add=(name,fils)=>totals.set(name,(totals.get(name)??0)+fils);
  for(let index=0;index<rows.length;index+=parallelLimit){
    if(!current())return [];
    const batch=rows.slice(index,index+parallelLimit);
    const lines=await Promise.all(batch.map(async receipt=>{
      if(receipt.schema===1)return receipt.lines??[];
      const items=await getDocsFromServer(query(collection(doc(receipts,receipt.id),'lines'),limit(receiptLimit)));
      return items.docs.map(row=>row.data());
    }));
    for(const [offset,parts] of lines.entries()){
      const receipt=batch[offset];
      for(const line of parts) add(categoryFor(line.genericId)||'أصناف بلا تصنيف',line.totalFils);
      const remainder=receipt.totalFils-parts.reduce((sum,row)=>sum+row.totalFils,0);
      if(remainder)add('خصومات ورسوم الفاتورة',remainder);
    }
  }
  return [...totals].sort((a,b)=>b[1]-a[1]);
}
