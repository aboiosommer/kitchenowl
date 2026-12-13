import { collection, doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';

function sameRevision(current, expected) {
  return current.status === expected.status &&
    (current.cycle ?? 'legacy') === (expected.cycle ?? 'legacy') &&
    current.updatedAt?.isEqual(expected.updatedAt);
}

async function commitChange(db, target, expected, change) {
  try {
    return await runTransaction(db, async transaction => {
      const current = (await transaction.get(target)).data();
      return change(transaction, current);
    });
  } catch (error) {
    // The rules can reject a stale commit before Firestore retries it. Confirm
    // that the caller still has read access and the item actually changed.
    if (error.code !== 'permission-denied' && error.code !== 'aborted') throw error;
    const current = (await getDocFromServer(target)).data();
    if (current && (!expected || !sameRevision(current, expected))) return 'conflict';
    throw error;
  }
}

export function saveShoppingItem(db, target, item, selection, uid, expected) {
  const nextCycle = doc(collection(target, 'purchases')).id;
  const { quantity, unit } = selection;

  return commitChange(db, target, expected, (transaction, current) => {
    if (!current) {
      if (expected) return 'conflict';
      transaction.set(target, {
        name: item.name, category: item.category, quantity, unit,
        status: 'pending', addedBy: uid, completedBy: null,
        updatedAt: serverTimestamp(), cycle: nextCycle,
      });
      return 'added';
    }

    if (current.status === 'pending') return 'already-pending';
    if (!expected || !sameRevision(current, expected)) return 'conflict';

    transaction.set(doc(target, 'purchases', current.cycle ?? 'legacy'), current);
    transaction.update(target, {
      quantity, unit, status: 'pending', completedBy: null,
      updatedAt: serverTimestamp(), cycle: nextCycle,
    });
    return 'repeated';
  });
}

export function transitionShoppingItem(db, target, uid, expected) {
  return commitChange(db, target, expected, (transaction, current) => {
    if (!current || !sameRevision(current, expected)) return 'conflict';

    const completing = current.status === 'pending';
    transaction.update(target, {
      status: completing ? 'completed' : 'pending',
      completedBy: completing ? uid : null,
      updatedAt: serverTimestamp(),
    });
    return completing ? 'completed' : 'undone';
  });
}
