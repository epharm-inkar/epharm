# Deployment and Operations

## Current Server

Current shared environment:

| Item       | Value                     |
| ---------- | ------------------------- |
| Host       | `inkpim.inkar.kz`         |
| Public URL | `https://epharm.inkar.kz` |
| Deploy dir | `/home/adm-quasar/epharm` |
| Stack      | Docker Compose + Caddy    |

The intended public setup is one host with path routing: `epharm.inkar.kz`. Do not configure separate
`api`, `admin`, or `s3` domains unless DNS, `.env.prod`, and `Caddyfile` are changed together.

The 2026-07-21 expired-certificate/404 finding is historical. On 2026-09-23 the public HTTPS
`/api/health` and TLS verification passed. Recheck the certificate, SNI and public health for each
release; the trusted `:8060` ingress is not an acceptable POSM client endpoint.

## Production Stack

`docker-compose.prod.yml` runs:

- `postgres` (`postgres:16-alpine`);
- `redis` (`redis:7-alpine`);
- `minio`;
- `minio-init`;
- `backend`;
- `frontend`;
- `caddy`.

Backend and frontend are not exposed directly. Caddy publishes ports 80/443/443-udp and the trusted
HTTP upstream `8060` for the INKAR external TLS ingress.

MinIO console is bound to `127.0.0.1:${MINIO_CONSOLE_PORT:-9001}` and should be reached through an SSH
tunnel or VPN.

## Caddy

Native admin pages `/merch/inventory`, `/merch/placements`, `/merch/tasks` and
`/merch/staff-access` must reach the frontend on direct GET/HEAD, with or without a
trailing slash or query. Their exact allowlist precedes the legacy `/merch/*` deny
fence; do not replace that fence with a broad CRM or frontend proxy. Browser navigation
inside React does not exercise this path. Run both the adapted Caddy route test and
`ops/merch-portal-patches/test-caddy-redirect.sh` before changing the ingress.

`Caddyfile` uses one site block for `{$ADMIN_DOMAIN}`. Before native cutover it handles:

- `/s3/*` -> MinIO with prefix stripped;
- `/api/*` -> backend;
- exact `GET /merch/staff` -> temporary 302 redirect to the fixed CRM `/staff` page,
  preserving only the incoming legacy query; allowlisted old asset/task/media routes -> CRM;
- everything else -> frontend.

For QR migration, the backend's `MERCH_TASKS_STAFF_URL` pins the exact primary CRM staff page.
The old `/merch/staff` path is an exact-match, GET-only redirect to that fixed HTTPS host;
it keeps a legacy query token solely to let an already-issued link reach the CRM. It sets
`Referrer-Policy: no-referrer` and `Cache-Control: no-store`. New QR links put their bearer in a
fragment instead. First deploy and verify this redirect, then deploy the dual-URL backend, and
only then change the CRM-generated public task URL. Verify actual shown ACKs are accepted: a
healthy page alone does not prove the dispatch bridge works.
The primary assignment source and QR issuer is the internal CRM on 10.10.1.80, exposed to staff
as `https://crm.inkar.kz/staff`; the historical fallback is not an active assignment source.
Corporate DNS can resolve that hostname directly to 10.10.1.80, bypassing the public HTTPS
gateway. Therefore a trusted TLS listener on the CRM host itself is a release prerequisite:
verify `crm.inkar.kz:443` from the ePharm host and a pharmacy network with normal certificate
verification before enabling a direct QR redirect or changing the QR origin. The isolated Caddy
vhost and rollback procedure are described in
[`storefront/deploy/inkar-server/README.md`](../storefront/deploy/inkar-server/README.md).
The CRM must filter overdue assignments before returning active tasks. After the CRM URL switch,
scan a newly issued QR in a browser; old cached legacy QR links are not a compatibility guarantee.

Native cutover is an explicit, default-off operation. Compose forwards
`MERCH_NATIVE_DELIVERY_ENABLED`, `MERCH_NATIVE_EXECUTOR_ENABLED`,
`MERCH_PRODUCER_AUTH_ENABLED`, `MERCH_STAFF_ACCESS_ENABLED`, `MERCH_AUTOMATION_ENABLED`,
`MERCH_PLACEMENT_EXPIRY_ENABLED` and `MERCH_LEGACY_PORTAL_CUTOVER_ENABLED` to the
backend; the last flag also reaches Caddy. Do not enable schedulers before stopping the
source CRM's in-process weekly/expiry loops and the old reward drainer. The flags are
independent gates, not permission to enable payments, rewards or RPS login.
Shared monthly codes were retired by the approved migration decision. Keep
`MERCH_STAFF_ACCESS_ENABLED=false`: monthly reports use personal `/learn`,
individual tasks use QR, and historical code/visit data remains preserved.

The first native import requires pristine native tables. Before the first new backend starts,
install the reviewed ingress configuration and enable `UNIFIED_MIGRATION_WRITE_FREEZE_ENABLED`
on Caddy. It temporarily returns no-store HTTP 503 with `Retry-After: 30` for non-POSM API
mutations and POSM staff-auth mutations on public TLS, the 8060 ingress and the internal hostname.
Reads and core POSM sales, heartbeat and recommendation traffic continue. Verify that backend
and frontend have no externally published bypass ports. During this initial phase keep D9
capture and all seven native flags **false**: even a task GET can issue native state when enabled.
Freeze the source CRM writers separately, capture/verify their final delta, and run the pinned
selective import without deleting unexpected target rows. The import retains concurrent sales in
the original tables; a nonempty or changed native target is a refusal, never a truncate request.

After import, identity/grant and file checks pass, enable only the reviewed native capabilities
and remove the write freeze. Treat Caddy recreation as a separately audited ingress transition:
the old application transaction's saved Caddy container identity is no longer its current baseline.
Take a fresh backup and perform the normal healthy same-pair application transaction to record
the actual new baseline. Never rewrite an old transaction or use an unhealthy-baseline bypass.
`ops/merch-portal-patches/test-caddy-redirect.sh` checks the real proxy, both HTTP ingress paths,
all four mutating verbs, the default-off behavior and unchanged core POSM traffic.

With legacy portal cutover enabled, exact GET `/merch/staff` and `/staff` task entries
serve the native SPA without forwarding a query bearer or the integration key upstream.
The browser consumes only the supported old `?task=CAP` / `?task=1#task=CAP` shapes,
scrubs them before telemetry and continues at `/tasks/staff`. A historical capability
also needs the verified immutable V088 alias and import provenance; merely enabling the
flag does not authorize arbitrary old links. Native POSM issuer/ACK ownership remains
unchanged. Existing free links retain late submission until their original expiry;
paid deadlines and current branch/parent/revocation checks remain enforced.

Cached old task API/media requests return explicit no-store HTTP 409 asking to reopen
the QR. They must not silently write to the retired CRM database after its writer freeze.
The external `crm.inkar.kz` edge route needs a separately verified switch, including
corporate direct DNS/TLS; editing this Caddyfile alone does not migrate that hostname.
After native cutover, plain/access `/staff` entries serve the native retirement
page with a personal `/learn` link, independently of the disabled shared-code
flag. They must not redirect back to CRM through its compatibility edge. Query
task entries still reach the native task SPA. Expired legacy claim notices and
the separate personal `/learn/merch/claim` flow retain their existing behavior.

The merchandising server credential must use HTTPS when the upstream is outside the private
INKAR network. The public QR portal is a separate browser route with a deny-by-default allowlist;
it must never proxy CRM admin/auth endpoints or carry `X-Pharmapay-Key` from a browser.

Public TLS uses the INKAR-issued wildcard certificate, not ACME: public DNS terminates on the
corporate ingress and Let's Encrypt challenges cannot reach this host reliably. The server keeps
`fullchain.pem` and `private.key` in `${TLS_CERT_DIR:-./tls}`; Compose mounts that directory read-only
at `/etc/caddy/tls`. The private key must be owned by root with mode `0600`, the directory with mode
`0700`, and neither file may be committed. Certificate renewal is an explicit IT/operations task.

Caddy's log goes to `docker logs epharm-caddy`. The global `log` filter in `Caddyfile` replaces the values of
headers with keys, tokens, sessions and signatures by `REDACTED`; add every new header of that kind to it.
The Caddyfile is bind-mounted as one file: overwrite it in place (`cat new > Caddyfile`, not `mv` or `install`,
which leave the container on the old file), run `caddy validate`, then `caddy reload` in the container.

Using separate Caddy site blocks while `API_DOMAIN`, `ADMIN_DOMAIN`, and `S3_DOMAIN` point to the same
host makes Caddy fail with `ambiguous site definition`.

If future ops split domains into distinct hosts, restore separate site blocks and update `.env.prod`
and docs together.

## Environment

Template: `.env.prod.example`.

Required non-default secrets:

- `POSTGRES_PASSWORD`;
- `MINIO_ROOT_PASSWORD`;
- `JWT_SECRET`;
- `POSM_UPDATE_PUBLIC_KEY_SPKI` (public, but pinned and release-controlled);
- `POSM_DEVICE_KEY` only during an explicitly enabled legacy enrollment window;
- `ADMIN_BOOTSTRAP_EMAIL`;
- `ADMIN_BOOTSTRAP_PASSWORD`;
- `ACME_EMAIL`;
- public domain variables.

Important current values/policies:

- Production OTP requires `OTP_DEV_MODE=false`, `OTP_PROVIDER=daribar`,
  `DARIBAR_OTP_BASE_URL=https://prod-backoffice.daribar.com` and a finite request timeout.
- `UNIFIED_ADMIN_PRIMARY_OWNER_ID` designates the exact existing verified HQ account UUID.
  The empty default designates nobody; setting it does not create an account, profile,
  sensitive grant or credential-export permission. Review the profile and explicit grants
  separately before enabling the unified administration workflow.
- `OTP_DEV_MODE=true` exposes the shared fixed code and is permitted only for local/test environments.
- `S3_PUBLIC_URL` must match the external Caddy route. It is `https://epharm.inkar.kz/s3`.
- Production uses `STOREFRONT_CATALOG_ENABLED=true`,
  `STOREFRONT_CATALOG_BASE_URL=https://www.aptekasosklada.kz` and `MEDUSA_ENABLED=false`.
  All candidate deployment entrypoints reject a disabled website source, a non-canonical origin or a
  re-enabled retired Medusa client. Use the `www` HTTPS origin above: the apex host redirects, while
  catalogue redirects are deliberately rejected. Deployment never probes the retired server. The runtime client also
  blocks legacy remote requests while the website source is enabled, protecting older environment
  files. Historical local snapshots/IDs remain intact as read-only outage data.
- Post-deploy smoke always requires a non-empty `/api/mobile/catalog/products` response and an
  exact sample-ID search. An explicit `catalogSource=website` health response skips only the wait
  for a historical PostgreSQL snapshot, not the catalogue/search checks. Older releases retain
  their snapshot-readiness wait (`CATALOG_SNAPSHOT_WAIT_SECONDS`, default 1800), including during
  an explicit rollback. A disabled/broken catalogue triggers the normal automatic application rollback.
- Live storefront/PIM/SSH credentials are documented in their existing credential files and must not be
  copied elsewhere.

## Immutable deploy and rollback

The deployable source snapshot may still be copied to a non-git server directory, but application
images must be built once under an immutable git tag and then started without rebuilding. The full
contract is in `20-reliability-and-release.md`.

```bash
git archive --format=tar.gz -o /tmp/epharm-deploy.tar.gz HEAD \
  admin-panel/backend admin-panel/frontend docker-compose.prod.yml Caddyfile tools .env.prod.example

scp /tmp/epharm-deploy.tar.gz adm-quasar@inkpim.inkar.kz:/tmp/
```

After copying the tagged snapshot and creating the same tag in the server checkout/build workspace:

```bash
cd /home/adm-quasar/epharm
tar xzf /tmp/epharm-deploy.tar.gz
./tools/release/prepare.sh v1.0.0
./tools/release/deploy.sh v1.0.0
```

Do not perform frontend-only mutable production builds. Coherent two-image releases share one release id;
the separately audited component-only archive transactions persist each component's exact identity.
Use
`./tools/release/rollback.sh <previous-tag>` for application rollback.

### Fast release of the server and admin

Since 2026-11-25 the backend and the admin (with `/learn`) go live from `main` with one command, in about a
minute once the host has built `main`. Run main's own copy from a clone of this repository, on a computer with
the VPN to the host:

```bash
git fetch -q origin && git show origin/main:tools/release/fast-release.sh | bash -s -- --check '/learn|<text>'
```

- **Right after a merge into `main`**, the session that merged starts the host's build:
  `git fetch -q origin && git show origin/main:tools/release/fast-release.sh | bash -s -- --prebuild`. It
  returns at once. The host unpacks the exact commit into a new directory, builds both images at the same time
  and, when the candidate keeps the live Compose file, makes the rollback package of the running release. The job
  runs detached from the connection, one build at a time. The backend image keeps Gradle in a BuildKit cache, so
  a change of the build files downloads only what is new. A release that finds no build makes it first (3-6
  minutes).
- **The release** stops when production runs a commit `main` does not hold. It switches nothing when `main`
  changed none of `admin-panel/backend`, `admin-panel/frontend`, `docker-compose.prod.yml` or `tools/`. It waits
  for the `P0 / merge gate` of the exact commit: the reuse job makes it green within a minute of the merge, about
  three when the merge touched the till. Then it stages the candidate's Compose file and tools root-owned (the
  nightly backup refuses rollback packages with other owners) and runs `deploy-archive-two-image.sh` once, with
  the prebuild's rollback package when that package is under an hour old and the configuration is unchanged. A
  release with new migrations always takes a fresh package, with its database dump, right before the switch. The
  transaction makes every check of its dry run before it switches, so no separate dry run is made. Last come the
  public `/api/health`, `/release.json` and each `--check` path.
- Output: one `RELEASE_STEP <step> <seconds>` line per step (precheck, build, gate, switch, checks), then
  `RELEASE_LIVE …` or `RELEASE_STOP: <reason>`. `--dry-run` stops before the switch; `--checks-only` checks what
  is live. The laptop's log is `night-env/release-logs/epharm-release-*.log` next to the clone; the host's logs
  are under `/home/adm-quasar/epharm-ops/fast/`.
- The nightly encrypted backup and the weekly restore drill stay with their timers. The release prints
  `RELEASE_NOTE` when the last run failed or is old; it does not wait for them.
- Not covered: POSM packages (their pilot is in `05-posm-client.md`), the Caddyfile, `.env.prod`, monitoring.
  Rolling back a finished release is unchanged: `rollback-archive-two-image.sh` with its saved transaction.

### Two-image release on an archive-based host

The generic `deploy.sh` requires a Git checkout and assumes that the old backend and frontend have
one common `RELEASE_ID`. Do **not** run it on an archive-based host with independently pinned images
or an out-of-date `.release.env`: it could select a different backend at the next Compose operation.
The archive transaction instead takes the two currently running tags explicitly, verifies their
content-addressed IDs, and writes persistent per-component pins. It never recreates Caddy or writes
`.env.prod`, `Caddyfile`, database volumes, or POSM release files.

After the exact merged commit has passed CI, build both candidate images once from the reviewed
source archive extracted into a **new empty directory**. Never overlay the archive onto the
server's loose source tree: a stale file can be compiled while the image still carries the new
commit label. Compare the archive checksum with the transferred artifact and verify a critical
backend behavior against the built image before switching containers; labels alone do not prove
source provenance. Verify that each OCI `org.opencontainers.image.version` label is its image tag and
each `org.opencontainers.image.revision` label is the same full merged commit SHA. Stage the reviewed
Compose file and scripts before making the backup; compare its SHA-256 with the merged source. First
complete the encrypted off-site backup and isolated restore drill required by
`20-reliability-and-release.md`. Then create the additional local rollback bundle of the **running**
backend/frontend images and current config with `prepare-backend-only-backup.sh`; despite its name,
that helper already saves both application images and a PostgreSQL dump. Keep the returned absolute
bundle path. Its checksum manifest must be less than 24 hours old and is reverified by the deploy
script; it does not replace the off-site backup.
The archive validator also verifies every compressed layer digest, uncompressed rootfs diff ID and
runtime image setting against each running rollback tag. Docker/containerd can identify a live OCI
_manifest_ by one SHA-256 while `docker save`/`load` identifies its config by another. These IDs
are not interchangeable; after emergency reload the transaction accepts a new image ID only when
the archived rootfs and runtime configuration still match the original running image, then verifies
that both recreated containers use the content-equivalent loaded images.

Run `tools/release/deploy-archive-two-image.sh` with, in order: candidate backend tag, candidate
frontend tag, full merged commit SHA, exact candidate backend image ID, exact candidate frontend
image ID, current backend tag, current frontend tag, verified bundle path, and reviewed Compose
SHA-256. Run release helpers from the verified actual application directory: their release root
comes from their physical script path. The separate versioned backup-operations directory and
its `EPHARM_DEPLOY_DIR` setting do not redirect release helpers to the application.
An optional final `--dry-run` checks the images, backup, rendered Compose and current smoke
without switching containers. The live transaction performs the same gates, pins both components in
`.release.env`, recreates only backend/frontend without rebuilding, and verifies public backend/UI
release identities plus catalogue/search. A failed switch attempts to restore the exact previous
backend/frontend image IDs only if the financial/access/session schema guards still accept that pair,
normalizes the stale generic release metadata to those known-good pins, and smokes the restored
stack. The first unified release cannot roll back to v0.1.47 after V066: use the rehearsed exact-main
forward recovery in [20-reliability-and-release.md](20-reliability-and-release.md#monetary-release-boundary).
Likewise, after V093 it cannot use the session-version-ignorant v0.2.1 predecessor;
the reviewed host verifier must be installed before migration, and recovery must retain
the new administrative-session enforcement.
The compound-trigger candidate adds V094's `rules_trigger_conditions_shape` constraint.
Install its reviewed shared verifier before migration as well: v0.2.2 and older binaries ignore
the new JSON conditions and could broaden a recommendation after rollback. Once V094 exists,
use only a verified condition-aware forward/recovery image. Application rollback does not remove
this fence, and deleting conditions or business data is not a recovery method. The POSM 1.0.74
candidate must be built/signed with the existing trust anchor and rolled out separately before
claiming last-video deletion on installed cash desks. No production activation is part of the patch.
A `CRITICAL` rollback message is an incident requiring immediate
operator action; do not continue with another release. The saved transaction record is under
`releases/archive-two-image/active-transaction`.

Before approving a release with new Flyway migrations, test the previous backend against a restored
copy of the forward-migrated database. Application rollback does not undo schema or data changes.
`tools/release/tests/archive-two-image-contract.sh` covers metadata drift, wrong artifact IDs,
dry-run, successful two-image switch, failed smoke/automatic rollback, and tampered backup without
touching production.

For an explicit rollback after a **successful** archive deployment, use its saved transaction:

```bash
sudo ./tools/release/rollback-archive-two-image.sh \
  <saved-archive-transaction-directory> /home/adm-quasar/epharm-backend-only-backups
```

This is separate from new promotion: it does not require old source to be current `main` or a
reachable GitHub API. It first backs up the current application, requires both running images to
match the saved candidate, and accepts only that transaction's exact predecessor tags/IDs/pins.
Missing predecessor images are rejected before a switch: reload the exact tags from the verified
image archives, then retry. Only backend/frontend change; Caddy, protected env and database remain.
A failed recovery restores the candidate. `archive-rollback-contract.sh` tests this offline path,
including mismatched state and failed recovery. Do not use generic `rollback.sh` on a non-Git host.

### Backend-only bridge release on an archive-based host

The normal `deploy.sh` is for coherent two-image releases from a Git checkout. It must **not** be
used for a backend-only CRM/POSM bridge change on a host whose frontend has a different live tag or
whose deployment directory lacks `.git`. `docker-compose.prod.yml` accepts persistent
`BACKEND_RELEASE_ID`/`BACKEND_RELEASE_COMMIT` and `FRONTEND_RELEASE_ID`/
`FRONTEND_RELEASE_COMMIT` overrides; absent overrides, the existing `RELEASE_ID` contract remains
unchanged. Do not merely run `docker compose up backend` with a temporary shell override: a later
Compose operation would silently select the old image.

After PR merge and exact-HEAD CI, stage the merged source archive without touching `.env.prod`,
the running frontend image, database volumes, or POSM release. Build a uniquely tagged backend
image once from that archive with `RELEASE_ID=<backend-tag>` and
`RELEASE_COMMIT=<merged-commit>` build arguments. Record its Docker image ID; compare its OCI
version/revision labels to the merged commit. Install the **same audited** Compose file and release
scripts into the production deployment directory. Update the protected `.env.prod` only after
verifying the private CRM endpoint and public staff page: enable the task bridge to
`10.10.1.80:8080` (or its verified HTTPS origin), set the exact
`MERCH_TASKS_STAFF_URL=https://crm.inkar.kz/staff`, set a bounded concurrency limit, and point
`MERCH_PORTAL_UPSTREAM` away from the obsolete `.90` origin. Before switching the backend, validate
the audited Caddyfile, recreate only Caddy, and verify that `/merch/staff?task=<harmless-probe>`
returns 302 to `https://crm.inkar.kz/staff?task=<harmless-probe>` with `no-referrer`/`no-store`,
while CRM `/staff` HTML and its root `/assets` load over HTTPS. The redirect is essential because
CRM's HTML uses root-absolute assets that do not work under an ePharm `/merch` reverse proxy.
Also verify public `/api/health`, admin UI, and recommendation traffic; restore the previous Caddy
config/container if these checks fail. New QR codes go directly to the CRM fragment URL and must
not depend on the legacy route. Do not assert old QR links remain valid: rescan a refreshed QR.

Before changing the backend, require a recent successful encrypted off-site backup and isolated
restore-test per this document. A local checksum bundle **does not replace** that policy. Create
the additional local rollback bundle _after_ final env/Compose/Caddy edits, so its config hashes
match the files being deployed. The example path is a dedicated root-owned, mode-0700 directory;
the helper refuses a differently owned existing root rather than changing its permissions:

```bash
sudo ./tools/release/prepare-backend-only-backup.sh \
  <running-backend-tag> <running-frontend-tag> /home/adm-quasar/epharm-backend-only-backups
```

The helper creates a mode-0700 directory with a custom-format PostgreSQL dump, protected env and
Compose/Caddy snapshots, exact running backend/frontend Docker image archives and a verified SHA-256
manifest. It validates the dump archive and both gzip files. Keep the returned absolute directory;
the deploy script refuses a stale, altered or wrong-version bundle. Never add these files to Git.

Use the exact reviewed Compose SHA-256 and candidate image ID, not a mutable tag alone:

```bash
sudo ./tools/release/deploy-backend-only.sh \
  <backend-tag> <merged-commit-sha> <backend-image-sha256-id> \
  <running-frontend-tag> <verified-backup-directory> <reviewed-compose-sha256>
```

This transaction checks the merged Compose checksum, candidate image ID/OCI labels, previous image,
unchanged frontend image **and container**, exact CRM bridge configuration, recent backup and rendered
Compose model. It changes only the backend container, persists distinct component identities in
`.release.env`, and smoke-tests `/api/health`, the unchanged frontend `/release.json`, catalogue and
search. Failure during the switch restores the previous backend image and pinned frontend identity;
an unverified rollback emits `CRITICAL` and needs immediate operator action. No task/QR record is
created by the release scripts. Accept merchandising only after a real task's QR opens and `.80`
records a successful shown ACK; also confirm an invalid token is denied and recommendation/fulfilment
latency/error rates remain unchanged.

For a delayed regression after successful deployment, use the saved transaction directory from
`releases/backend-only/active-transaction` with the dedicated helper (not generic `rollback.sh`):

```bash
sudo ./tools/release/rollback-backend-only.sh \
  <saved-transaction-directory> /home/adm-quasar/epharm-backend-only-backups
```

It first makes a fresh backup of the _current_ backend, checks the transaction's previous image and
frontend pin, then atomically restores the previous release env, changes backend only and smoke-tests
both versions. It restores the candidate if that rollback fails. If the previous image tag was
pruned, reload it from the verified version-specific archive before retrying. Flyway migrations are
forward-only; confirm the previous backend remains schema-compatible before any rollback. The
existing full-release scripts remain the path for ordinary two-image releases.

### Frontend-only learner release on an archive-based host

When only the learner/admin UI changes, build its immutable image from reviewed main after exact
push CI and a locally verified signed release tag. Do not rebuild, relabel or restart a healthy
backend merely to match the frontend tag. Preserve the protected Compose/env/Caddy, production
data and POSM. Run the isolated browser artifact suite against the actual final nginx image,
including real AppRouter learner navigation, direct reload, authorization errors and session changes,
as well as all four campaign trigger types.

`deploy-frontend-only.sh` accepts the candidate frontend tag/commit/image ID, pinned backend
tag/commit/image ID, currently running frontend tag, fresh verified rollback bundle and reviewed
Compose checksum, with an optional final `--dry-run`. It takes the same application deployment
lock as the other archive transactions, checks main CI, artifact bytes and exact component
coordinates, and changes only the frontend. Smoke failure restores only the prior frontend pins
and image; backend and Caddy image/container identities must remain unchanged. A failed recovery
emits `CRITICAL` rather than declaring success. Successful transactions are recorded beneath
`releases/frontend-only/`.

The backup policy must scan frontend-only active transaction references before this path is used;
otherwise an older active rollback bundle could be pruned. Update the reviewed versioned operations
tools without changing backup secrets, storage destinations or retention counts. A fresh local
rollback bundle supplements, never replaces, encrypted offsite backup and an isolated restore.
Use a reviewed roll-forward for a delayed frontend defect; do not apply a two-image or backend
rollback to a frontend-only transaction. `frontend-only-contract.sh` fault-injects wrong artifacts,
config/pin drift, failed smoke and failed recovery without touching a real Docker daemon.

## POSM Fleet Auto-update

Existing POSM v1.0.46+ installations poll `GET /api/posm/app/version` at least every five minutes.
Legacy v1.0.44 installations use the former 30-minute interval, so a fleet rollout must be observed
for at least one full legacy interval before coverage is reported.
Current POSM rejects the old remote HTTP `:8060` route, so a working public HTTPS ingress is a hard
rollout prerequisite. Publish production
archives in the public artifact-only repository `sabirovv17/epharm-posm-releases`; do not make the
private source repository public merely to distribute binaries.

Release gate:

1. Build and test the Windows update/bridge archive.
2. Confirm that it contains no `posm.json`, credentials, keys, pharmacy IDs, or source files.
3. Upload it to a versioned GitHub release and commit the same artifact to the artifact-only
   repository. Pin the distribution URL to that exact commit through jsDelivr; do not use a mutable
   branch URL for production.
4. Download the final CDN URL anonymously with a Range request; verify ZIP integrity, size, and
   SHA-256. Repeat the check against the GitHub release recovery asset.
5. Run `tools/sign-posm-release.sh` with the offline P-256 key. Confirm its public SPKI matches the
   backend environment and the independently provisioned POSM config.
6. Back up `app_releases`, then register the HTTPS URL, exact SHA-256 and manifest signature as the
   current `win-x64` release. Tampered URL/hash/signature must fail acceptance.
7. Monitor backend `POSM update check` logs and Redis presence telemetry until active version-reporting
   devices move to the target version. Offline devices update at their next launch/network session.

The updater deliberately preserves `C:\Epharm\posm.json`, so the pharmacy ID and device configuration
do not come from the shared release and are not overwritten by fleet updates.

### Recommendation-sale reward activation

The native evidence release and automatic money activation are separate operations. Production
Compose forwards all four backend settings explicitly:

```dotenv
POSM_SALE_BONUS_ENABLED=false
POSM_SALE_BONUS_AUTO_CREDIT_ENABLED=false
POSM_SALE_BONUS_DEVICE_ALLOWLIST=
POSM_SALE_BONUS_ELIGIBLE_AFTER=
```

After the Windows financial scenario, recipient mapping, budget limits and rollback rehearsal
pass, set both flags to `true` and set `POSM_SALE_BONUS_ELIGIBLE_AFTER` to the explicitly approved
UTC cutover instant (ISO-8601 ending in `Z`). An automatic-credit opt-in without the evidence gate
or cutoff prevents backend startup. Retain the original cutoff across ordinary restarts; do not
use a past instant to backfill historical sales. Setting only `POSM_SALE_BONUS_ENABLED=true`
does not enable automatic wallet credit. Evidence recorded while automatic credit is disabled
does not become automatically eligible merely because that flag is later enabled.

An empty `POSM_SALE_BONUS_DEVICE_ALLOWLIST` admits no devices. Begin with the exact authenticated
individual device ID of the pilot cash desk; multiple exact IDs are comma-separated. Only after
pilot acceptance may the explicit `*` value admit the fleet. The server negotiates the native
evidence capability on heartbeat; missing or unknown capability disables it. The same admission
gate protects shown and paid evidence, so a client-side setting cannot bypass the pilot scope.
The update preserves local `posm.json` and individual device credentials. Verify actual shown/cart/
paid evidence from the selected cash desk and one source-bound wallet entry, then verify that
the same balance appears in the employee's separate `/learn` account. Refunds enter HQ review
without an automatic debit. Legacy clients continue their existing journal/reservation path;
their traffic is not proof that the new financial protocol has passed on that cash desk.
Do not report fleet coverage from a published ZIP or version alone.

## Health Checks

```bash
curl https://epharm.inkar.kz/api/health
curl -I https://epharm.inkar.kz/
curl -I https://epharm.inkar.kz/s3/epharm-receipts/epharm-demo.apk
```

Server-side:

```bash
cd /home/adm-quasar/epharm
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f backend
docker logs epharm-caddy --tail 100
```

## Backups

`tools/backup-all.sh` creates atomic, checksummed PostgreSQL and MinIO artifacts and then copies them
to an encrypted restic repository with independent retention. systemd runs it daily. A weekly
`tools/restore-test.sh` restores into isolated disposable containers and exports success metrics.
Installation, failure semantics and restore acceptance are documented in
`20-reliability-and-release.md`. A backup is not accepted until both local and off-site copies plus a
recent restore-test are visible in monitoring.

## Known Operational Risks

- The historical HTTPS gateway outage is resolved in the 2026-09-23 audit, but public TLS and
  `/api/health` remain release gates. Remote `:8060` HTTP is rejected by current POSM.
- The temporary HTTP metadata fallback is not a final trust boundary: an attacker able to alter both
  release metadata and its SHA-256 could redirect an old client to another HTTPS archive. Repair the
  external HTTPS ingress, remove the HTTP fallback, and add a pinned signing key for update manifests
  before treating the update channel as fully hardened.
- Receipt photos are in a public-readable MinIO bucket. The release checklist tracks private bucket +
  presigned URL work.
- Storefront/PIM/SSH credentials present in existing docs need rotation.
- Daribar is an external production dependency for OTP. Monitor request failures and keep the legacy
  p1sms configuration disabled unless an explicit provider rollback is planned.
- Single backend instance is assumed for payout scheduling unless a distributed lock is added.
- Medusa still uses HTTP on raw IP; backend/browser image proxy mitigates mixed content for images, not
  the broader TLS/allowlist concern.
