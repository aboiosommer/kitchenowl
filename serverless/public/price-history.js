import { collection, doc, getDocFromServer, getDocsFromServer, query, orderBy, limit, startAfter } from 'firebase/firestore';
import { unitPriceFils } from '../retail/matching.mjs';

const $=id=>document.getElementById(id);
const currency=new Intl.NumberFormat('ar-KW',{style:'currency',currency:'KWD'});
const money=fils=>currency.format(fils/1000);
const canonicalUnit={'حبة':'each','كغ':'kg','غرام':'g','لتر':'l','مل':'ml'};
const unitLabels={kg:'كيلوغرام',l:'لتر',each:'وحدة'};

function unitPaid(observation) {
  const quantity=BigInt(observation.quantityMilli/1000);
  return Number((BigInt(observation.totalFils)+quantity/2n)/quantity);
}

export function initializePriceHistory({db,auth, household,open}) {
  const dialog=$('priceDialog');
  const root=$('historicalPriceRows');
  let generation=0;
  $('closePrices').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{generation++;root.replaceChildren();});
  return async function showPrices(code, mapping) {
    const uid=auth.currentUser?.uid, view=++generation;
    if(!uid||!mapping)return;
    const current=()=>auth.currentUser?.uid===uid&&generation===view&&dialog.open;
    $('historicalPriceProduct').textContent=[mapping.brand,mapping.nameAr,mapping.netQuantity+' '+mapping.netUnit,
      mapping.packCount>1?'× '+mapping.packCount:''].filter(Boolean).join(' · ');
    root.textContent='جارٍ تحميل الأسعار المسجلة…';
    open(dialog);
    try {
      const path=collection(db,household+'/barcodes',code.id,'history');
      const all=[];
      let cursor=null;
      do {
        if(!current())return;
        const page=await getDocsFromServer(query(path,orderBy('day','desc'),...(cursor?[startAfter(cursor)]:[]),limit(100)));
        all.push(...page.docs.map(row=>row.data()));
        cursor=page.size===100?page.docs.at(-1):null;
      } while(cursor);
      const receipts=[...new Set(all.map(row=>row.receiptId))];
      const approved=new Set();
      for(let index=0;index<receipts.length;index+=8){
        if(!current())return;
        await Promise.all(receipts.slice(index,index+8).map(async id=>{
          const record=await getDocFromServer(doc(db,household+'/receipts',id));
          if(record.data()?.status==='approved')approved.add(id);
        }));
      }
      if(!current())return;
      const history=all.filter(row=>approved.has(row.receiptId)).map(row=>({ ...row,paid:unitPaid(row) }));
      root.replaceChildren();
      function append(title,value){
        const row=document.createElement('article'), body=document.createElement('div');
        const heading=document.createElement('strong'),description=document.createElement('small');
        row.className='item-row';body.className='item-details';heading.textContent=title;description.textContent=value;
        body.append(heading,description);row.append(body);root.append(row);
        return body;
      }
      if(!history.length){append('لا توجد بيانات أسعار كافية','تظهر أسعار الفواتير المعتمدة المرتبطة بهذه العبوة.');return;}
      const ordered=history.slice().sort((a,b)=>a.paid-b.paid);
      append('أقل وأعلى سعر مسجّل',money(ordered[0].paid)+' — '+money(ordered.at(-1).paid));
      const retailerLatest=new Map();
      for(const row of history) if(!retailerLatest.has(row.retailer))retailerLatest.set(row.retailer,row);
      const brands=[...retailerLatest.values()].sort((a,b)=>a.paid-b.paid);
      const product={netQuantity:mapping.netQuantity,netUnit:canonicalUnit[mapping.netUnit],packCount:mapping.packCount};
      for(const row of brands){
        const standardized=unitPriceFils(row.paid,product);
        append(row.retailer,[money(row.paid),row.day,
          standardized?money(standardized.fils)+' لكل '+unitLabels[standardized.unit]:'',
          row.discountFils>0?'يشمل خصم السطر':''].filter(Boolean).join(' · '));
      }
      const chart=append('آخر عمليات الشراء','السعر المدفوع لكل عبوة كما ظهر في الفاتورة.');
      const span=Math.max(1,...history.slice(0,12).map(row=>row.paid));
      for(const row of history.slice(0,12).reverse()){
        const label=document.createElement('span'),bar=document.createElement('meter');
        label.textContent=row.day+' · '+money(row.paid);
        bar.max=span;bar.value=row.paid;bar.setAttribute('aria-label',label.textContent);
        label.className='price-trend';label.append(bar);chart.append(label);
      }
    } catch {if(current())root.textContent='تعذر تحميل أسعار الفواتير. افحص الاتصال وحاول مجدداً.';}
  };
}
