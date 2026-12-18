import { englishUi,localFormatter,tr,unreadLabel } from './localization.js';
import { collection, doc, getDocsFromServer, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, startAfter } from 'firebase/firestore';

export const notificationPageSize = 21;
export const maximumReadIds = 100;
export const maximumReleaseReadIds = 50;
const releaseIdPattern = /^[a-z0-9._-]{3,40}$/;
const maximumRetained = notificationPageSize*4;
const categories = Object.freeze({shopping:true, edits:true, purchases:true, self:false});
const kinds = new Map([
  ['added', ['shopping', 'plus', 'إضافة إلى القائمة']],
  ['repeated', ['shopping', 'plus', 'إضافة لدورة شراء جديدة']],
  ['edited', ['edits', 'pencil', 'تعديل الغرض']],
  ['cancelled', ['edits', 'close', 'إلغاء الغرض']],
  ['postponed', ['edits', 'clock', 'تأجيل الغرض']],
  ['restored', ['edits', 'undo', 'إعادة إلى القائمة']],
  ['completed', ['purchases', 'check', 'تم الشراء']],
  ['undone', ['purchases', 'undo', 'التراجع عن الشراء']],
]);
const idPattern = /^[A-Za-z0-9]{20}$/;
const timestamps = localFormatter(Intl.DateTimeFormat, {dateStyle:'short',timeStyle:'short',timeZone:'Asia/Kuwait'});
const numbers = localFormatter(Intl.NumberFormat);

function preferences(data) {
  return Object.fromEntries(Object.entries(categories).map(([key, fallback])=>[
    key, typeof data?.[key] === 'boolean' ? data[key] : fallback,
  ]));
}

export function notificationReadState(value) {
  return {
    through:value?.through ?? null,
    readIds:typeof value?.readIds === 'string' ? value.readIds.split(',').filter(id=>idPattern.test(id)) : [],
    preferences:preferences(value?.preferences),
  };
}

export function notificationFor(id, event) {
  const kind=kinds.get(event.kind);
  if (!idPattern.test(id) || !kind || !event.at?.toDate ||
      typeof event.itemName!=='string' || typeof event.itemId!=='string' || !event.itemId || event.itemId.includes('/')) return null;
  const [category, icon, defaultLabel]=kind;
  const selectionChanged=event.kind==='edited' && (event.previousQuantity!==event.quantity || event.previousUnit!==event.unit);
  return {id, category, icon, label:selectionChanged?tr('تغيير الكمية أو الوحدة'):defaultLabel,
    actorName:typeof event.actorName==='string'?event.actorName:'',
    actorUid:event.actorUid,itemId:event.itemId,itemName:event.itemName,at:event.at};
}

export function notificationsForUser(records, uid, settings) {
  return records.filter(item=>settings[item.category] && (settings.self || item.actorUid!==uid));
}

export function notificationIsRead(entry,state) {
  return Boolean(state.through && entry.at.valueOf()<=state.through.valueOf()) || state.readIds.includes(entry.id);
}

export async function changeNotificationState(db, stateRef, change) {
  return runTransaction(db,async transaction=>{
    const previous=notificationReadState((await transaction.get(stateRef)).data());
    const next={through:previous.through,readIds:previous.readIds,preferences:previous.preferences};
    if (change.all) {
      next.through=serverTimestamp();
      next.readIds=[];
    } else if (change.entry) {
      if (notificationIsRead(change.entry,previous)) return;
      if (previous.readIds.length>=maximumReadIds) throw new RangeError('notification-read-limit');
      next.readIds=[...previous.readIds,change.entry.id];
    } else {
      next.preferences=preferences(change.preferences);
    }
    transaction.set(stateRef,{...next,readIds:next.readIds.join(',')});
  });
}

export function releaseReadState(value) {
  return {
    through: value?.through ?? null,
    readIds: typeof value?.readIds === 'string' ? value.readIds.split(',').filter(id => releaseIdPattern.test(id)) : [],
  };
}

function releaseBullets(list) {
  return Array.isArray(list) ? list.filter(item => typeof item === 'string' && item.trim() && item.length <= 160).slice(0, 5) : [];
}

export function releaseNotificationFor(id, data) {
  if (!releaseIdPattern.test(id) || data?.active !== true || !data?.publishedAt?.toDate ||
      typeof data.version !== 'string' || !data.version || data.version.length > 32 ||
      typeof data.titleAr !== 'string' || !data.titleAr || data.titleAr.length > 120 ||
      typeof data.summaryAr !== 'string' || !data.summaryAr || data.summaryAr.length > 280) return null;
  return {
    id, isRelease: true, version: data.version,
    titleAr: data.titleAr, summaryAr: data.summaryAr,
    featuresAr: releaseBullets(data.featuresAr),
    improvementsAr: releaseBullets(data.improvementsAr),
    fixesAr: releaseBullets(data.fixesAr),
    titleEn: typeof data.titleEn === 'string' ? data.titleEn : '',
    summaryEn: typeof data.summaryEn === 'string' ? data.summaryEn : '',
    at: data.publishedAt,
  };
}

export function releaseIsRead(entry, state) {
  return Boolean(state.through && entry.at.valueOf() <= state.through.valueOf()) || state.readIds.includes(entry.id);
}

export async function changeReleaseReadState(db, stateRef, change) {
  return runTransaction(db, async transaction => {
    const previous = releaseReadState((await transaction.get(stateRef)).data());
    const next = { through: previous.through, readIds: previous.readIds };
    if (change.all) {
      next.through = serverTimestamp();
      next.readIds = [];
    } else if (change.entry) {
      if (releaseIsRead(change.entry, previous)) return;
      if (previous.readIds.length >= maximumReleaseReadIds) throw new RangeError('release-read-limit');
      next.readIds = [...previous.readIds, change.entry.id];
    }
    transaction.set(stateRef, { ...next, readIds: next.readIds.join(',') });
  });
}

export function initializeNotifications({db, household, allowed, online, open, goToHistory, element, button, icon}) {
  const $=id=>document.getElementById(id);
  const dialog=$('notificationDialog'), list=$('notificationItems'), status=$('notificationStatus');
  const bell=$('openNotifications'), badge=$('notificationCount'), markAll=$('readAllNotifications');
  const more=$('moreNotifications'), form=$('notificationPreferences');
  const feed=collection(db,'households',household,'activity');
  const releasesQuery=query(collection(db,'appReleases'),orderBy('publishedAt','desc'),limit(10));
  const releaseRefreshIntervalMs = 5 * 60 * 1000;
  let uid=null, generation=0, view=0, stopFeed, stopState, stopReleaseState, lastReleaseFetch=0;
  let latest=[], releases=[], older=new Map(), anchor=null, latestAnchor=null, cursor=null, feedReady=false, stateReady=false, releaseStateReady=false;
  let historyEnd=false, statusError='', paging=false, saving=false, failed=false;
  let state=notificationReadState();
  let releaseState=releaseReadState();

  function records(snapshot) {
    return snapshot.docs.map(doc=>notificationFor(doc.id,doc.data())).filter(Boolean);
  }
  function settingsValue() {
    return Object.fromEntries(Object.keys(categories).map(name=>[name,form.elements.namedItem(name).checked]));
  }
  function settingsFromServer() {
    const dirty=form.dataset.dirty==='true';
    if (dirty) return;
    for (const [name,enabled] of Object.entries(state.preferences)) form.elements.namedItem(name).checked=enabled;
  }
  function paint() {
    const authorized=Boolean(uid) && allowed();
    bell.hidden=!authorized;
    const activityUnread=authorized && stateReady ? notificationsForUser(latest,uid,state.preferences).filter(item=>!notificationIsRead(item,state)).length : 0;
    const releaseUnread=authorized && releaseStateReady ? releases.filter(item=>!releaseIsRead(item,releaseState)).length : 0;
    const count=activityUnread+releaseUnread;
    const capped=count>=notificationPageSize;
    badge.hidden=!count;
    badge.textContent=count?numbers.format(capped?notificationPageSize-1:count)+(capped?'+':''):'';
    bell.setAttribute('aria-label',unreadLabel(capped?notificationPageSize-1:count,capped));
    if (!dialog.open) return;
    const enabled=authorized && online() && feedReady && stateReady && !failed;
    $('retryNotifications').hidden=!failed;
    markAll.disabled=!enabled || saving || (!count && !older.size && !latest.length && !releases.length);
    const cappedHistory=older.size>=maximumRetained;
    more.hidden=!(cursor??anchor) || historyEnd || cappedHistory;
    $('allNotificationActivity').hidden=!cappedHistory;
    more.disabled=!enabled || paging;
    form.querySelector('button[type=submit]').disabled=!enabled || saving;
    for (const control of form.querySelectorAll('input')) control.disabled=!enabled || saving;
    status.textContent=statusError || (failed?tr('تعذر تحميل الإشعارات. أغلقها ثم حاول مجدداً.'):
      !online()?tr('انقطع الاتصال. تعرض آخر الإشعارات المتاحة.'):
      !feedReady || !stateReady?tr('جارٍ تحميل الإشعارات…'):'');
    const all=new Map([...older,...latest.map(entry=>[entry.id,entry])]);
    const visible=[...releases,...notificationsForUser([...all.values()],uid,state.preferences)]
      .sort((a,b)=>a.at.valueOf()>b.at.valueOf()?-1:a.at.valueOf()<b.at.valueOf()?1:0);
    const focused=list.contains(document.activeElement) ? document.activeElement : null;
    const focusId=focused?.closest('[data-event-id]')?.dataset.eventId;
    const wasReading=focused?.classList.contains('notification-read');
    list.replaceChildren(...visible.map(entry=>{
      if (entry.isRelease) {
        const read=releaseIsRead(entry,releaseState);
        const row=element('article','notification-row notification-release');
        row.dataset.eventId=entry.id;
        row.classList.toggle('notification-unread',!read);
        const visual=element('span','round-icon');
        visual.append(icon('bell'));
        const body=element('div','notification-body');
        const heading=element('strong',null,tr('تحديث التطبيق')+' · '+tr('إصدار')+' '+entry.version);
        const titleText=element('div',null,(englishUi() && entry.titleEn ? entry.titleEn : entry.titleAr));
        const summaryText=element('p','notification-release-summary muted',(englishUi() && entry.summaryEn ? entry.summaryEn : entry.summaryAr));
        const sections = [
          ['جديد', entry.featuresAr],
          ['تحسين', entry.improvementsAr],
          ['إصلاح', entry.fixesAr],
        ].filter(([, items]) => items.length);
        const time=element('time','muted',timestamps.format(entry.at.toDate()));
        time.dateTime=entry.at.toDate().toISOString();
        body.append(heading,titleText,summaryText);
        if (sections.length) {
          const highlights=element('ul','notification-release-list');
          for (const [tag, items] of sections) {
            for (const text of items) {
              const li=element('li');
              li.append(element('span','notification-release-tag',tr(tag)), document.createTextNode(' ' + text));
              highlights.append(li);
            }
          }
          body.append(highlights);
        }
        body.append(time);
        row.append(visual,body);
        if (!read) {
          const readButton=button(tr('تمييز كمقروء'),()=>writeRelease({entry}),'text-button notification-read');
          readButton.disabled=!enabled || saving;
          row.append(readButton);
        }
        return row;
      }
      const read=notificationIsRead(entry,state);
      const row=element('article','notification-row');
      row.dataset.eventId=entry.id;
      row.classList.toggle('notification-unread',!read);
      const visual=element('span','round-icon');
      visual.append(icon(entry.icon));
      const body=element('div','notification-body');
      const title=button('',()=>{dialog.close();goToHistory(entry.itemId,entry.itemName);},'notification-link');
      const titleText=element('bdi',null,entry.itemName);
      title.append(document.createTextNode(tr(entry.label)+' · '),titleText);
      const detail=element('small','muted');
      const actor=element('bdi',null,entry.actorName || (entry.actorUid===uid?tr('أنت'):tr('أحد أفراد البيت')));
      const time=element('time',null,timestamps.format(entry.at.toDate()));
      time.dateTime=entry.at.toDate().toISOString();
      detail.append(actor,document.createTextNode(' · '),time);
      body.append(title,detail);
      row.append(visual,body);
      if (!read) {
        const readButton=button(tr('تمييز كمقروء'),()=>write({entry}),'text-button notification-read');
        readButton.disabled=!enabled || saving;
        row.append(readButton);
      }
      return row;
    }));
    if (focusId) {
      const row=list.querySelector('[data-event-id="'+focusId+'"]');
      const mark=wasReading?row?.querySelector('.notification-read'):null;
      (mark && !mark.disabled ? mark : row?.querySelector('.notification-link'))?.focus({preventScroll:true});
    }
    if (!visible.length && feedReady && stateReady && !failed)
      list.append(element('p','notification-empty muted',tr('لا توجد إشعارات بهذه التفضيلات.')));
  }
  function fail(error) {
    if (error.code==='permission-denied') {
      clear();
      return;
    }
    failed=true;
    paint();
  }
  function refreshReleases(force=false) {
    if (!uid || !allowed() || !online()) return;
    const now=Date.now();
    if (!force && now-lastReleaseFetch<releaseRefreshIntervalMs) return;
    lastReleaseFetch=now;
    const active=generation;
    getDocsFromServer(releasesQuery).then(snapshot=>{
      if (active!==generation || !allowed()) return;
      releases=snapshot.docs.map(doc=>releaseNotificationFor(doc.id,doc.data())).filter(Boolean);
      paint();
    }).catch(()=>{ if (active===generation) lastReleaseFetch=0; });
  }
  function start(userId) {
    if (uid===userId || !allowed()) return;
    uid=userId;
    const active=++generation;
    const guard=()=>active===generation && allowed();
    const watch={includeMetadataChanges:true};
    stopState=onSnapshot(doc(db,'households',household,'notificationState',uid),watch,snapshot=>{
      if (!guard() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      state=notificationReadState(snapshot.data());
      stateReady=true;
      settingsFromServer();
      paint();
    }, error=>{if(guard())fail(error);});
    stopReleaseState=onSnapshot(doc(db,'users',uid,'appReleaseState','default'),watch,snapshot=>{
      if (!guard() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      releaseState=releaseReadState(snapshot.data());
      releaseStateReady=true;
      paint();
    }, ()=>{});
    refreshReleases(true);
    stopFeed=onSnapshot(query(feed,orderBy('at','desc'),limit(notificationPageSize)),watch,snapshot=>{
      if (!guard() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      if (feedReady && !snapshot.docChanges().length) return;
      const next=records(snapshot);
      if (dialog.open && (cursor || anchor)) {
        const retained=new Set(next.map(entry=>entry.id));
        for (const entry of latest) if (!retained.has(entry.id) && older.size<maximumRetained) older.set(entry.id,entry);
      }
      latest=next;
      latestAnchor=snapshot.size===notificationPageSize?snapshot.docs.at(-1):null;
      if (!dialog.open || !anchor) anchor=latestAnchor;
      feedReady=true;
      paint();
    }, error=>{if(guard())fail(error);});
  }
  async function writeRelease(change) {
    if (!uid || !allowed() || !online() || !releaseStateReady || saving) return;
    const active=generation;
    saving=true; statusError=''; paint();
    try {
      await changeReleaseReadState(db,doc(db,'users',uid,'appReleaseState','default'),change);
    } catch(error) {
      if (active===generation) statusError=error instanceof RangeError
        ? tr('بلغت حد التمييز الفردي. يمكنك تمييز كل الإشعارات كمقروءة.')
        : tr('تعذر حفظ التغيير. حاول مجدداً عند عودة الاتصال.');
    } finally {
      if (active===generation) {saving=false;paint();}
    }
  }
  async function write(change) {
    if (!uid || !allowed() || !online() || !stateReady || saving) return;
    const active=generation;
    saving=true; statusError='';paint();
    try {
      await changeNotificationState(db,doc(db,'households',household,'notificationState',uid),change);
      if (change.all && releaseStateReady) await changeReleaseReadState(db,doc(db,'users',uid,'appReleaseState','default'),{all:true});
      if (active===generation && change.preferences) {form.dataset.dirty='false';settingsFromServer();}
    } catch(error) {
      if (active===generation) statusError=error instanceof RangeError
        ? tr('بلغت حد التمييز الفردي. يمكنك تمييز كل الإشعارات كمقروءة.')
        : tr('تعذر حفظ التغيير. حاول مجدداً عند عودة الاتصال.');
    } finally {
      if (active===generation) {saving=false;paint();}
    }
  }
  function resetPage() {
    view++;
    older.clear();
    anchor=latestAnchor;
    cursor=null;
    paging=false;
    historyEnd=false;
  }
  more.onclick=async()=>{
    const boundary=cursor??anchor;
    if (!boundary || !uid || !allowed() || !online() || paging) return;
    const activeView=view;
    paging=true;statusError='';paint();
    try {
      const next=await getDocsFromServer(query(feed,orderBy('at','desc'),startAfter(boundary),limit(notificationPageSize)));
      if (activeView!==view || !allowed() || !dialog.open) return;
      for (const entry of records(next)) if (older.size<maximumRetained) older.set(entry.id,entry);
      cursor=next.docs.at(-1)??cursor;
      historyEnd=next.size<notificationPageSize;
    } catch { if(activeView===view)statusError=tr('تعذر تحميل الإشعارات الأقدم. أعد المحاولة.'); }
    finally { if(activeView===view){paging=false;paint();} }
  };
  form.oninput=()=>{form.dataset.dirty='true';};
  form.onsubmit=event=>{event.preventDefault();void write({preferences:settingsValue()});};
  markAll.onclick=()=>void write({all:true});
  $('allNotificationActivity').onclick=()=>{dialog.close();goToHistory();};
  bell.onclick=()=>{if(uid && allowed()){refreshReleases();open(dialog);paint();}};
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshReleases();});
  $('closeNotifications').onclick=()=>dialog.close();
  $('retryNotifications').onclick=()=>{
    const userId=uid;
    if (!userId || !allowed() || !online()) return;
    clear();
    start(userId);
    open(dialog);
    paint();
  };
  dialog.addEventListener('close',()=>{
    resetPage(); list.replaceChildren(); statusError=''; form.dataset.dirty='false'; settingsFromServer();
  });

  function clear() {
    generation++;
    stopFeed?.(); stopState?.(); stopReleaseState?.();
    stopFeed=stopState=stopReleaseState=null;
    uid=null; latest=[]; releases=[]; lastReleaseFetch=0; anchor=latestAnchor=null; feedReady=stateReady=releaseStateReady=false; statusError=''; saving=failed=false;
    resetPage(); state=notificationReadState(); releaseState=releaseReadState();
    form.dataset.dirty='false';
    settingsFromServer();
    if(dialog.open)dialog.close();
    list.replaceChildren();status.textContent='';
    paint();
  }
  return {start,clear,sync:paint};
}
