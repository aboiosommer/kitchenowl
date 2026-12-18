/**
 * Authorized, idempotent release-announcement publisher for MANZIL (/appReleases/{releaseId}).
 *
 * Usage:
 *   node ops/publish-release.mjs --file <release.json> [--dry-run] [--emulator] [--project manzil-bdcbf]
 *
 * Production auth uses MANZIL_ACCESS_TOKEN or `gcloud auth print-access-token`.
 * Never embed credentials or commit service-account keys.
 */
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const idPattern = /^[a-z0-9._-]{3,40}$/;
const forbiddenPattern = /firestore\.rules|households\/|127\.0\.0\.1|AIza[0-9A-Za-z_-]{20,}|gh[po]_|BEGIN .*PRIVATE KEY/i;

export function validateReleasePayload(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Release payload must be a JSON object.');
  const { releaseId, version, publishedAt, titleAr, summaryAr, featuresAr = [], improvementsAr = [], fixesAr = [], titleEn = '', summaryEn = '', active = true } = raw;
  if (typeof releaseId !== 'string' || !idPattern.test(releaseId)) throw new Error('Invalid releaseId (must match ^[a-z0-9._-]{3,40}$).');
  if (typeof version !== 'string' || !version.trim() || version.length > 32) throw new Error('Invalid version.');
  const ts = Date.parse(publishedAt);
  if (typeof publishedAt !== 'string' || Number.isNaN(ts)) throw new Error('Invalid publishedAt ISO timestamp.');
  if (typeof titleAr !== 'string' || !titleAr.trim() || titleAr.length > 120) throw new Error('Invalid titleAr (1-120 chars).');
  if (typeof summaryAr !== 'string' || !summaryAr.trim() || summaryAr.length > 280) throw new Error('Invalid summaryAr (1-280 chars).');
  if (typeof active !== 'boolean') throw new Error('active must be boolean.');
  const checkList = (arr, name) => {
    if (!Array.isArray(arr) || arr.length > 5) throw new Error(`${name} must be an array of at most 5 strings.`);
    for (const item of arr) {
      if (typeof item !== 'string' || !item.trim() || item.length > 160) throw new Error(`Invalid item in ${name}.`);
    }
    return arr.map(s => s.trim());
  };
  const payload = {
    releaseId,
    version: version.trim(),
    publishedAt: new Date(ts).toISOString(),
    titleAr: titleAr.trim(),
    summaryAr: summaryAr.trim(),
    featuresAr: checkList(featuresAr, 'featuresAr'),
    improvementsAr: checkList(improvementsAr, 'improvementsAr'),
    fixesAr: checkList(fixesAr, 'fixesAr'),
    titleEn: typeof titleEn === 'string' ? titleEn.trim().slice(0, 120) : '',
    summaryEn: typeof summaryEn === 'string' ? summaryEn.trim().slice(0, 280) : '',
    active,
  };
  if (forbiddenPattern.test(JSON.stringify(payload))) {
    throw new Error('Release payload contains forbidden internal or security-sensitive details.');
  }
  return payload;
}

function toFirestoreFields(p) {
  const str = s => ({ stringValue: s });
  const arr = list => ({ arrayValue: { values: list.map(str) } });
  return {
    fields: {
      version: str(p.version),
      publishedAt: { timestampValue: p.publishedAt },
      titleAr: str(p.titleAr),
      summaryAr: str(p.summaryAr),
      featuresAr: arr(p.featuresAr),
      improvementsAr: arr(p.improvementsAr),
      fixesAr: arr(p.fixesAr),
      titleEn: str(p.titleEn),
      summaryEn: str(p.summaryEn),
      active: { booleanValue: p.active },
    },
  };
}

export async function publishRelease(raw, { dryRun = false, emulator = false, project = 'manzil-bdcbf', token = '' } = {}) {
  const p = validateReleasePayload(raw);
  if (dryRun) return { status: 'dry-run-valid', releaseId: p.releaseId, version: p.version };

  const emuHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulator && !emuHost) throw new Error('FIRESTORE_EMULATOR_HOST is required with --emulator.');
  const baseUrl = emulator
    ? `http://${emuHost}/v1/projects/${project}/databases/(default)/documents/appReleases/${p.releaseId}`
    : `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/appReleases/${p.releaseId}`;

  const bearer = emulator ? 'owner' : (token || process.env.MANZIL_ACCESS_TOKEN || execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim());
  const headers = { 'Authorization': `Bearer ${bearer}`, 'Content-Type': 'application/json' };

  const existingRes = await fetch(baseUrl, { headers });
  if (existingRes.ok) {
    const existing = await existingRes.json();
    const f = existing.fields ?? {};
    if (f.version?.stringValue === p.version && f.titleAr?.stringValue === p.titleAr && f.summaryAr?.stringValue === p.summaryAr) {
      return { status: 'already-published', releaseId: p.releaseId, version: p.version };
    }
    throw new Error(`Conflict: release ${p.releaseId} already exists with different content.`);
  }
  if (existingRes.status !== 404) {
    throw new Error(`Unexpected Firestore GET status ${existingRes.status}: ${await existingRes.text()}`);
  }

  const createRes = await fetch(`${baseUrl}?currentDocument.exists=false`, {
    method: 'PATCH', headers, body: JSON.stringify(toFirestoreFields(p)),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to publish release ${p.releaseId} (${createRes.status}): ${await createRes.text()}`);
  }
  return { status: 'published', releaseId: p.releaseId, version: p.version };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('publish-release.mjs')) {
  const argv = process.argv.slice(2);
  const flag = name => argv.includes(name);
  const opt = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const file = opt('--file');
  if (!file) {
    console.error('Usage: node ops/publish-release.mjs --file <release.json> [--dry-run] [--emulator] [--project manzil-bdcbf]');
    process.exit(1);
  }
  const raw = JSON.parse(await readFile(resolve(file), 'utf8'));
  const emulator = flag('--emulator');
  const project = opt('--project') ?? (emulator ? 'demo-manzil' : 'manzil-bdcbf');
  const result = await publishRelease(raw, { dryRun: flag('--dry-run'), emulator, project });
  console.log(JSON.stringify(result));
}
