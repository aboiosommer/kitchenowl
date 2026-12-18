import {loadVerifiedPackages} from './verified-packages.js';
import {barcodeKey} from './barcode.js';

const pageSize=12;
const normalized=text=>String(text).normalize('NFKC').toLocaleLowerCase().trim();

export function initializeCommercialCatalog({element,open,category,product,starred,toggleFavorite,quickAdd,
  tr,displayName,icon,canAccess,canAdd}) {
  const dialog=element('commercialDialog');
  const results=element('commercialCards');
  const status=element('commercialStatus');
  const query=element('commercialSearch');
  const categoryFilter=element('commercialCategory');
  const brandFilter=element('commercialBrand');
  let catalog=[],page=0,request=0;
  const isEnglish=()=>document.documentElement.lang==='en';
  const sizeText=row=>(row.packCount>1?row.packCount+' × ':'')+row.netQuantity+' '+tr(row.netUnit);

  function fillOptions(select,values,label) {
    select.replaceChildren(new Option(tr(label),''),...[...values].map(([id,title])=>new Option(title,id)));
  }

  function render() {
    const term=normalized(query.value);
    const code=barcodeKey(query.value);
    const filtered=catalog.filter(row=>{
      const item=product(row.genericId);
      if(!item || (categoryFilter.value && categoryFilter.value!==item.categoryId) ||
         (brandFilter.value && brandFilter.value!==row.brand))return false;
      if(code)return code.id===row.gtin;
      const haystack=normalized([row.nameAr,row.nameEn,row.brand,row.variantAr,row.variantEn,
        row.netQuantity,row.netUnit,row.packCount,sizeText(row),row.gtin].join(' '));
      return term.split(/\s+/).every(token=>haystack.includes(token));
    });
    results.replaceChildren(...filtered.slice(page*pageSize,(page+1)*pageSize).map(row=>{
      const item=product(row.genericId);
      const card=document.createElement('article');
      card.className='commercial-card';
      const artwork=document.createElement('div');
      artwork.className='commercial-image';
      if(/^catalog-media\/package-[a-z0-9-]+-240-[a-f0-9]{16}\.webp$/.test(row.photoPath ?? '')){
        const image=document.createElement('img');
        image.alt='';
        image.loading='lazy';
        image.decoding='async';
        image.src=row.photoPath;
        artwork.append(image);
      }else artwork.append(icon('jar'));
      artwork.setAttribute('aria-hidden','true');
      const body=document.createElement('div');
      body.className='commercial-body';
      const title=document.createElement('h3');
      title.textContent=displayName(row);
      title.dir='auto';
      const description=document.createElement('p');
      description.className='muted';
      description.dir='auto';
      const variant=isEnglish()?row.variantEn:row.variantAr;
      const detail=variant && !normalized(title.textContent).includes(normalized(variant))?variant:'';
      description.textContent=[row.brand,detail,sizeText(row)].filter(Boolean).join(' · ');
      const actions=document.createElement('div');
      actions.className='commercial-actions';
      const add=document.createElement('button');
      add.type='button';add.className='secondary';
      add.append(icon('plus'),tr('أضف الغرض العام'));
      add.disabled=!canAdd();
      add.onclick=()=>{if(canAdd()){dialog.close();quickAdd(item);}};
      const favorite=document.createElement('button');
      favorite.type='button';favorite.className='icon-button';
      favorite.setAttribute('aria-label',tr('المفضلة للغرض العام')+': '+displayName(item));
      const mark=()=>favorite.setAttribute('aria-pressed',String(starred(item.key)));
      mark();
      favorite.append(icon('star'));
      favorite.onclick=()=>{if(canAccess()){toggleFavorite(item.key);mark();}};
      actions.append(add,favorite);
      body.append(title,description,actions);
      card.append(artwork,body);
      return card;
    }));
    status.textContent=filtered.length?'':tr('لا توجد عبوات تطابق البحث.');
    element('commercialPrevious').hidden=page===0;
    element('commercialNext').hidden=(page+1)*pageSize>=filtered.length;
  }

  element('commercialLaunch').onclick=async()=>{
    if(!canAccess())return;
    const active=++request;
    query.value='';
    catalog=[];
    fillOptions(categoryFilter,new Map(),'كل الأقسام');
    fillOptions(brandFilter,new Map(),'كل العلامات التجارية');
    page=0;
    results.replaceChildren();
    element('commercialPrevious').hidden=true;
    element('commercialNext').hidden=true;
    status.textContent=tr('جارٍ تحميل العبوات…');
    open(dialog);
    try {
      const packages=await loadVerifiedPackages();
      if(request!==active||!dialog.open||!canAccess())return;
      catalog=Object.entries(packages).map(([gtin,row])=>({...row,gtin})).filter(row=>product(row.genericId));
      const categories=new Map(),brands=new Map();
      for(const row of catalog){
        const id=product(row.genericId).categoryId;
        const group=category(id);
        if(group)categories.set(id,displayName(group));
        brands.set(row.brand,row.brand);
      }
      fillOptions(categoryFilter,categories,'كل الأقسام');
      fillOptions(brandFilter,brands,'كل العلامات التجارية');
      render();
    } catch {
      if(request===active&&dialog.open)status.textContent=tr('تعذر تحميل العبوات. أعد المحاولة.');
    }
  };
  element('commercialClose').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{request++;catalog=[];results.replaceChildren();});
  for (const control of [query,categoryFilter,brandFilter]) {
    control.addEventListener('input',()=>{page=0;render();});
  }
  element('commercialPrevious').onclick=()=>{page--;render();query.focus();};
  element('commercialNext').onclick=()=>{page++;render();query.focus();};
}
