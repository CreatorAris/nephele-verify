import { createC2pa, Reader, Context } from './vendor/c2pa-web-0.15.4/index.js';

let runtimePromise;
const TRUST_FILES = ['C2PA-TRUST-LIST.pem', 'C2PA-TSA-TRUST-LIST.pem', 'NEPHELE-TRUST-LIST.pem'];

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const anchors = await Promise.all(TRUST_FILES.map(async name => {
        const response = await fetch(new URL(`./trust/${name}`, import.meta.url));
        if (!response.ok) throw new Error(`Trust bundle unavailable: ${response.status}`);
        const pem = await response.text();
        if (!pem.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Invalid trust bundle');
        return pem;
      }));
      const sdk = await createC2pa({
        wasmSrc: new URL('./vendor/c2pa-web-0.15.4/resources/c2pa_bg.wasm', import.meta.url).href
      });
      const context = trustAnchors => new Context({
        verify: {
          verifyAfterReading: true, verifyTrust: true, verifyTimestampTrust: true,
          ocspFetch: false, remoteManifestFetch: false
        },
        trust: { verifyTrustList: true, trustAnchors }
      });
      return { sdk, official: context(anchors.slice(0, 2).join('\n')), nephele: context(anchors.join('\n')) };
    })().catch(error => {
      runtimePromise = undefined;
      throw error;
    });
  }
  return runtimePromise;
}

async function readStore(sdk, context, file, format) {
  const reader = await Reader.fromBlob(sdk, format, file, context);
  if (!reader) return null;
  try {
    return await reader.manifestStore();
  } finally {
    await reader.free();
  }
}

function activeResults(store) {
  return store?.validation_results?.activeManifest || {};
}

function hasSuccess(store, code) {
  return (activeResults(store).success || []).some(item => item.code === code);
}

function nestedFailures(value) {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => key === 'failure' && Array.isArray(item)
    ? item : nestedFailures(item));
}

function declarations(manifest) {
  const authors = [], rights = [], actions = [], sources = [];
  for (const assertion of manifest.assertions || []) {
    const data = assertion.data || {};
    if (assertion.label === 'stds.schema-org.CreativeWork') {
      for (const author of [data.author].flat().filter(Boolean)) {
        const name = typeof author === 'string' ? author : author.name;
        if (typeof name === 'string') authors.push(name);
      }
      if (typeof data.copyrightNotice === 'string') rights.push(data.copyrightNotice);
    }
    if (assertion.label?.startsWith('c2pa.actions')) {
      for (const action of data.actions || []) {
        if (typeof action.action === 'string') actions.push(action.action);
        if (typeof action.digitalSourceType === 'string') sources.push(action.digitalSourceType);
      }
    }
  }
  const generators = manifest.claim_generator_info || [];
  const generator = generators.map(item => [item.name, item.version].filter(Boolean).join(' ')).join(', ')
    || manifest.claim_generator || '';
  return { author: authors.join(', '), copyright: rights.join(', '), actions, sources, generator };
}

export function summarizeC2pa(store, officialStore, fileName) {
  const manifest = store?.manifests?.[store.active_manifest];
  if (!manifest) return { nepType: 'c2pa', fileName, found: false, verdict: 'partial' };

  const results = activeResults(store);
  const success = results.success || [];
  const failures = [...(results.failure || []), ...(store.validation_status || [])];
  const ingredientFailures = nestedFailures(store.validation_results?.ingredientDeltas);
  failures.push(...ingredientFailures);
  const uniqueFailures = [...new Map(failures.map(item => [JSON.stringify(item), item])).values()];
  const nonTrustFailures = uniqueFailures.filter(item => item.code !== 'signingCredential.untrusted');
  const signatureValid = hasSuccess(store, 'claimSignature.validated')
    && !(results.failure || []).some(item => item.code?.startsWith('claimSignature.'));
  const contentValid = success.some(item => /^assertion\.(dataHash|bmffHash|boxesHash|collectionHash)\.match$/.test(item.code))
    && !nonTrustFailures.some(item => /(?:Hash|hashedURI)\.(?:mismatch|malformed|missing)/.test(item.code));
  const trust = hasSuccess(officialStore, 'signingCredential.trusted') ? 'official'
    : hasSuccess(store, 'signingCredential.trusted') ? 'nephele' : 'unknown';
  const semanticOnly = nonTrustFailures.length > 0
    && nonTrustFailures.every(item => item.code === 'assertion.action.malformed');
  const state = String(store.validation_state || '').toLowerCase();
  let verdict = 'partial';
  if ((nonTrustFailures.length && !semanticOnly) || !signatureValid || !contentValid) verdict = 'fail';
  else if (!nonTrustFailures.length && trust !== 'unknown' && ['trusted', 'valid'].includes(state)) verdict = 'pass';

  const timestampValidated = hasSuccess(store, 'timeStamp.validated');
  const timestampTrusted = hasSuccess(store, 'timeStamp.trusted');
  const informational = results.informational || [];
  return {
    nepType: 'c2pa', fileName, found: true, verdict, signatureValid, contentValid, trust,
    semanticOnly, state: store.validation_state || '',
    timestamp: timestampValidated ? (timestampTrusted ? 'trusted' : 'untrusted') : 'unavailable',
    timestampTrust: hasSuccess(officialStore, 'timeStamp.trusted') ? 'official' : 'nephele',
    signature: manifest.signature_info || {},
    declarations: declarations(manifest),
    failures: uniqueFailures, informational,
    manifestId: store.active_manifest, specVersion: store.validation_results?.specVersion || '',
    sdkVersion: '0.15.4'
  };
}

export async function verifyC2pa(file, format) {
  const { sdk, official, nephele } = await loadRuntime();
  const officialStore = await readStore(sdk, official, file, format);
  if (!officialStore?.active_manifest) return summarizeC2pa(null, null, file.name);
  // Determine trust from verified chains, never from a certificate's display name.
  const store = hasSuccess(officialStore, 'signingCredential.trusted')
    && hasSuccess(officialStore, 'timeStamp.trusted')
    ? officialStore : await readStore(sdk, nephele, file, format);
  return summarizeC2pa(store, officialStore, file.name);
}
