import { tr } from './localization.js';
import { collection, doc, getDocFromServer, limit, onSnapshot, query, runTransaction, serverTimestamp } from 'firebase/firestore';

const home = 'households/home';
const validName = /^\p{L}[\p{L}\p{M}\p{N} .’'_-]*$/u;
const roleNames = { owner:'مالك البيت', admin:'مشرف البيت', member:'فرد من البيت' };

export function profileReference(db, path, uid) {
  return doc(db, path, 'profiles', uid);
}

export function cleanDisplayName(value) {
  const name = value.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  return [...name].length <= 60 && validName.test(name) ? name : '';
}

export function cleanHouseholdUsername(value) {
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(username) ? username : '';
}

export async function saveDisplayName(db, uid, name, username, household=home) {
  const ref = profileReference(db, household, uid);
  await runTransaction(db, async transaction => {
    const previous = await transaction.get(ref);
    const old = previous.data();
    if (old?.displayName === name && (username === undefined || (old.username ?? null) === username)) return;
    const changes = {displayName:name, updatedAt:serverTimestamp()};
    if (username !== undefined) changes.username = username;
    if (previous.exists()) transaction.update(ref, changes);
    else transaction.set(ref, {...changes, createdAt:serverTimestamp()});
  });
}

export function profileTone(uid) {
  return [...uid].reduce((total, char) => (total * 39 + char.codePointAt(0)) % 4, 0);
}

export function initializeHouseholdProfiles({db, auth, household, canWrite, onChange, announce}) {
  const $ = id => document.getElementById(id);
  const form = $('profileForm');
  const input = $('displayName');
  const usernameInput = $('householdUsername');
  const usernameLabel = $('accountUsername');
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
  let presentedUsername='';

  function paint() {
    const profile = profiles.get(uid);
    const displayName = profile?.displayName;
    const username = profile?.username ?? '';
    usernameLabel.textContent = username ? '@' + username : '';
    usernameLabel.hidden = !username;
    if (usernameInput.value === presentedUsername) usernameInput.value = username;
    presentedUsername = username;
    heading.textContent = displayName ?? tr('حسابك المعتمد');
    status.textContent = uid ? tr(roleNames[role]) + tr(' · عضو نشط') : '';
    avatar.textContent = displayName ? [...displayName][0] : '';
    avatar.hidden = !displayName;
    $('profileAvatarIcon').toggleAttribute('hidden',Boolean(displayName));
    $('profileAvatar').dataset.tone = String(profileTone(uid ?? ''));
    if (input.value===presentedName) input.value=displayName ?? '';
    presentedName=displayName ?? '';
    submit.disabled = !canWrite() || Boolean(saving);
  }

  async function refreshName(viewUid, active) {
    const snapshot = await getDocFromServer(profileReference(db, household, viewUid));
    if (active !== generation || uid !== viewUid) return;
    if (snapshot.exists()) profiles.set(viewUid, snapshot.data());
    paint();
    onChange();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = cleanDisplayName(input.value);
    const username = cleanHouseholdUsername(usernameInput.value);
    if (usernameInput.value.trim() && !username) {
      announce(tr('استخدم ٣ إلى ٢٤ حرفاً إنجليزياً أو رقماً أو شرطة سفلية لاسم المستخدم.'), true);
      return;
    }
    const user = auth.currentUser;
    if (!name) {
      announce(tr('أدخل اسماً صالحاً يبدأ بحرف ويحتوي على ٦٠ حرفاً أو أقل.'), true);
      return;
    }
    if (!canWrite() || !user || user.uid !== uid || saving) return;
    const active = generation;
    const operation = {uid:user.uid};
    saving = operation;
    paint();
    try {
      await saveDisplayName(db, user.uid, name, username || null, household);
      if (active !== generation || uid !== user.uid) return;
      profiles.set(user.uid, {displayName:name,username});
      usernameInput.value = username;
      input.value = name;
      announce(tr('تم حفظ اسم العرض.'));
      onChange();
      refreshName(user.uid, active).catch(() => {});
    } catch {
      if (active === generation) announce(tr('تعذر حفظ الاسم. تحقق من الاتصال وحاول مرة أخرى.'), true);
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
    usernameInput.value = '';
    presentedUsername='';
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
        for (const entry of snapshot.docs) {
          const {displayName, username} = entry.data();
          profiles.set(entry.id, {displayName, username:username ?? ''});
        }
        paint();
        if (oldNames !== JSON.stringify([...profiles])) onChange();
      }, () => {});
      paint();
    },
    setRole(nextRole) {
      role = Object.hasOwn(roleNames, nextRole) ? nextRole : 'member';
      paint();
    },
    nameFor(actorUid) { return profiles.get(actorUid)?.displayName ?? ''; },
    sync:paint,
    clear,
  };
}
