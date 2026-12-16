import { collection, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { decimalText, receiptLimit, scaledDecimal, summarizeReceipts, validateReceipt } from './receipt-data.js';
import { commitReceipt, indexReceiptPrices, readMonth, spendingByCategory, voidReceipt } from './receipt-store.js';
import { imageTransform, mergeReceiptPages, recognizeReceiptResult } from './receipt-image.js';
import { kuwaitDate } from './purchases.js';

const get=id=>document.getElementById(id);
const currency=new Intl.NumberFormat('ar-KW',{style:'currency',currency:'KWD'});
const unitOptions=['حبة','كغ','لتر','عبوة','علبة','كرتون','ربطة','غرام'];
const rtlDate=new Intl.NumberFormat('ar-KW',{useGrouping:false});
const receiptAuditTime=new Intl.DateTimeFormat('ar-KW',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuwait'});

function createLine(approved={}) {
  const wrapper=document.createElement('fieldset');
  wrapper.className='receipt-line';
  const field=(label,key,value,inputMode='text')=>{
    const parent=document.createElement('label'),input=document.createElement('input');
    parent.textContent=label;
    input.name=key;
    input.value=value??'';
    input.inputMode=inputMode;
    input.maxLength=key==='label'?100:key==='barcode'?48:14;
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
    field('إجمالي السطر','total',approved.total,'decimal'),field('باركود العبوة (اختياري)','barcode',approved.barcode,'numeric'),remove);
  return wrapper;
}

export function initializeReceipts({db,auth, household,open,available,reconcile,manualSpending,categoryLookup}) {
  const dialog=get('receiptDialog'), lines=get('receiptLines'), status=get('receiptStatus'), progress=get('receiptProgress');
  if (MANZIL_EXPERIMENTAL_ARABIC_OCR) {
    const language = get('receiptLanguage');
    language.add(new Option('عربية تجريبية', 'ara'));
    language.add(new Option('عربية وإنجليزية تجريبية', 'both'));
  }
  const receipts=collection(db,household+'/receipts');
  let worker, images=[], angle=0, attempt=0, spendingAttempt=0;
  const revoke=()=>{
    for(const image of images) URL.revokeObjectURL(image);
    images=[];get('receiptPreview').removeAttribute('src');get('receiptPreview').hidden=true;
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
    for (const name of ['receiptCropTop','receiptCropBottom','receiptCropSide','receiptPerspective']) get(name).value='0';
    get('receiptContrast').checked=false;
    get('receiptDate').value=kuwaitDate();get('receiptDate').max=kuwaitDate();
  }
  const active=(token,uid)=>token===attempt && dialog.open && auth.currentUser?.uid===uid;
  get('openReceipt').onclick=async()=>{
    if(!available())return;
    reset();open(dialog);
    const purchaser=get('receiptPurchaser');
    const uid=auth.currentUser?.uid;
    purchaser.replaceChildren(new Option('أنا',uid));
    try {
      const roster=await getDocFromServer(doc(db,household+'/access/roster'));
      if(!dialog.open || auth.currentUser?.uid!==uid)return;
      for(const [member,profile] of Object.entries(roster.data()?.members??{})) {
        if(member!==uid) purchaser.add(new Option(profile.name,member));
      }
    } catch { /* Legacy households can record the signed-in buyer. */ }
  };
  get('closeReceipt').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  get('receiptImage').onchange=event=>{
    stop();revoke();angle=0;
    const files=[...event.target.files];
    if (!files.length) return;
    if(files.length>4 || files.some(file=>file.size>12_000_000||!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type))) {
      status.textContent='اختر حتى أربع صور مدعومة، بحجم أقل من ١٢ ميغابايت لكل صورة.';return;
    }
    images=files.map(file=>URL.createObjectURL(file));
    get('receiptPreview').src=images[0];get('receiptPreview').hidden=false;
    get('receiptPreview').style.rotate='0deg';
    status.textContent='يمكنك قراءة الصورة على هذا الجهاز أو إدخال البيانات يدوياً.';
  };
  get('rotateReceipt').onclick=()=>{
    angle=(angle+90)%360;
    get('receiptPreview').style.rotate=angle+'deg';
  };
  get('stopReceiptOcr').onclick=()=>{ stop();status.textContent='أُوقفت القراءة. يمكنك تعبئة البيانات يدوياً.'; };
  get('scanReceiptOcr').onclick=async()=>{
    if(!images.length){status.textContent='اختر صورة الفاتورة أولاً.';return;}
    stop();const token=attempt,uid=auth.currentUser?.uid;
    status.textContent='جارٍ تجهيز قراءة الفاتورة على جهازك…';
    progress.value=0;progress.hidden=false;get('stopReceiptOcr').hidden=false;
    let canvas;
    try {
      const {startOcr}=await import('./local-ocr.js');
      if (!active(token,uid)) return;
      let pageNumber=0;
      const selectedImages=[...images], selections={
        angle,top:Number(read('receiptCropTop')),bottom:Number(read('receiptCropBottom')),
        side:Number(read('receiptCropSide')),keystone:Number(read('receiptPerspective')),
        contrast:get('receiptContrast').checked,
      };
      const instance=await startOcr(value=>{
        if(active(token,uid))progress.value=(pageNumber+(Number(value)||0))/selectedImages.length;
      },MANZIL_EXPERIMENTAL_ARABIC_OCR ? read('receiptLanguage') : 'eng');
      if (!active(token,uid)) {await instance.terminate();return;}
      worker=instance;
      const results=[];
      for(const source of selectedImages) {
        const picture=new Image();
        picture.src=source;
        await picture.decode();
        if (!active(token,uid))return;
        canvas=imageTransform(picture,selections);
        const {data}=await instance.recognize(canvas,{}, {text:true,blocks:true});
        canvas.width=0;canvas.height=0;
        if (!active(token,uid))return;
        results.push(recognizeReceiptResult(data));
        pageNumber++;
      }
      const candidate=mergeReceiptPages(results);
      if (candidate.day) get('receiptDate').value=candidate.day;
      if (candidate.paid) get('receiptTotal').value=candidate.paid;
      if (candidate.lines.length && !candidate.tooManyLines) lines.replaceChildren(...candidate.lines.map(createLine));
      const hints=get('receiptHints');
      hints.textContent=candidate.unparsed.join('\n');
      hints.hidden=!candidate.unparsed.length;
      status.textContent=candidate.ambiguous?'تعذر تحديد إجمالي واحد من الصور. أدخل المبلغ المدفوع من الفاتورة.':candidate.tooManyLines?'تتجاوز هذه الفاتورة الحد الحالي للأسطر. احتفظ بها للمراجعة اليدوية.':'راجع البيانات المقترحة وأضف الأسطر الناقصة قبل اعتماد الفاتورة.';
    } catch {
      if (active(token,uid))status.textContent='تعذرت قراءة الفاتورة. حاول بصورة أوضح أو أدخل البيانات يدوياً.';
    } finally {
      if (canvas) {canvas.width=0;canvas.height=0;}
      if (active(token,uid))stop();
    }
  };
  get('addReceiptLine').onclick=()=>{
    if(lines.children.length>=receiptLimit){status.textContent='يمكن اعتماد حتى ١١٢ سطراً لكل فاتورة.';return;}
    const row=createLine();lines.append(row);row.querySelector('input').focus();
  };
  get('receiptReview').onsubmit=async event=>{
    event.preventDefault();
    if(!available())return;
    const uid=auth.currentUser?.uid, token=attempt;
    const payload={retailer:read('receiptRetailer'),day:read('receiptDate'),paid:read('receiptTotal'),
      discounts:read('receiptDiscount'),fees:read('receiptFee'),
      lines:[...lines.children].map(line=>Object.fromEntries([...line.querySelectorAll('[name]')].map(field=>[field.name,field.value])))};
    const coded=payload.lines.filter(line=>line.barcode.trim());
    if(coded.length){
      try {
        const checked=new Map();
        for(const line of coded){
          const code=barcodeKey(line.barcode);
          if(!code) throw Error('unrecognized barcode');
          if(!checked.has(code.id)){
            const linked=await getDocFromServer(doc(db,household+'/barcodes',code.id));
            if(!linked.exists())throw Error('unregistered barcode');
            checked.set(code.id,linked.data());
          }
          if(!active(token,uid))return;
          line.genericId=checked.get(code.id).genericId;
          line.commercialId=code.id;
        }
      } catch {if(active(token,uid))status.textContent='تحقّق من الباركود. اربطه بعبوة مسجلة في منزل أو اتركه فارغاً.';return;}
    }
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
      const result=await commitReceipt(db,receipts,record,{importer:uid,purchaser:read('receiptPurchaser')||uid,
        reference:read('receiptDistinct'),current:()=>active(token,uid),
        progress:stage=>{if(active(token,uid))status.textContent=stage==='lines'?'جارٍ حفظ أسطر الفاتورة…':'جارٍ التحقق من إجمالي الفاتورة…';}});
      if (!active(token,uid))return;
      if (record.lines.some(line=>line.commercialId)){
        try {await indexReceiptPrices(db,receipts,result.id,()=>active(token,uid));}
        catch {if(active(token,uid)) status.textContent='اعتماد الفاتورة محفوظ. يمكنك إعادة تحديث سجل الأسعار من المصاريف.';}
      }
      if(!active(token,uid))return;
      if (result.status==='approved') {
        dialog.close();
        get('notice').textContent='تم اعتماد الفاتورة وإضافتها إلى مصاريف المنزل.';
        reconcile(result.id);
      } else status.textContent='توجد فاتورة مطابقة. اعرض السجل قبل الاعتماد.';
    } catch { if(active(token,uid))status.textContent='تعذر اعتماد الفاتورة. أعد المحاولة بنفس البيانات لاستكمال الحفظ.'; }
    finally { approve.disabled=false; }
  };
  const spending=get('spendingDialog');
  const spendBudget=get('spendingBudget');
  let spendingModel;
  spending.addEventListener('close',()=>{
    ++spendingAttempt;spendingModel=null;
    get('spendingTotals').replaceChildren();
    get('budgetValue').value='';
    spendBudget.hidden=true;
  });
  get('closeSpending').onclick=()=>spending.close();
  get('openSpending').onclick=()=>{
    if(!available())return;
    get('spendingMonth').value=kuwaitDate().slice(0,7);
    open(spending);
    refreshSpending();
  };
  get('spendingMonth').onchange=refreshSpending;
  spendBudget.onsubmit=async event=>{
    event.preventDefault();
    const state=spendingModel, cents=scaledDecimal(read('budgetValue'));
    if(!state || cents===null) {get('budgetStatus').textContent='أدخل ميزانية صالحة بالدينار الكويتي.';return;}
    try {
      await setDoc(doc(db,household+'/budgets',state.month),{fils:cents,updatedAt:serverTimestamp(),updatedBy:state.uid});
      if(spendingModel===state)refreshSpending();
    } catch {
      if(spendingModel===state)get('budgetStatus').textContent='تعذر تحديث الميزانية لهذا الحساب.';
    }
  };
  function previousMonth(month) {
    const previous=new Date(month+'-01T00:00:00Z');
    previous.setUTCMonth(previous.getUTCMonth()-1);
    return previous.toISOString().slice(0,7);
  }
  async function refreshSpending() {
    const generation=++spendingAttempt, uid=auth.currentUser?.uid;
    const root=get('spendingTotals');root.textContent='جارٍ حساب المصاريف…';
    const month=get('spendingMonth').value;
    spendBudget.hidden=true;get('budgetStatus').textContent='';
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)){ root.textContent='اختر الشهر.';return; }
    const valid=()=>generation===spendingAttempt && auth.currentUser?.uid===uid && spending.open;
    try {
      const prior=previousMonth(month);
      const [currentReceipts,older,budget,roster,manual]=await Promise.all([
        readMonth(receipts,month,valid,{includeVoided:true}),readMonth(receipts,prior,valid),
        getDocFromServer(doc(db,household+'/budgets',month)),
        getDocFromServer(doc(db,household+'/access/roster')).catch(error=>{
          if (error.code==='permission-denied') return null;
          throw error;
        }),
        manualSpending(month).catch(()=>null),
      ]);
      if(!valid())return;
      const list=currentReceipts.filter(receipt=>receipt.status==='approved');
      const summary=summarizeReceipts(list,month);
      const last=summarizeReceipts(older,prior);
      const cap=budget.data()?.fils;
      root.replaceChildren();
      const add=text=>{const para=document.createElement('p');para.textContent=text;root.append(para);};
      const audit=(label,name,at)=>{
        if(!at) return;
        const line=document.createElement('p');
        const actor=document.createElement('bdi');
        actor.dir='auto';actor.textContent=name ?? 'الاسم غير محفوظ';
        line.append(label+' ',actor,' · '+receiptAuditTime.format(at.toDate()));
        root.append(line);
      };
      add('الفواتير المعتمدة لهذا الشهر: '+currency.format(summary.paidFils/1000));
      add('الشهر السابق: '+currency.format(last.paidFils/1000));
      add('عدد الفواتير: '+rtlDate.format(summary.count));
      if(!summary.count)add('لا توجد فواتير معتمدة في هذا الشهر.');
      if(Number.isInteger(cap)){
        add('ميزانية الفواتير: '+currency.format(cap/1000));
        const remaining=cap-summary.paidFils;
        add(remaining>=0?'متبقي الميزانية: '+currency.format(remaining/1000):'تجاوزت الفواتير الميزانية بمقدار '+currency.format(-remaining/1000));
      }
      if(manual?.count)add('مصروفات يدوية تحتاج للمطابقة: '+currency.format(manual.fils/1000));
      else if(manual===null)add('تعذّر تحميل المصروفات اليدوية.');
      for(const [retailer,total] of summary.retailers) add(retailer+' · '+currency.format(total/1000));
      if(summary.count){
        const button=document.createElement('button');
        const categories=document.createElement('div');
        button.type='button';button.className='secondary';button.textContent='عرض المصاريف حسب الفئة';
        button.onclick=async()=>{
          button.disabled=true;categories.textContent='جارٍ جمع الفئات…';
          try {
            const lookup=await categoryLookup();
            const values=await spendingByCategory(receipts,list,lookup,valid);
            if(!valid())return;
            categories.replaceChildren(...values.map(([label,fils])=>{
              const line=document.createElement('p');line.textContent=label+' · '+currency.format(fils/1000);return line;
            }));
          } catch {
            if(valid()){categories.textContent='تعذر تحميل الفئات.';button.disabled=false;}
          }
        };
        root.append(button,categories);
      }
      const role=roster?.data()?.members?.[uid]?.role;
      for(const receipt of list.toReversed()){
        add(receipt.day+' · '+receipt.retailer+' · '+currency.format(receipt.totalFils/1000));
        audit('اعتمد الفاتورة:',receipt.approval?.name,receipt.approvedAt);
        if(receipt.schema===2 && receipt.importedBy===uid){
          const link=document.createElement('button');
          link.className='text-button';link.type='button';link.textContent='مطابقة بالقائمة';
          link.onclick=()=>{spending.close();reconcile(receipt.id);};
          root.append(link);
          const indexPrice=document.createElement('button');
          indexPrice.className='text-button';indexPrice.type='button';indexPrice.textContent='تحديث سجل الأسعار';
          indexPrice.onclick=async()=>{
            indexPrice.disabled=true;
            try {await indexReceiptPrices(db,receipts,receipt.id,valid);if(valid())indexPrice.textContent='تم تحديث سجل الأسعار';}
            catch {if(valid()){indexPrice.textContent='أعد تحديث سجل الأسعار';indexPrice.disabled=false;}}
          };
          root.append(indexPrice);
        }
        if(receipt.importedBy===uid || role==='owner' || role==='admin'){
          const actions=document.createElement('div');
          for(const [reason,label,message] of [
            ['void','إلغاء احتساب الفاتورة','إلغاء احتساب هذه الفاتورة في التقارير؟ سيبقى سجلها محفوظاً.'],
            ['correction','إلغاء للتصحيح','ألغِ احتساب هذه الفاتورة أولاً ثم أدخل النسخة المصححة من إضافة فاتورة. إذا ظهرت كمكرّرة، أدخل مرجعاً مختلفاً للنسخة المصححة. يبقى الأصل محفوظاً، وتُراجع المطابقات السابقة مع قائمة المشتريات يدوياً.'],
          ]){
            const action=document.createElement('button');
            action.className='text-button';action.type='button';action.textContent=label;
            action.onclick=async()=>{
              if(!valid() || !window.confirm(message))return;
              for(const button of actions.children) button.disabled=true;
              try {
                await voidReceipt(db,receipts,receipt.id,uid,reason,valid);
                if(valid())await refreshSpending();
              } catch {
                if(valid()){
                  action.textContent='تعذر إلغاء الاحتساب. أعد المحاولة.';
                  for(const button of actions.children) button.disabled=false;
                }
              }
            };
            actions.append(action);
          }
          root.append(actions);
        }
      }
      for(const receipt of currentReceipts.filter(receipt=>receipt.status==='void').toReversed()){
        const label=receipt.voidReason==='correction'?'ملغاة للتصحيح':'ملغاة';
        add(receipt.day+' · '+receipt.retailer+' · '+label+' · المبلغ الأصلي '+currency.format(receipt.totalFils/1000));
        audit('اعتمد الفاتورة:',receipt.approval?.name,receipt.approvedAt);
        audit('ألغى احتسابها:',receipt.voidedName,receipt.voidedAt);
      }
      if(role==='owner'||role==='admin'){
        spendingModel={month,uid};
        get('budgetValue').value=decimalText(cap);
        spendBudget.hidden=false;
      }
    } catch { if(valid())root.textContent='تعذر تحميل المصاريف. تحقق من الاتصال.'; }
  }
}
