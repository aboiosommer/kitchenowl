// Fetch the shared registry only after a household lookup misses a valid GTIN.
let pendingPackages;

export function loadVerifiedPackages() {
  pendingPackages ??= fetch('./verified-packages-v1.json', { signal: AbortSignal.timeout(5000) })
    .then(async response => {
      if (!response.ok) throw new Error('Verified package catalogue unavailable');
      const packages = await response.json();
      if (!packages || Array.isArray(packages) || typeof packages !== 'object') {
        throw new Error('Invalid verified package catalogue');
      }
      return packages;
    })
    .catch(error => {
      pendingPackages = undefined;
      throw error;
    });
  return pendingPackages;
}

export async function lookupVerifiedPackage(code) {
  if (code.format !== 'GTIN') return null;
  const packages = await loadVerifiedPackages();
  return Object.hasOwn(packages, code.id) ? packages[code.id] : null;
}
