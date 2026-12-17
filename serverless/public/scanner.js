import { lookupVerifiedPackage } from './verified-packages.js';
import { createBarcodeMappings } from './barcode-mappings.js';

export function initializeBarcode({db, householdId, session, tr, open, product, search, displayName, choose}) {
  const element = id => document.getElementById(id);
  const panel = element('barcodeDialog');
  const video = element('barcodeVideo');
  const manual = element('barcodeManual');
  const registration = element('barcodeRegistration');
  const match = element('barcodeMatch');
  const canonical=element('barcodeCanonical');
  const mappings = createBarcodeMappings(db,householdId);
  let revision=0, stream=null, controls=null, current=null, saving=false;

  const say = copy => {element('barcodeStatus').textContent=copy ? tr(copy) : '';};
  const active = (request,identity) => request===revision && panel.open && session()?.uid===identity?.uid &&
    session()?.generation===identity?.generation;

  function stopCamera() {
    controls?.stop();
    controls=null;
    for(const track of stream?.getTracks() ?? []) track.stop();
    stream=null;
    video.srcObject=null;
    video.hidden=true;
  }

  function reset() {
    revision++;
    stopCamera();
    current=null;
    saving=false;
    element('saveBarcode').disabled=false;
    manual.reset();
    element('barcodeValue').inputMode='numeric';
    registration.reset();
    element('barcodeProduct').replaceChildren();
    registration.hidden=true;
    match.hidden=true;
    canonical.hidden=true;
    canonical.textContent='';
    say();
  }

  function describe(mapping) {
    const variant = mapping.variant ?? (document.documentElement.lang === 'en' ? mapping.variantEn : mapping.variantAr);
    const size = mapping.netQuantity + ' ' + tr(mapping.netUnit);
    const pack = mapping.packCount > 1 ? mapping.packCount + ' × ' + size : size;
    return [displayName(mapping), mapping.brand, variant, pack].filter(Boolean).join(' · ');
  }

  function showKnown(result) {
    current=result;
    registration.hidden=true;
    match.hidden=false;
    const description=element('barcodeDescription');
    description.textContent=describe(result.mapping);
    const photo=result.source === 'verified' && result.mapping.retailerPhoto;
    if (photo && /^https:\/\/(bf1af2\.akinoncloudcdn\.com|ebaqala\.com)\//.test(photo.image)) {
      const link=document.createElement('a');
      link.href=photo.image;
      link.target='_blank';
      link.rel='noopener noreferrer';
      link.textContent=document.documentElement.lang === 'en'
        ? 'View package photo at ' + photo.store + ' ↗'
        : 'عرض صورة العبوة لدى ' + photo.store + ' ↗';
      description.append(document.createElement('br'),link);
    }
    element('barcodeAdd').disabled=!product(result.mapping.genericId);
    say(result.source === 'verified' ? 'عبوة موثقة في دليل الكويت.' : 'عبوة من سجل الأسرة الخاص.');
  }

  function showProducts() {
    const items=search(element('barcodeProductSearch').value).slice(0,30);
    element('barcodeProduct').replaceChildren(new Option(tr('اختر غرضاً'),''),
      ...items.map(item=>new Option(displayName(item),item.key)));
  }

  async function lookUp(value,format) {
    const identity=session();
    const request=++revision;
    stopCamera();
    current=null;
    saving=false;
    element('saveBarcode').disabled=false;
    registration.hidden=true;
    match.hidden=true;
    canonical.hidden=true;
    canonical.textContent='';
    if(!identity){say('اتصل بالإنترنت للتحقق من الباركود.');return;}
    say('جارٍ البحث عن العبوة…');
    try {
      const result=await mappings.lookup(value,format);
      if(!active(request,identity)) return;
      if(result.state==='invalid'){say('تحقق من نوع الباركود ورقم التحقق.');return;}
      canonical.textContent=result.code.value;
      canonical.hidden=false;
      if(result.state==='known'){showKnown(result);return;}
      let verified, registryUnavailable = false;
      try {
        verified = await lookupVerifiedPackage(result.code);
      } catch {
        registryUnavailable = true;
      }
      if (!active(request,identity)) return;
      if (verified) {
        showKnown({...result, state:'known', source:'verified', mapping:verified});
        return;
      }
      current={...result,raw:value,format};
      registration.reset();
      registration.hidden=false;
      showProducts();
      say(registryUnavailable ? 'دليل العبوات غير متاح. يمكنك إضافة ربط خاص.' : 'لم نعثر على عبوة موثقة. أضف ربطاً خاصاً بالأسرة.');
    } catch {
      if(active(request,identity))say('تعذر البحث. تحقق من الاتصال وأعد المحاولة.');
    }
  }

  element('openBarcode').onclick=()=>{
    if(!session())return;
    reset();
    open(panel);
  };
  element('closeBarcode').onclick=()=>panel.close();
  panel.addEventListener('close',reset);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden || !panel.open || (!stream && video.hidden))return;
    revision++;
    stopCamera();
    say('أعد فتح الكاميرا أو أدخل الباركود يدوياً.');
  });

  element('barcodeFormat').onchange=()=>{
    element('barcodeValue').inputMode=element('barcodeFormat').value==='CODE_128'?'text':'numeric';
  };
  element('barcodeCamera').onclick=async()=>{
    if(saving)return;
    const identity=session();
    const request=++revision;
    stopCamera();
    if(!identity || !navigator.mediaDevices?.getUserMedia) {
      say('الكاميرا غير متاحة. أدخل الباركود يدوياً.');
      return;
    }
    video.hidden=false;
    say('وجّه الكاميرا نحو الباركود.');
    try {
      const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
      if(!active(request,identity)){
        for(const track of incoming.getTracks())track.stop();
        return;
      }
      stream=incoming;
      const decoder=await import('./zxing-reader.js');
      if(!active(request,identity)){if(stream===incoming)stopCamera();return;}
      const read=await decoder.scanVideo(incoming,video,(result,_,scan)=>{
        if(!active(request,identity)){scan.stop();return;}
        if(result){
          scan.stop();
          lookUp(result.getText(),decoder.formatName(result.getBarcodeFormat()));
        }
      });
      if(active(request,identity))controls=read;
      else read.stop();
    } catch {
      if(request===revision){
        stopCamera();
        say('الكاميرا غير متاحة. أدخل الباركود يدوياً.');
      }
    }
  };

  manual.onsubmit=event=>{
    event.preventDefault();
    if(saving)return;
    lookUp(element('barcodeValue').value,element('barcodeFormat').value);
  };
  element('barcodeProductSearch').oninput=showProducts;
  element('barcodeAdd').onclick=()=>{
    if(!session() || current?.state!=='known')return;
    const item=product(current.mapping.genericId);
    if(item){panel.close();choose(item);}
  };
  registration.onsubmit=async event=>{
    event.preventDefault();
    const identity=session();
    const item=product(element('barcodeProduct').value);
    if(!identity || !item || current?.state!=='unknown' || saving || !element('barcodeConfirm').checked)return;
    const request=revision;
    const submit=element('saveBarcode');
    saving=true;
    submit.disabled=true;
    try {
      const result=await mappings.register(current.raw,current.format,item,{
        nameAr:element('barcodeNameAr').value, nameEn:element('barcodeNameEn').value,
        brand:element('barcodeBrand').value,variant:element('barcodeVariety').value,
        netQuantity:element('barcodeSize').valueAsNumber,netUnit:element('barcodeUnit').value,
        packCount:element('barcodePack').valueAsNumber,
      },identity.uid);
      if(!active(request,identity))return;
      if(result.state==='known')showKnown(result);
      else if(result.state==='created')await lookUp(current.raw,current.format);
    } catch {
      if(active(request,identity))say('تعذر حفظ العبوة. تحقق من البيانات والاتصال.');
    } finally {
      if(active(request,identity)){saving=false;submit.disabled=false;}
    }
  };
  return {
    close(){if(panel.open)panel.close();reset();},
    refresh(){if(panel.open && !registration.hidden)showProducts();},
  };
}
