// Only retail metadata belongs here. A pack ID never constitutes a barcode match.
const sources = new Map([
  ['LuLu Kuwait', ['gcc.luluhypermarket.com','bf1af2.akinoncloudcdn.com','/products/']],
  ['City Hypermarket',['www.cityhyper.com','ed0f1e.cdn.akinoncloud.com','/products/']],
  ['Salwa Co-op',['salwacoop.app','api.salwacoop.app','/uploads/products/']],
  ['eBaqala',['ebaqala.com','ebaqala.com','/']]
]);

export function attachPacks(catalog, packs = []) {
  const {products, families, variantKeys} = catalog;
  const pending = new Map();
  for (const {id,parentId,nameAr,nameEn,store,image,page} of packs) {
    const parent = products.get(parentId);
    const hosts = sources.get(store);
    if (!parent || !/^kw_[0-9a-f]{16}$/.test(id) || products.has(id) || pending.has(id) ||
        !nameAr || !nameEn || nameAr.length>128 || !hosts ||
        !page.startsWith('https://'+hosts[0]+'/') || !image.startsWith('https://'+hosts[1]+hosts[2]) ||
        !/\.(jpg|jpeg|webp|png)$/i.test(image)) throw Error('Invalid retail pack: '+id);
    pending.set(id,{key:id,nameAr,nameEn,categoryId:parent.categoryId,subcategoryId:parent.subcategoryId,
      aliases:{ar:[parent.nameAr],en:[parent.nameEn]},units:['عبوة'],defaultUnit:'عبوة',
      pack:{parentId,store,image,page}});
  }
  for (const [key,item] of pending) {
    products.set(key,item);
    variantKeys.add(key);
    const parent=item.pack.parentId;
    if (!families.has(parent)) families.set(parent,[]);
    families.get(parent).push(key);
  }
  return catalog;
}

// Do not contact any retailer during normal browsing or searches.
export function photoControl(item,en) {
  const {store,image,page}=item.pack;
  const box=document.createElement('div');
  box.className='pack-preview';
  const button=document.createElement('button');
  button.type='button';
  button.textContent=(en?'Load photo from ':'تحميل الصورة من ')+store;
  button.setAttribute('aria-expanded','false');
  const panel=document.createElement('div');
  panel.hidden=true;
  button.onclick=()=>{
    if(!panel.childElementCount){
      const img=document.createElement('img');
      img.alt=en?item.nameEn:item.nameAr;
      img.referrerPolicy='no-referrer';
      img.loading='lazy';
      img.decoding='async';
      const link=document.createElement('a');
      link.href=page;
      link.target='_blank';
      link.rel='noopener noreferrer';
      link.textContent=en?'Store page ↗':'صفحة المتجر ↗';
      img.onerror=()=>{
        img.remove();
        link.textContent=en?'Photo unavailable · Open store ↗':'الصورة غير متاحة · فتح المتجر ↗';
      };
      panel.append(img,link);
      img.src=image;
    }
    panel.hidden=!panel.hidden;
    button.setAttribute('aria-expanded',String(!panel.hidden));
    button.textContent=panel.hidden?((en?'Show photo · ':'عرض الصورة · ')+store):(en?'Close preview':'إغلاق المعاينة');
  };
  box.append(button,panel);
  return box;
}
