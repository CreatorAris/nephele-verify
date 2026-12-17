<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/CreatorAris/CreatorAris/dist/github-snake-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/CreatorAris/CreatorAris/dist/github-snake.svg" />
  <img alt="github contribution snake animation" src="https://raw.githubusercontent.com/CreatorAris/CreatorAris/dist/github-snake.svg" />
</picture>

# Nephele Verify

Independent verification page for [Nephele Workshop](https://nephele.arisfusion.com) digital evidence (`.nep`). Single-file HTML, no build step, no server, no telemetry.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![No Build](https://img.shields.io/badge/build-none-green.svg)](#self-host)
[![Mirrorable](https://img.shields.io/badge/mirrorable-yes-purple.svg)](#self-host)
[![GitHub stars](https://img.shields.io/github/stars/CreatorAris/nephele-verify.svg)](https://github.com/CreatorAris/nephele-verify/stargazers)
[![GitHub last commit](https://img.shields.io/github/last-commit/CreatorAris/nephele-verify.svg)](https://github.com/CreatorAris/nephele-verify/commits)

[中文文档](README_ZH.md) · [verify.arisfusion.com](https://verify.arisfusion.com)

</div>

## Current snapshot

Client release: **0.9.4-beta.1**, released 2026-12-17. It is the same directory that is deployed at [verify.arisfusion.com](https://verify.arisfusion.com).

Every file is read from the client repository's `v0.9.4-beta.1` tag, not a working tree. The last commit that touched a mirrored file is `8f625b162847991956996e53322ce00f22e192ff`. File mappings and SHA-256 digests are in [SNAPSHOT.json](SNAPSHOT.json); the `v0.9.4-beta.1` tag in this repository marks this snapshot.

Since the previous snapshot (0.8.1-beta): changed `index.html`; added `c2pa.js`, `trust/C2PA-TRUST-LIST.pem`, `trust/C2PA-TSA-TRUST-LIST.pem`, `trust/NEPHELE-TRUST-LIST.pem`, `vendor/JSZIP-LICENSE.markdown`, `vendor/c2pa-web-0.15.4/HIGHGAIN-LICENSE`, `vendor/c2pa-web-0.15.4/LICENSE`, `vendor/c2pa-web-0.15.4/c2pa-DTWK5AOF.js`, `vendor/c2pa-web-0.15.4/highgain.js`, `vendor/c2pa-web-0.15.4/index.js`, `vendor/c2pa-web-0.15.4/resources/c2pa_bg.wasm`, `vendor/jszip-3.10.1.min.js`.

## What this is

This repository is the source of [verify.arisfusion.com](https://verify.arisfusion.com), the page that verifies `.nep` evidence packages, process-archive ZIPs and embedded C2PA image credentials produced by Nephele Workshop.

It is published — open, MIT, static files with no build step — for three reasons:

1. **Algorithm transparency.** Anyone can read the verification logic and confirm it matches the [Technical Audit Document](https://nephele.arisfusion.com/docs/security/audit).
2. **Mirror tolerance.** The verifier must remain runnable even if `arisfusion.com` ever disappears. Anyone can host their own.
3. **Offline / chain-of-custody use.** Courts, lawyers, and archives can serve this directory locally and verify without a network connection (see Self-host).

## What it verifies

A `.nep` package is a ZIP container with a manifest, file hashes, an optional Merkle proof, and an RFC 3161 timestamp token. The page checks all of the following client-side, in the browser:

- **File hashes** — recomputes SHA-256 of every protected file and compares to the manifest.
- **Merkle root** — rebuilds the Merkle tree from leaf hashes and confirms the root.
- **TSA timestamp** — verifies the RFC 3161 token's CMS signature and trusted certificate chain. New certifications bind the token to the complete manifest digest; legacy packages bind to the file Merkle root and explicitly leave author declarations unbound.
- **URL evidence packages** — checks the manifest's file hashes and confirms that the TSA token covers the current manifest digest.
- **Process archives** (a zipped work folder from the process recorder) — compares each sitting's `SHA-256(session.json)` with the digest signed in its `archive.tsr`, recomputes the recording hashes sealed in `session.json`, and walks the `prev_sitting_sha256` chain across sittings.
- **C2PA image credentials** — reads and validates embedded manifests with the official CAI `@contentauth/c2pa-web` SDK (vendored, see `vendor/`), against the bundled trust lists in `trust/`.

All cryptography runs in the browser. JSZip and the C2PA SDK are vendored in this repository. **No file content is uploaded anywhere.**

## What it does not verify

- Signatures and certificate chains are checked against roots embedded in the page. Unknown signers cannot receive a fully verified verdict; use OpenSSL `ts -verify` for an independent check.
- A timestamp supplies evidence that the corresponding data existed at a particular time. It does not automatically establish author identity, originality, or ownership.

## Self-host

There is no build step, no environment variables, no configuration.

```bash
# Serve the whole directory (index.html alone no longer covers C2PA).
cp -r index.html c2pa.js vendor trust /var/www/your-domain/

# Or locally, offline:
python -m http.server 8000   # then open http://localhost:8000
```

Serve `.wasm` as `application/wasm`. Opening `index.html` straight from disk still verifies `.nep` and process archives, but browsers block the module and WebAssembly loads that C2PA verification needs. Fonts come from Google Fonts and fall back to system fonts offline. Verification never uploads file content.

To check a token without this page at all, see the OpenSSL walkthrough in the [certification docs](https://nephele.arisfusion.com/docs/security/certification).

## Architecture

```
.nep ZIP file
    -> JSZip extracts manifest.json + file hashes + (proof.tsa | proof.json)
    -> Web Crypto API recomputes SHA-256 over each file
    -> Merkle tree rebuilt and root compared
    -> ASN.1 / DER parser unpacks the TSA token
    -> Render verdict + per-component status
```

`index.html` holds the `.nep` and process-archive logic; `c2pa.js` wraps the vendored C2PA SDK. Inspect with view-source.

## Reporting issues

Bugs in the verifier — false positives, false negatives, ASN.1 edge cases, i18n typos — file an issue here. PRs welcome; this repo is the source of truth for `verify.arisfusion.com`.

Feature requests for the broader Nephele Workshop product (the desktop client itself) — the client tree is closed-source, so file them via the contact address on the [website](https://nephele.arisfusion.com), not here.

## License

MIT, see [LICENSE](LICENSE). Free to fork, mirror, embed, modify.

## Related repositories

- [nephele-core-audit](https://github.com/CreatorAris/nephele-core-audit) — auditable subset of the Nephele Workshop client (rights / packer / validator)
- [nephele-wisp](https://github.com/CreatorAris/nephele-wisp) — browser-side companion (Chrome / Edge extension)
- [nephele-remote](https://github.com/CreatorAris/nephele-remote) — mobile companion (Expo / React Native app)
