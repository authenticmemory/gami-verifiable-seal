# Deploying the seal service

The service runs on the same server as gami-app and joins gami-app's existing Docker network
(`gami-net`); gami-app's compose file is not changed. It reads GAMI's Postgres as a read-only role and
is reached only through gami-app's Caddy (behind Cloudflare).
It holds no state: deploying, restarting or rolling back loses nothing but a 30-second cache.

```
visitor's page ── Cloudflare ── Caddy (gami-app) ──► gami-seal:3000 ──► postgres (gami-app), read-only
                                 seal.<domain>          this repo
```

## Staging (k3s, automatic)

Push the `stage` branch; that is the whole deploy. `.github/workflows/deploy-staging.yml` runs
typecheck + unit tests, builds `ghcr.io/authenticmemory/gami-verifiable-seal:stage-<short-sha>` and
commits the tag to `gami-infra`'s `overlays/staging-seal/`, where ArgoCD's own `gami-seal-staging`
Application deploys it to `https://seal-staging.authenticmemory.org`. It is separate from gami-app's
`gami-staging` Application: a seal deploy never re-runs gami-app's migration or touches gami-webapp,
and it does not wait for any gami-app push.

On staging the seal reads staging's Postgres as `gami_seal_ro`; a Job in the same Application creates
that role and re-applies its read-only grants on every sync. One-time setup (DNS, GitHub secrets,
the `gami-seal-db` Secret, registering the Application) is in `gami-infra`'s `docs/staging.md`,
section "The seal".

Staging embed tag:

```html
<script src="https://seal-staging.authenticmemory.org/badge.js" data-hash="sha256:<64 hex>" async></script>
```

The rest of this file is the production setup (Docker Compose next to gami-app).

## Before the first deploy

1. **DNS.** Create the seal host (e.g. `seal.authenticmemory.org`) in Cloudflare, proxied, pointing at
   the same server as the verifier.

2. **Read-only role.** Once, as a superuser on GAMI's database:

   ```bash
   docker exec -i <gami postgres container> \
     psql -v ON_ERROR_STOP=1 -U <superuser> -d gami -v ro_password='<new password>' < ops/readonly-role.sql
   ```

   The role can read only the columns in `specs/reference/gami-app-contract.md`, and every
   transaction it opens is read-only.

3. **gami-app's network name.** The production compose joins it as an external network:

   ```bash
   docker network ls | grep gami-net
   ```

   Expected `gami_gami-net` (gami-app's compose project name, `gami`, plus `_gami-net`). If it
   differs, set `GAMI_DOCKER_NETWORK` in `.env`. Start gami-app first: the network must exist.

   While the seal is attached, `docker compose down` in gami-app cannot remove `gami-net` and prints
   an "active endpoints" error; everything else stops normally and the next `up -d` works. Deploy
   gami-app with `up -d`, or stop the seal before a `down`.

4. **`.env`** in this repository's directory on the server (never committed):

   ```bash
   DATABASE_URL=postgres://gami_seal_ro:<password>@postgres:5432/gami
   VERIFIER_BASE_URL=https://verify.authenticmemory.org
   # GAMI_DOCKER_NETWORK=gami_gami-net
   ```

   `postgres` is gami-app's database service name on `gami-net`. Docker Compose reads `.env` from
   the directory it runs in, and a variable exported in the shell wins over it; deploy from a shell
   without stray `DATABASE_URL` / `VERIFIER_BASE_URL` exports.

5. **Caddy site block.** Copy `ops/seal.caddy` to gami-app's `data/caddy/conf.d/seal.caddy` with the
   host written in, and reload Caddy:

   ```bash
   sed 's/{\$CADDY_SEAL_HOST:seal.localhost}/seal.authenticmemory.org/' ops/seal.caddy \
     > /opt/gami/data/caddy/conf.d/seal.caddy
   docker exec gami-caddy-1 caddy reload --config /etc/caddy/Caddyfile
   ```

   Write the host into the file: gami-app's compose passes only `CADDY_HOSTNAME`, `CADDY_VERIFY_HOST`
   and `CADDY_ACME_EMAIL` to Caddy, so a `CADDY_SEAL_HOST` in gami-app's `.env` never reaches it and
   the block would serve `seal.localhost`. The copy is untracked in gami-app's checkout, so its
   `git reset --hard` deploys keep it. The block has no access log, like the verifier's.

## Deploy

The checkout lives in `/opt/gami-seal` on the production server (`gami-prod`), next to gami-app's
`/opt/gami`, cloned with a read-only deploy key of this repository.

Normal path: GitHub Actions → **Deploy to production** → Run workflow (`ref`, default `main`).
`.github/workflows/deploy-production.yml` runs the tests on that ref, then SSHes in with the same
`DEPLOY_SSH_KEY` / `DEPLOY_HOST` / `DEPLOY_USER` secrets as gami-app's deploy, resets the checkout to
`origin/<ref>`, rebuilds the container and waits for it to report healthy. Pushing never deploys.

By hand (fallback), on the server:

```bash
cd /opt/gami-seal
git fetch --prune origin && git reset --hard origin/main
docker compose -f docker-compose.prod.yml up -d --build
```

The service refuses to start, with one log line naming the variable, if `DATABASE_URL` or
`VERIFIER_BASE_URL` is missing or invalid (`http:` is refused in production).

## Check it

```bash
docker compose -f docker-compose.prod.yml ps                 # STATUS: healthy
docker compose -f docker-compose.prod.yml logs --tail 20      # "listening", password shown as ***
curl -i https://seal.authenticmemory.org/healthz              # 200 {"status":"ok"}
curl -sI https://seal.authenticmemory.org/badge.js            # 200, text/javascript, max-age=300
```

A real seal, as the pilot website would ask for it (the record's institution must list that site):

```bash
curl -i -H "Origin: https://memorial-archives.international" \
  "https://seal.authenticmemory.org/api/public/badge?hash=sha256:<a real record's hash>"
```

`200 {"hash":"…"}` shows the seal; `204` hides it. The same request with another `Origin` must be
`204`. Then open the pilot page itself and look at the seal under the media.

## Roll back

The service is stateless. Run **Deploy to production** with the previous branch, or on the server
`git reset --hard <previous commit>` in `/opt/gami-seal` and run the `up -d --build` again.

To take the seal off every site at once, stop the container:

```bash
docker compose -f docker-compose.prod.yml stop
```

This is silent only with the current `ops/seal.caddy` in Caddy (step 5): while the upstream is down,
its `handle_errors` block serves `/badge.js` as an empty script and the lookup as a `204`, both
`no-store`, so partner pages render nothing and show no failed load. `/healthz` still answers `502`.
Start the container again and pages show seals on their next load. Check the switch with the
container stopped:

```bash
curl -sI https://seal.authenticmemory.org/badge.js        # 200, Content-Length: 0, no-store
```

Staging has no such block: scaling `gami-seal` to zero there gives Traefik's `503`.

## Allowing a website

Operators add the institution's website in GAMI's admin dialog (website allowlist). The seal service
picks it up within 30 seconds (an added website within 10); there is nothing to do here.

## For institutions whose pages set a Content Security Policy

The seal needs the seal host in two directives:

```
script-src  https://seal.authenticmemory.org
connect-src https://seal.authenticmemory.org
```

Without them the browser blocks the script or its request, and the seal does not appear (by design,
silently).

## The embed tag

```html
<script src="https://seal.authenticmemory.org/badge.js"
        data-hash="sha256:<64 hex>"
        data-lang="en"
        async></script>
```

Place it directly under the image or video; the seal appears right after the tag. `data-hash` is
required and is the only lookup key. `data-lang="de"` shows German. Tags that point at the
old `https://verify.authenticmemory.org/badge.js` keep working only while gami-app still serves its
own copy (roadmap open question 2).
