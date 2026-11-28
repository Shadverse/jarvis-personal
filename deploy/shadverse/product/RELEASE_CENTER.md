# Offline release verification and database recovery

Run these commands as the private JARVIS service user on Linux with the product's supported Node version. Use owner-only absolute directories outside Git. Keep the verification key in an operator-managed location independent of the release bundle.

## Verify a candidate

A release operator signs the exact UTF-8 manifest bytes using an independently held Ed25519 signing key. Run the signing command on the operator's offline machine.

```sh
openssl pkeyutl -sign -rawin -inkey /safe/offline/private.pem -in candidate.json -out candidate.sig
```

The format below uses example versions, length and digest. Record the real archive byte count and SHA-256 digest before signing. Report the actual component and provider adapter versions. Use an empty provider object when the artifact ships without provider adapters.

```json
{
  "format": 1,
  "version": "1.4.0-preview.1",
  "channel": "preview",
  "compatibility": {
    "minVersion": "1.3.0",
    "maxVersionExclusive": "1.4.0",
    "minSchema": 0,
    "maxSchema": 0
  },
  "artifact": {
    "bytes": 3,
    "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  },
  "components": { "jarvis-product": "1.4.0-preview.1" },
  "providers": {}
}
```

Read `PRAGMA user_version` from the installed database and use the actual installed version and selected channel. Verification requires a detached 64-byte signature, exact artifact bytes, a newer candidate version, and a compatible installed version and schema. Versions use `x.y.z` or `x.y.z-label.number`. A preview needs a suffix. A stable version has no suffix.

```sh
node deploy/shadverse/product/release.mjs verify /private/candidate.json /private/candidate.sig /trusted/release-ed25519.pub /private/candidate.tar.gz 1.3.0 0 preview
```

A successful command prints the signed version and artifact digest. Run verification against an operator-controlled file and retain that exact artifact for the next release step. Extraction, migration and activation require a separate reviewed release procedure.

## Snapshot and restore SQLite

Both targets must be new directories under private operator-controlled parents. Keep snapshots private because they contain the product database and account records.

```sh
node deploy/shadverse/product/release.mjs backup /private/jarvis-state /private/backup-2026-11-28
node deploy/shadverse/product/release.mjs restore /private/backup-2026-11-28 /private/restore-check
```

The backup uses SQLite's online snapshot API and checks integrity. Restore verifies a fresh copy and clears local sessions, activation codes and login attempts. Workspace uploads, Studio artifacts, meeting records, retained audio chunks, and tenant binding are SQLite records included in the snapshot. Restored or prepared copies mark active captures interrupted and remove their session bindings. The bytes already accepted remain available to the restored owner. Preserve optional worker or upstream state and operator configuration separately under the existing custody policy. Before pointing a service at a restored directory, verify the release and schema and exercise the restore with synthetic data in the isolated environment. Production rollback and upstream session revocation require their own procedures.


## Prepare a signed additive schema update

For a signed schema-1 candidate, include `"targetSchema": 1` and `"sourceCommit": "<40-character commit hash>"` in the manifest. Additive migration creates the session revocation index and writes the signed version, commit and artifact digest into the prepared database. A candidate must declare compatibility with installed schema 0. An existing trusted-key and monotonic-version policy still applies.

```sh
node deploy/shadverse/product/release.mjs backup /private/jarvis-state /private/pristine
node deploy/shadverse/product/release.mjs prepare /private/pristine /private/prepared /private/candidate.json /private/candidate.sig /trusted/release-ed25519.pub /private/candidate.tar.gz 1.3.0 preview
node deploy/shadverse/product/release.mjs health /private/prepared
node deploy/shadverse/product/release.mjs rollback /private/pristine /private/rollback-check 0
node deploy/shadverse/product/release.mjs health /private/rollback-check
```

Prepare verifies exact archive bytes and uses the installed schema read from the snapshot. Its migration uses fixed bundled SQL, runs on a fresh copy inside a transaction and verifies database integrity and referential constraints. Rollback copies the unchanged pre-update snapshot into another fresh directory and checks the expected schema. Both clear sessions and enrollment codes only in the new copy. Health is a read-only database readiness check. Archive extraction, serving the prepared state, cutover and rollback of a running service remain separately approved operations.

Recovered copies also cancel pending and running Studio jobs and revoke executable skill reviews. Completed artifacts and captured audio are preserved under their existing owner and retention state. A new Studio job or fresh skill review is required after restore.
