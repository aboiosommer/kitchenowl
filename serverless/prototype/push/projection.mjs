import { createHash } from 'node:crypto';

const referencePattern = /^[a-f\d]{64}$/;
const segmentPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const validSegment = value => typeof value === 'string' && segmentPattern.test(value);
const maximumAge = 15 * 60_000;

// readRecord returns only a notice already assigned to this recipient. The
// sender and browser never receive a database client through this API.
export async function resolveAuthorizedNotice({ verifySession, readRecord, isMember, clock=Date.now }, sessionToken, reference) {
  if (typeof reference !== 'string' || !referencePattern.test(reference)) return '/';
  const account = await verifySession(sessionToken);
  if (!account?.uid) return '/';
  const record = await readRecord(reference,account.uid);
  if (!record || record.recipient!==account.uid || !Number.isSafeInteger(record.expiresAt) ||
      record.expiresAt<=clock() || !validSegment(record.household) || !validSegment(record.item)) return '/';
  if (!await isMember(record.household,account.uid)) return '/';
  return '/?' + new URLSearchParams({household:record.household,item:record.item});
}

// The scheduler accepts only source-authorized staged due items. A stable
// identifier lets the dispatch ledger deduplicate polling and restarts.
export async function stageDueReminders({ readDue, saveCommitted }, now) {
  const rows = await readDue({through:now,after:now-maximumAge,limit:50});
  let saved = 0;
  for (const row of rows.slice(0,50)) {
    if (!validSegment(row.household) || !validSegment(row.item) ||
        !Number.isSafeInteger(row.dueAt) || row.dueAt > now || row.dueAt <= now-maximumAge ||
        row.status!=='postponed' || !Number.isSafeInteger(row.revision)) continue;
    const id = createHash('sha256').update(JSON.stringify([row.household,row.item,row.revision,row.dueAt])).digest('hex');
    if (await saveCommitted({id,household:row.household,item:row.item,kind:'due',committedAt:row.dueAt})) ++saved;
  }
  return saved;
}
