const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// The route selects a namespace. Firestore authorizes it on every request.
export function validHouseholdId(id) {
  return typeof id === 'string' && idPattern.test(id);
}

export function readHouseholdRoute(search) {
  const values = new URLSearchParams(search).getAll('household');
  if (!values.length) return 'home';
  return values.length === 1 && validHouseholdId(values[0]) ? values[0] : null;
}

export function favoriteStorageKey(householdId, uid) {
  if (householdId === 'home') return 'manzil-favorites-' + uid;
  return 'manzil-favorites:' + householdId + ':' + encodeURIComponent(uid);
}
