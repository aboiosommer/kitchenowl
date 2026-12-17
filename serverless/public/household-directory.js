import { tr } from './localization.js';
import { doc, getDocFromServer } from 'firebase/firestore';
import { validHouseholdId } from './tenant-context.js';

export async function discoverHouseholds(db, uid) {
  const directory = await getDocFromServer(doc(db, 'householdDirectories', uid));
  const ids = directory.data()?.householdIds;
  const candidates = new Set(['home']);
  if (Array.isArray(ids)) {
    for (const id of ids.slice(0, 10)) if (validHouseholdId(id)) candidates.add(id);
  }
  const checks = await Promise.allSettled([...candidates].map(async id => {
    const profile = await getDocFromServer(doc(db, 'households', id, 'settings', 'profile'));
    const name = profile.data()?.name;
    return { id, name: typeof name === 'string' && name.length <= 80 && name.trim()
      ? name : id === 'home' ? tr('البيت') : id };
  }));
  const unavailable = checks.find(check => check.status === 'rejected' && check.reason?.code !== 'permission-denied');
  if (unavailable) throw unavailable.reason;
  return checks.flatMap(check => check.status === 'fulfilled' ? [check.value] : []);
}
