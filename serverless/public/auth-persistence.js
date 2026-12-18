import {browserLocalPersistence,browserSessionPersistence,indexedDBLocalPersistence} from 'firebase/auth';

// Probe an empty first-party database. Firebase owns all credential storage.
async function writableIndexedDB() {
  return new Promise(resolve=>{
    let request,settled=false;
    const timer=setTimeout(()=>finish(false),650);
    function finish(available){
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      resolve(available);
    }
    try {
      request=globalThis.indexedDB?.open('manzil-storage-check',1);
      if(!request){finish(false);return;}
      request.onupgradeneeded=()=>request.result.createObjectStore('checks');
      request.onerror=()=>finish(false);
      request.onblocked=()=>finish(false);
      request.onsuccess=()=>{
        const db=request.result;
        if(settled){db.close();return;}
        try{
          const transaction=db.transaction('checks','readwrite');
          const store=transaction.objectStore('checks');
          store.put(true,'writable');
          store.delete('writable');
          transaction.oncomplete=()=>{db.close();finish(true);};
          transaction.onabort=()=>{db.close();finish(false);};
        }catch{
          db.close();
          finish(false);
        }
      };
    }catch{finish(false);}
  });
}

export const authPersistenceOrder=[browserSessionPersistence,indexedDBLocalPersistence,browserLocalPersistence];

export async function authPersistenceFor(remember) {
  if(!remember)return browserSessionPersistence;
  return await writableIndexedDB()?indexedDBLocalPersistence:browserLocalPersistence;
}
