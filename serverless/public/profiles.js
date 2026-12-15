import { collection, doc, getDocFromServer, limit, onSnapshot, query, runTransaction, serverTimestamp } from 'firebase/firestore';

const household = 'households/home';
const validName = /^\p{L}[\p{L}\p{M}\p{N} .’'_-]*$/u;
const roleNames = { owner:'مالك البيت', admin:'مشرف البيت', member:'فرد من البيت' };

export function profileReference(db, path, uid) {
  return doc(db, path, 'profiles', uid);
}

export function cleanDisplayName(value) {
  const name = value.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  return [...name].length <= 60 && validName.test(name) ? name : '';
}

export async function saveDisplayName(db, uid, name) {
  const ref = profileReference(db, household, uid);
  await runTransaction(db, async transaction => {
    const previous = await transaction.get(ref);
    if (previous.data()?.displayName === name) return;
    if (previous.exists()) transaction.update(ref, {displayName:name, updatedAt:serverTimestamp()});
    else transaction.set(ref, {displayName:name, createdAt:serverTimestamp(), updatedAt:serverTimestamp()});
  });
}

export function profileTone(uid) {
  return [...uid].reduce((total, char) => (total * 39 + char.codePointAt(0)) % 4, 0);
}

export function initializeHouseholdProfiles({db, auth, canWrite, onChange, announce}) {
  const $ = id => document.getElementById(id);
  const form = $('profileForm');
  const input = $('displayName');
  const submit = $('saveDisplayName');
  const heading = $('accountProfileName');
  const status = $('profileRole');
  const avatar = $('profileInitial');
  const profiles = new Map();
  let stop = null;
  let generation = 0;
  let uid = null;
  let role = 'member';
  let saving = null;
  let presentedName='';

  function paint() {
    const displayName = profiles.get(uid);
    heading.textContent = displayName ?? 'حسابك المعتمد';
    status.textContent = uid ? roleNames[role] + ' · عضو نشط' : '';
    avatar.textContent = displayName ? [...displayName][0] : '';
    avatar.hidden = !displayName;
    $('profileAvatarIcon').hidden = Boolean(displayName);
    $('profileAvatar').dataset.tone = String(profileTone(uid ?? ''));
    if (input.value===presentedName) input.value=displayName ?? '';
    presentedName=displayName ?? '';
    submit.disabled = !canWrite() || Boolean(saving);
  }

  async function refreshName(viewUid, active) {
    const snapshot = await getDocFromServer(profileReference(db, household, viewUid));
    if (active !== generation || uid !== viewUid) return;
    if (snapshot.exists()) profiles.set(viewUid, snapshot.data().displayName);
    paint();
    onChange();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = cleanDisplayName(input.value);
    const user = auth.currentUser;
    if (!name) {
      announce('أدخل اسماً صالحاً يبدأ بحرف ويحتوي على ٦٠ حرفاً أو أقل.', true);
      return;
    }
    if (!canWrite() || !user || user.uid !== uid || saving) return;
    const active = generation;
    const operation = {uid:user.uid};
    saving = operation;
    paint();
    try {
      await saveDisplayName(db, user.uid, name);
      if (active !== generation || uid !== user.uid) return;
      profiles.set(user.uid, name);
      input.value = name;
      announce('تم حفظ اسم العرض.');
      onChange();
      refreshName(user.uid, active).catch(() => {});
    } catch {
      if (active === generation) announce('تعذر حفظ الاسم. تحقق من الاتصال وحاول مرة أخرى.', true);
    } finally {
      if (saving === operation) {
        saving = null;
        paint();
      }
    }
  });

  function clear() {
    generation++;
    stop?.();
    stop = null;
    uid = null;
    saving = null;
    role = 'member';
    profiles.clear();
    input.value = '';
    presentedName='';
    paint();
  }

  return {
    start(viewUid) {
      if (uid === viewUid) return;
      uid = viewUid;
      const active = ++generation;
      const directory = collection(db, household, 'profiles');
      stop = onSnapshot(query(directory, limit(50)), {includeMetadataChanges:true}, snapshot => {
        if (active !== generation || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        const oldNames = JSON.stringify([...profiles]);
        profiles.clear();
        for (const entry of snapshot.docs) profiles.set(entry.id, entry.data().displayName);
        paint();
        if (oldNames !== JSON.stringify([...profiles])) onChange();
      }, () => {});
      paint();
    },
    setRole(nextRole) {
      role = Object.hasOwn(roleNames, nextRole) ? nextRole : 'member';
      paint();
    },
    nameFor(actorUid) { return profiles.get(actorUid) ?? ''; },
    sync:paint,
    clear,
  };
}
