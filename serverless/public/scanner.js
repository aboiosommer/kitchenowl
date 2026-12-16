import { doc, collection, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { barcodeKey } from './barcode.js';

export function initializeScanner({db,auth, household,open,available,catalog,choose,showPrices}) {
  const get=id=>document.getElementById(id);
  const panel=get('barcodeDialog'), video=get('barcodeVideo');
  let callbackToken=0, handle=null, selected=null, pending=false;
  const say=copy=>{get('barcodeStatus').textContent=copy;};
  function stop() {
    callbackToken++;
    handle?.stop();
    handle=null;
    if (video.srcObject) for (const track of video.srcObject.getTracks()) track.stop();
    video.srcObject=null;
    video.hidden=true;
  }
  function active(token,uid) {return token===callbackToken && panel.open && uid===auth.currentUser?.uid;}
  const reader=()=>import('./zxing-reader.js');
  function format(result,decoder) {return decoder.formatName(result.getBarcodeFormat());}
  panel.addEventListener('close',()=>{
    stop(); selected=null; pending=false; say();
    get('barcodeManual').reset();get('barcodeMapping').reset();get('barcodeImage').value='';
    get('barcodeProduct').replaceChildren();get('barcodeMapping').hidden=true;get('barcodeMatch').hidden=true;
  });
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stop();});
  get('closeBarcode').onclick=()=>panel.close();
  get('openBarcode').onclick=()=>{if(available())open(panel);};
  async function lookup(raw,type) {
    stop();
    const uid=auth.currentUser?.uid;
    const code=barcodeKey(raw,type);
    get('barcodeMapping').hidden=true;get('barcodeMatch').hidden=true;
    if (!code) {say('الرمز غير صالح. تحقق من الأرقام ونوع الباركود.');return;}
    if (!available()) return;
    const token=callbackToken;pending=true;say('جارٍ البحث عن الصنف…');
    try {
      const product=await getDocFromServer(doc(collection(db,household+'/barcodes'),code.id));
      const known=product.data();
      const products=await catalog();
      if (!active(token,uid)) return;
      selected={code,known,products};
      if (known) {
        get('barcodeDetails').textContent=known.nameAr+' · '+known.brand+' · '+known.netQuantity+' '+known.netUnit;
        get('barcodeMatch').hidden=false;
        say('بيانات الصنف مسجلة لدى العائلة.');
      } else {
        get('barcodeProductSearch').value='';
        renderProductChoices();
        get('barcodeMapping').hidden=false;say('هذا الرمز جديد. اربطه بأحد أغراض الدليل.');
      }
    } catch { if(active(token,uid))say('تعذر البحث عن الصنف. افحص اتصال الإنترنت.'); }
    finally { if (active(token,uid)) pending=false; }
  }
  function renderProductChoices() {
    const normalized=value=>value.normalize('NFKC').toLowerCase().trim().replace(/[\u064B-\u065F\u0670]/gu,'').replace(/[أإآ]/gu,'ا');
    const term=normalized(get('barcodeProductSearch').value);
    const shown=(selected?.products??[]).filter(product=>[product.nameAr,product.nameEn??''].some(name=>normalized(name).includes(term))).slice(0,40);
    const first=new Option(shown.length?'اختر غرضاً':'لا توجد نتائج','');
    get('barcodeProduct').replaceChildren(first,...shown.map(product=>new Option(product.nameAr,product.key)));
  }
  get('barcodeProductSearch').oninput=renderProductChoices;
  get('barcodeManual').onsubmit=event=>{event.preventDefault();lookup(get('barcodeValue').value,get('barcodeFormat').value);};
  get('startBarcodeCamera').onclick=async()=>{
    stop();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      say('الكاميرا غير متاحة هنا. أدخل الرمز يدوياً أو اختر صورة.');return;
    }
    const token=callbackToken,uid=auth.currentUser?.uid;
    say('وجّه الكاميرا الخلفية نحو الباركود.');
    try {
      const decoder=await reader();
      if (!active(token,uid))return;
      video.hidden=false;
      const camera=await decoder.scanVideo(video,(result,_,controls)=>{
        if (!active(token,uid)) {controls.stop();return;}
        if (result) {controls.stop();lookup(result.getText(),format(result,decoder));}
      });
      if (active(token,uid)) handle=camera;
      else camera.stop();
    } catch {
      if (active(token,uid)) { stop();say('تعذر فتح الكاميرا. تحقق من إذن الكاميرا أو استخدم صورة.'); }
    }
  };
  get('barcodeImage').onchange=async event=>{
    const file=event.target.files[0];
    stop();
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size>10_000_000) {
      say('اختر صورة واضحة بصيغة مدعومة وحجم أقل من ١٠ ميغابايت.');return;
    }
    const token=callbackToken,uid=auth.currentUser?.uid;
    const localUrl=URL.createObjectURL(file);
    say('جارٍ قراءة الصورة…');
    try {
      const decoder=await reader();
      const result=await decoder.scanImage(localUrl);
      if(active(token,uid))lookup(result.getText(),format(result,decoder));
    } catch {if(active(token,uid))say('لم نعثر على رمز واضح في الصورة. جرّب صورة أخرى أو أدخله يدوياً.');}
    finally {URL.revokeObjectURL(localUrl);event.target.value='';}
  };
  get('barcodePriceHistory').onclick=()=>{
    if(!selected?.known)return;
    const {code,known}=selected;
    panel.close();
    showPrices(code,known);
  };
  get('barcodeAdd').onclick=()=>{
    const item=selected?.products.find(product=>product.key===selected.known?.genericId);
    if (item) {const {code,known}=selected;panel.close();choose(item,{mapping:{id:code.id,data:known}});}
    else say('لا يوجد غرض مرتبط في دليل الأغراض الحالي.');
  };
  get('barcodeMapping').onsubmit=async event=>{
    event.preventDefault();
    const uid=auth.currentUser?.uid;
    if (!selected || !available() || pending || !uid) return;
    const {code,products}=selected;
    const item=products.find(product=>product.key===get('barcodeProduct').value);
    const brand=get('barcodeBrand').value.trim(), netQuantity=get('barcodeSize').valueAsNumber;
    const packCount=get('barcodePack').valueAsNumber;
    if (!item || !brand || !Number.isFinite(netQuantity) || netQuantity<=0 || !Number.isInteger(packCount))return;
    const token=callbackToken;pending=true;
    const variant=get('barcodeVariant').value.trim(), netUnit=get('barcodeNetUnit').value;
    try {
      const target=doc(db,household+'/barcodes',code.id);
      const created=await runTransaction(db,async tx=>{
        if ((await tx.get(target)).exists()) return false;
        tx.set(target,{schema:1,genericId:item.key,format:code.format,value:code.value,nameAr:item.nameAr,nameEn:item.nameEn||'',
          brand,variant,netQuantity,netUnit,packCount,
          source:'household-manual',createdBy:uid,createdAt:serverTimestamp()});
        return true;
      });
      if (!active(token,uid)) return;
      if(created) {panel.close();choose(item);}
      else say('سجّل أحد أفراد العائلة هذا الرمز. ابحث عنه مجدداً.');
    } catch {if(active(token,uid))say('تعذر حفظ الرمز.');}
    finally {if(active(token,uid))pending=false;}
  };
}
