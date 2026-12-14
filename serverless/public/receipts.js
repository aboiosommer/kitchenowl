import { collection, doc, getDocsFromServer, limit, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { decimalText, parseReceiptText, receiptFingerprint, summarizeReceipts, validateReceipt } from './receipt-data.js';
import { kuwaitDate } from './purchases.js';

const get=id=>document.getElementById(id);
const currency=new Intl.NumberFormat('ar-KW',{style:'currency',currency:'KWD'});
const maxLines=10;
const unitOptions=['حبة','كغ','لتر','عبوة','علبة','كرتون','ربطة','غرام'];
const rtlDate=new Intl.NumberFormat('ar-KW',{useGrouping:false});
const listLimit=100;

function createLine(approved={}) {
  const wrapper=document.createElement('fieldset');
  wrapper.className='receipt-line';
  const field=(label,key,value,inputMode='text')=>{
    const parent=document.createElement('label'),input=document.createElement('input');
    parent.textContent=label;
    input.name=key;
    input.value=value??'';
    input.inputMode=inputMode;
    input.maxLength=key==='label'?100:14;
    parent.append(input);
    return parent;
  };
  const units=document.createElement('label'),select=document.createElement('select');
  units.textContent='الوحدة';
  select.name='unit';
  for (const unit of unitOptions) select.add(new Option(unit,unit,false,unit===approved.unit));
  units.append(select);
  const remove=document.createElement('button');
  remove.type='button';remove.className='text-button';remove.textContent='إزالة السطر';remove.onclick=()=>wrapper.remove();
  wrapper.append(field('وصف الغرض','label',approved.label),units,
    field('الكمية','quantity',approved.quantity??'1','decimal'),
    field('سعر الوحدة','unitPrice',approved.unitPrice,'decimal'),
    field('خصم السطر','discount',approved.discount,'decimal'),
    field('إجمالي السطر','total',approved.total,'decimal'),remove);
  return wrapper;
}

export function initializeReceipts({db,auth,open,available}) {
  const dialog=get('receiptDialog'), lines=get('receiptLines'), status=get('receiptStatus'), progress=get('receiptProgress');
  const receipts=collection(db,'households/home/receipts');
  let worker, image, angle=0, attempt=0, spendingAttempt=0;
  const revoke=()=>{
    if(image) URL.revokeObjectURL(image);
    image=null;get('receiptPreview').removeAttribute('src');get('receiptPreview').hidden=true;
  };
  const stop=()=>{
    ++attempt;const current=worker;worker=null;
    current?.terminate().catch(()=>{});
    progress.hidden=true;get('stopReceiptOcr').hidden=true;
  };
  const read=(selector)=>get(selector).value.trim();
  function reset() {
    stop();revoke();angle=0;get('receiptReview').reset();get('receiptImage').value='';
    get('receiptHints').textContent='';get('receiptHints').hidden=true;status.textContent='';
    lines.replaceChildren(createLine());
    get('receiptDate').value=kuwaitDate();get('receiptDate').max=kuwaitDate();
  }
  const active=(token,uid)=>token===attempt && dialog.open && auth.currentUser?.uid===uid;
  get('openReceipt').onclick=()=>{if(available()){reset();open(dialog);}};
  get('closeReceipt').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  get('receiptImage').onchange=event=>{
    stop();revoke();angle=0;
    const file=event.target.files[0];
    if (!file) return;
    if (file.size>12_000_000 || !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
      status.textContent='اختر صورة مدعومة بحجم أقل من ١٢ ميغابايت.';return;
    }
    image=URL.createObjectURL(file);
    get('receiptPreview').src=image;get('receiptPreview').hidden=false;
    get('receiptPreview').style.rotate='0deg';
    status.textContent='يمكنك قراءة الصورة على هذا الجهاز أو إدخال البيانات يدوياً.';
  };
  get('rotateReceipt').onclick=()=>{
    angle=(angle+90)%360;
    get('receiptPreview').style.rotate=angle+'deg';
  };
  get('stopReceiptOcr').onclick=()=>{ stop();status.textContent='أُوقفت القراءة. يمكنك تعبئة البيانات يدوياً.'; };
  get('scanReceiptOcr').onclick=async()=>{
    if(!image){status.textContent='اختر صورة الفاتورة أولاً.';return;}
    stop();const token=attempt,uid=auth.currentUser?.uid;
    status.textContent='جارٍ تجهيز قراءة الفاتورة على جهازك…';
    progress.value=0;progress.hidden=false;get('stopReceiptOcr').hidden=false;
    let canvas;
    try {
      const photo=get('receiptPreview');
      await photo.decode();
      if (!active(token,uid)) return;
      if (photo.naturalWidth*photo.naturalHeight>30_000_000) throw Error('Large receipt image');
      const scale=Math.min(1,2400/Math.max(photo.naturalWidth,photo.naturalHeight));
      const width=Math.round(photo.naturalWidth*scale),height=Math.round(photo.naturalHeight*scale);
      canvas=document.createElement('canvas');
      [canvas.width,canvas.height]=angle%180?[height,width]:[width,height];
      const ctx=canvas.getContext('2d');
      ctx.translate(canvas.width/2,canvas.height/2);
      ctx.rotate(angle*Math.PI/180);
      ctx.drawImage(photo,-width/2,-height/2,width,height);
      const {startOcr}=await import('./local-ocr.js');
      if (!active(token,uid)) return;
      const instance=await startOcr(value=>{ if(active(token,uid))progress.value=Number(value)||0; });
      if (!active(token,uid)) {await instance.terminate();return;}
      worker=instance;
      const {data}=await instance.recognize(canvas);
      if (!active(token,uid))return;
      const candidate=parseReceiptText(data.text);
      if (candidate.day) get('receiptDate').value=candidate.day;
      if (candidate.paid) get('receiptTotal').value=candidate.paid;
      if (candidate.lines.length && !candidate.tooManyLines) lines.replaceChildren(...candidate.lines.map(createLine));
      const hints=get('receiptHints');
      hints.textContent=candidate.unparsed.join('\n');
      hints.hidden=!candidate.unparsed.length;
      status.textContent=candidate.tooManyLines?'تتجاوز هذه الفاتورة الحد الحالي للأسطر. احتفظ بها للمراجعة اليدوية.':'راجع البيانات المقترحة وأضف الأسطر الناقصة قبل اعتماد الفاتورة.';
    } catch {
      if (active(token,uid))status.textContent='تعذرت قراءة الفاتورة. حاول بصورة أوضح أو أدخل البيانات يدوياً.';
    } finally {
      if (canvas) {canvas.width=0;canvas.height=0;}
      if (active(token,uid))stop();
    }
  };
  get('addReceiptLine').onclick=()=>{
    if(lines.children.length>=maxLines){status.textContent='يمكن اعتماد حتى ١٠ أسطر لكل فاتورة.';return;}
    const row=createLine();lines.append(row);row.querySelector('input').focus();
  };
  get('receiptReview').onsubmit=async event=>{
    event.preventDefault();
    if(!available())return;
    const uid=auth.currentUser?.uid, token=attempt;
    const payload={retailer:read('receiptRetailer'),day:read('receiptDate'),paid:read('receiptTotal'),
      discounts:read('receiptDiscount'),fees:read('receiptFee'),
      lines:[...lines.children].map(line=>Object.fromEntries([...line.querySelectorAll('[name]')].map(field=>[field.name,field.value])))};
    const {issues,record}=validateReceipt(payload,kuwaitDate());
    if (issues.length) {
      const indexes=issues.filter(issue=>issue.startsWith('arithmetic-')||/^line-\d/.test(issue))
        .map(issue=>rtlDate.format(Number(issue.split('-').at(-1))));
      status.textContent=indexes.length?'راجع الأسماء والكميات والمبالغ في الأسطر: '+indexes.join('، '):
        'تحقق من المتجر والتاريخ، وتأكد من تطابق الإجمالي مع مبالغ الأصناف والخصومات والرسوم.';
      return;
    }
    const approve=get('approveReceipt');approve.disabled=true;
    try {
      const hash=await receiptFingerprint(record,read('receiptDistinct'));
      if(!active(token,uid))return;
      const target=doc(receipts,hash);
      const saved=await runTransaction(db,async tx=>{
        if ((await tx.get(target)).exists()) return false;
        tx.set(target,{...record,importedBy:uid,createdAt:serverTimestamp(),status:'approved'});
        return true;
      });
      if (!active(token,uid))return;
      if (saved) {
        dialog.close();
        get('notice').textContent='تم اعتماد الفاتورة وإضافتها إلى مصاريف المنزل.';
      } else status.textContent='توجد فاتورة مطابقة. اعرض السجل قبل الاعتماد.';
    } catch { if(active(token,uid))status.textContent='تعذر حفظ الفاتورة. حاول مجدداً عند عودة الاتصال.'; }
    finally { approve.disabled=false; }
  };
  const spending=get('spendingDialog');
  spending.addEventListener('close',()=>{++spendingAttempt;get('spendingTotals').replaceChildren();});
  get('closeSpending').onclick=()=>spending.close();
  get('openSpending').onclick=()=>{
    if(!available())return;
    get('spendingMonth').value=kuwaitDate().slice(0,7);
    open(spending);
    refreshSpending();
  };
  get('spendingMonth').onchange=refreshSpending;
  async function refreshSpending() {
    const generation=++spendingAttempt, uid=auth.currentUser?.uid;
    const root=get('spendingTotals');root.textContent='جارٍ حساب المصاريف…';
    const month=get('spendingMonth').value;
    if(!/^20\d{2}-\d{2}$/.test(month)){ root.textContent='اختر الشهر.';return; }
    try {
      const result=await getDocsFromServer(query(receipts,where('day','>=',month+'-01'),where('day','<=',month+'-31'),limit(listLimit)));
      if(generation!==spendingAttempt || auth.currentUser?.uid!==uid || !spending.open)return;
      const list=result.docs.map(row=>row.data()).filter(receipt=>receipt.status==='approved');
      const summary=summarizeReceipts(list,month);
      root.replaceChildren();
      const add=text=>{const para=document.createElement('p');para.textContent=text;root.append(para);};
      if(result.size>=listLimit){add('يعرض هذا التقرير أول ١٠٠ فاتورة لهذا الشهر. الإجمالي جزئي.');}
      if(!summary.count) {add('لا توجد فواتير معتمدة في هذا الشهر.');return;}
      add('إجمالي الفواتير المعتمدة: '+currency.format(summary.paidFils/1000));
      add('عدد الفواتير: '+rtlDate.format(summary.count));
      for(const [retailer,total] of summary.retailers) add(retailer+' · '+currency.format(total/1000));
      for(const receipt of list.toReversed()) add(receipt.day+' · '+receipt.retailer+' · '+currency.format(receipt.totalFils/1000));
    } catch { if(generation===spendingAttempt && spending.open)root.textContent='تعذر تحميل المصاريف. تحقق من الاتصال.'; }
  }
}
