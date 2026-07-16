# Norm Editor

The Norm Editor is a web application that allows users to create interpretations of sources of norms in FLINT in a user-friendly and interactive way. It is built with [Vue.js](https://vuejs.org/) and [Quasar](https://quasar.dev/) (SSR mode), backed by several specialised API services.

---

## Architecture

### Local (Docker Compose)

```
Browser
   │
   ▼
nginx  (:80)
   ├── /api/process_graph    → unwrap-api:5001
   ├── /api/predict          → nlp-api:8081
   ├── /api/process_and_save → wrap-up-api:5002
   ├── /api/*                → backend:3000
   └── /*                    → web:8080 (Quasar SSR)
```

### Azure (production)

```
Internet
   │
   ▼
Application Gateway  (public IP, ports 80 + 443)
   │  port 80  → permanent redirect to HTTPS
   │  port 443 → TLS termination, routes to ACA internal load balancer IP
   │  sets Host header = web Container App FQDN
   ▼
VNet (10.0.0.0/16)
   ├── appgw-subnet  10.0.0.0/24   ← Application Gateway
   └── aca-subnet    10.0.2.0/23   ← Container Apps Environment (internal)
          │
          ▼
       web Container App
          ├── nginx  (:80)   ← entry point, resolves upstreams via ACA DNS at request time
          │     ├── /api/process_graph    → unwrap-api.{domain}
          │     ├── /api/predict          → nlp-api.{domain}
          │     ├── /api/process_and_save → wrap-up-api.{domain}
          │     ├── /api/*                → backend.{domain}
          │     └── /*                    → localhost:8080
          └── web   (:8080)  ← Quasar SSR (internal only)

       backend, nlp-api, unwrap-api, wrap-up-api  ← internal only, not internet-accessible
```

| Service | Description | Local port |
|---|---|---|
| `nginx` | Reverse proxy / entry point | 80 |
| `web` | Quasar SSR frontend | 8080 (internal) |
| `backend` | Main API | 3000 |
| `nlp-api` | NLP processing | 8081 |
| `unwrap-api` | Graph unwrapping | 5001 |
| `wrap-up-api` | Graph wrapping | 5002 |

All API routing is handled by nginx. The Quasar SSR server is never exposed directly.

---

## Development

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/)
- Or [Node.js](https://nodejs.org/) (v20+) for running the GUI standalone

### Environment variables

Create a `.env` file in the project root:

```env
TRIPLY_KEY_R=your-triply-api-key
```

### Run the full stack

```bash
docker compose up --build
```

The application is available at `http://localhost`.

Individual service ports are also exposed for debugging:
- Backend: `http://localhost:3000`
- NLP API: `http://localhost:8081`
- Unwrap API: `http://localhost:5001`
- Wrap-up API: `http://localhost:5002`

### Run the GUI only (hot reload)

For frontend-only development against a running backend:

```bash
cd gui
npm install
npm run dev
```

Vite serves the app at `http://localhost:5137` by default.

```bash
# Custom port
npm run dev -- --port=3333

# Open in browser automatically
npm run dev -- --open
```

### Build the GUI

```bash
cd gui
npm run build
```

---

## Deployment

The application is deployed to **Azure Container Apps** behind an **Azure Application Gateway** using Bicep infrastructure-as-code. HTTPS is terminated at the Application Gateway using a certificate you provide.

### Azure resources

Running `./deploy.sh` creates or updates the following:

| Resource | Purpose |
|---|---|
| Resource Group | Container for all resources |
| Virtual Network | Isolates the ACA environment; required by Application Gateway |
| NSG (App Gateway subnet) | Allows App Gateway management traffic and inbound HTTP/HTTPS |
| Application Gateway (Standard_v2) | Public entry point; redirects HTTP→HTTPS, terminates TLS, routes to ACA |
| Public IP | Static IP attached to the Application Gateway |
| Container Apps Environment | Internal-only; services not reachable from the internet directly |
| Container App: `web` | nginx sidecar + Quasar SSR; the only app with external ACA ingress |
| Container Apps: `backend`, `nlp-api`, `unwrap-api`, `wrap-up-api` | Internal only |
| Azure Container Registry | Stores all Docker images |
| Key Vault | Stores registry credentials |
| Log Analytics Workspace | Centralised logs for all Container Apps |
| Managed Identity | Used by Container Apps to pull images from ACR |
| Azure DNS Zone | Public DNS zone for your domain; A record points to the App Gateway IP |

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) — for building images and running the cert helper
- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli) (`az`) — logged in with `az login`
- An Azure subscription with `Contributor` + `User Access Administrator` roles
- `jq` installed (`brew install jq` / `apt install jq`)
- The following environment variables set in your shell:

| Variable | Description |
|---|---|
| `TRIPLY_KEY_R` | Triply API key |
| `REGISTRY_PASSWORD` | Container registry admin password |
| `REGISTRY_NAME` | Container registry name (without `.azurecr.io`) |
| `SSL_CERTIFICATE_DATA` | Base64-encoded PFX certificate (see [SSL certificate](#ssl-certificate)) |
| `SSL_CERTIFICATE_PASSWORD` | Password for the PFX certificate |

### Configuration

Non-secret deployment parameters live in `infra/main.parameters.json`:

| Parameter | Description |
|---|---|
| `location` | Azure region (default: `westeurope`) |
| `name` | Application name — used as a prefix for all resources |
| `resourceGroupName` | Resource group suffix: full name = `{name}-{suffix}` |
| `dnsZoneName` | Domain name for the Azure DNS zone (e.g. `example.com`) |

The `deploy.sh` script also reads the following optional environment variables:

| Variable | Default | Description |
|---|---|---|
| `IMAGE_TAG` | Current git commit hash | Docker image tag to deploy |
| `APP_NAME` | Value of `name` parameter | Overrides the application name |
| `RESOURCE_GROUP` | `{APP_NAME}-{suffix}` | Overrides the full resource group name |
| `LOCATION` | `westeurope` | Overrides the Azure region |
| `DNS_ZONE_NAME` | Value of `dnsZoneName` parameter | Overrides the DNS zone domain name |
| `TEMPLATE_FILE` | `infra/main.bicep` | Path to the Bicep template |
| `PARAMETERS_FILE` | `infra/main.parameters.json` | Path to the parameters file |

---

### First-time deployment

The first deploy requires a valid SSL certificate, which in turn requires the DNS zone to already exist and your registrar to be pointing at Azure's nameservers. Follow these steps in order.

#### Step 1 — Bootstrap the DNS zone

Create the Azure DNS zone and get the nameservers:

```bash
RESOURCE_GROUP=myapp-rg DNS_ZONE_NAME=example.com ./scripts/bootstrap-dns.sh
```

The script creates the resource group and DNS zone if they don't exist, then prints four nameservers:

```
ns1-xx.azure-dns.com.
ns2-xx.azure-dns.net.
ns3-xx.azure-dns.org.
ns4-xx.azure-dns.info.
```

#### Step 2 — Delegate the domain

Log in to your domain registrar and replace the existing NS records with the four values printed above. Propagation usually takes a few minutes but can take up to 48 hours.

Verify propagation before continuing:

```bash
dig NS example.com +short
```

The output should show the Azure nameservers.

#### Step 3 — Obtain an SSL certificate

`scripts/issue-cert.sh` uses a Docker container running [certbot](https://certbot.eff.org/) with the Azure DNS plugin to get a Let's Encrypt certificate via DNS-01 challenge. No webserver or open port is needed.

```bash
DOMAIN=example.com EMAIL=you@example.com RESOURCE_GROUP=myapp-rg \
  source <(./scripts/issue-cert.sh)
```

On first run the script creates a dedicated Azure service principal with `DNS Zone Contributor` rights and caches its credentials in `certs/.certbot-sp.env`. The obtained certificate and Let's Encrypt account data are stored under `certs/letsencrypt/` so subsequent runs can renew without re-issuing.

After the script completes, `SSL_CERTIFICATE_DATA` and `SSL_CERTIFICATE_PASSWORD` are exported into your shell.

#### Step 4 — Deploy

```bash
export TRIPLY_KEY_R=...
export REGISTRY_PASSWORD=...
export REGISTRY_NAME=...
# SSL_CERTIFICATE_DATA and SSL_CERTIFICATE_PASSWORD are already set from step 3

./deploy.sh
```

The script prints the Application Gateway's public IP, the web URL (`https://example.com`), and the DNS nameservers when complete.

---

### Subsequent deployments

For regular deploys (new image tag, config change, etc.) steps 1 and 2 are skipped. Re-run step 3 only if the certificate is within 30 days of expiry — certbot skips issuance otherwise.

```bash
# Renew cert if needed, then deploy
DOMAIN=example.com EMAIL=you@example.com RESOURCE_GROUP=myapp-rg \
  source <(./scripts/issue-cert.sh)

TRIPLY_KEY_R=... REGISTRY_PASSWORD=... REGISTRY_NAME=... ./deploy.sh
```

### Deploy a specific version

Images are tagged with the git commit hash. The deploy script defaults to the current commit:

```bash
# Deploy current commit (default)
./deploy.sh

# Deploy a specific commit
IMAGE_TAG=a3f9c21 ./deploy.sh

# Deploy a release tag
IMAGE_TAG=v1.2.0 ./deploy.sh
```

Before deploying a specific tag, ensure the images for that tag are pushed to the registry.

### Forcing a new revision (image upgrade)

Azure Container Apps only creates a new revision — and re-pulls the image — when the container template **changes**. If you redeploy with the same image tag (e.g. CI pushes a new image under `:latest` or you re-run the same commit), the template is identical and ACA keeps the cached image, so your new build never goes live.

To avoid this, every Container App template includes a `revisionSuffix` that changes on each deploy. By default it is set to the deployment timestamp (`utcNow`), so **each `./deploy.sh` run always creates a new revision and pulls the newest image** for the referenced tag — no manual step required.

In CI you can pass an explicit suffix (e.g. the build id or commit sha) for traceable revision names:

```bash
REVISION_SUFFIX="$GITHUB_SHA" ./deploy.sh
```

The suffix is lowercased and prefixed with `r` to satisfy ACA's naming rules. It must be unique per deploy — re-deploying with the exact same `REVISION_SUFFIX` will fail because that revision already exists; leave it unset to use the timestamp default.

To roll a new revision for **individual containers** without a full `./deploy.sh` bicep run, use `scripts/update-revision.sh`. It takes component names (`gui` and `nginx` resolve to the `web` app, which runs both) or `all`, optionally builds and pushes the images first, and supports `--dry-run`:

```bash
scripts/update-revision.sh backend              # new revision for the backend app
scripts/update-revision.sh --build gui          # rebuild+push the gui image, then roll the web app
scripts/update-revision.sh all                  # roll every app
scripts/update-revision.sh --dry-run nlp-api    # show the az commands without running them
```

---

### SSL certificate

The Application Gateway terminates TLS using a PFX certificate passed via `SSL_CERTIFICATE_DATA` (base64-encoded) and `SSL_CERTIFICATE_PASSWORD`.

`scripts/issue-cert.sh` handles the full Let's Encrypt flow automatically (see [Step 3](#step-3--obtain-an-ssl-certificate) above).

If you prefer to bring your own certificate:

```bash
# Convert PEM + key → PFX
openssl pkcs12 -export \
  -in fullchain.pem -inkey privkey.pem \
  -out cert.pfx -password pass:yourpassword

export SSL_CERTIFICATE_DATA=$(base64 -i cert.pfx)    # macOS
# export SSL_CERTIFICATE_DATA=$(base64 -w 0 cert.pfx) # Linux
export SSL_CERTIFICATE_PASSWORD=yourpassword
```

---

## Nginx routing

API routing is defined in two files — one per environment — that must be kept in sync:

| File | Used by | Upstream format |
|---|---|---|
| `nginx/default.conf` | Docker Compose — volume-mounted at container start | `service-name:port` |
| `nginx/aca.conf` | Azure — baked into the `interpretation-editor-nginx` image | `service-name.{ACA_DOMAIN}` (full FQDN) |

### How ACA nginx resolves upstreams

When the nginx container starts in ACA, `nginx/docker-entrypoint.sh` runs and:

1. Reads the DNS nameserver from `/etc/resolv.conf` (injected by ACA at runtime)
2. Reads the `ACA_DOMAIN` environment variable (set in `resources.bicep` from `env.properties.defaultDomain`)
3. Substitutes `__NAMESERVER__` and `__DOMAIN__` placeholders in `aca.conf`
4. Starts nginx in debug mode

All upstream `proxy_pass` directives use `set $upstream http://{service}.{ACA_DOMAIN}` with a variable, which forces nginx to resolve the hostname via the configured resolver at request time rather than at startup. This is required because ACA's internal DNS is only available at request time within the VNet.

### Adding a new API route

1. Add the `location` block to **both** `nginx/default.conf` and `nginx/aca.conf`
2. Rebuild and push the nginx image (see below)
3. Redeploy

### Building and pushing the nginx image

Required whenever `nginx/aca.conf` or `nginx/docker-entrypoint.sh` changes:

```bash
docker build -t <registry>/interpretation-editor-nginx:<tag> ./nginx
docker push <registry>/interpretation-editor-nginx:<tag>
```

---

## Versioning & changelog

### Component versions (SemVer)

Each deployable component has its own [SemVer](https://semver.org/) version. The single source of truth is **`versions.json`** at the repo root:

```json
{
  "gui": "0.0.1",
  "backend": "1.0.0",
  "nlp-api": "0.1.0",
  "unwrap-api": "0.1.0",
  "wrap-up-api": "0.1.0",
  "nginx": "0.1.0"
}
```

Use `scripts/bump-version.mjs` to read or update versions. It writes the new version to `versions.json`, to a plain-text `VERSION` file in each component directory (so it can be `COPY`'d into the image / read at runtime), and to the `version` field of `package.json` for node components (`gui`, `backend`).

```bash
node scripts/bump-version.mjs list                 # show current versions
node scripts/bump-version.mjs gui patch            # 0.0.1 -> 0.0.2
node scripts/bump-version.mjs backend minor        # 1.0.0 -> 1.1.0
node scripts/bump-version.mjs nlp-api set 2.0.0    # set an exact version
node scripts/bump-version.mjs --all patch          # bump every component
node scripts/bump-version.mjs sync                 # rewrite VERSION/package.json from versions.json
```

Components: `gui`, `backend`, `nlp-api`, `unwrap-api`, `wrap-up-api`, `nginx`.

### Changelog (JSON)

`scripts/generate-changelog.mjs` builds a JSON changelog from git history for display in the app. Releases are grouped by git tag (newest first); commits after the latest tag — or all commits if there are no tags — go under `"Unreleased"`. Commit subjects are parsed as [Conventional Commits](https://www.conventionalcommits.org/) (`type(scope)!: description`) so the UI can group changes by type.

```bash
node scripts/generate-changelog.mjs                                  # writes ./changelog.json
node scripts/generate-changelog.mjs --out gui/public/changelog.json  # served by the GUI at /changelog.json
node scripts/generate-changelog.mjs --stdout                         # print instead of writing
```

Regenerate `gui/public/changelog.json` and commit it as part of cutting a release (the GUI can then `fetch('/changelog.json')` to display it). Run it outside the Docker build, since it needs the `.git` history.

Output shape:

```json
{
  "generatedAt": "<iso>",
  "versions": { "gui": "0.0.1", "...": "..." },
  "releases": [
    {
      "version": "Unreleased",
      "date": "<iso>",
      "changes": { "feat": [ ... ], "fix": [ ... ], "other": [ ... ] },
      "commits": [
        { "hash": "...", "shortHash": "...", "type": "feat", "scope": null, "breaking": false, "subject": "...", "description": "...", "author": "...", "date": "<iso>" }
      ]
    }
  ]
}
```

### Commit messages & git hooks

Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org/) so `generate-changelog.mjs` can group them into typed sections:

```
<type>[(scope)][!]: <subject>
```

`type` must be one of `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `style`, `chore`, `revert` — the set the changelog UI renders with its own icon. Anything else parses, but falls under **Other changes**.

Dependency-free hooks in `.githooks/` enforce this and keep the shipped changelog fresh:

| Hook | Runs | Does |
|---|---|---|
| `pre-commit` | on every commit | regenerates `gui/public/changelog.json` and stages it into the commit |
| `pre-merge-commit` | on every merge commit | same — git runs this hook instead of `pre-commit` for merges |
| `commit-msg` | on every commit | rejects a non-conforming subject immediately |
| `pre-push` | on every push | re-checks all outgoing commit subjects — a net for commits made without the hook installed |

The changelog a commit ships covers history up to its parent — a commit can't list its own hash, since that hash only exists after the commit is created. The release-time regeneration (step 3 below) closes the gap for tagged releases.

They live in the repo, but `core.hooksPath` is local config, so enable them **once per clone**:

```bash
git config core.hooksPath .githooks
```

Merge, revert and fixup/squash commits are skipped automatically.

### Cutting a release

A release is a single repo-wide **git tag** — the unit `generate-changelog.mjs` groups commits into for a release card. It is a coordination marker, independent of the per-component SemVers in `versions.json` (those move on their own via `bump-version.mjs`). Tags use CalVer: `YYYY.MM.patch` — e.g. `2026.07.0`, then `2026.07.1` for a same-month follow-up or `2026.08.0` the next month.

Cut a release from `main` (tags belong on the integration branch, never a feature branch):

```bash
git checkout main && git pull

# 1. (optional) bump any component that changed, and commit it
node scripts/bump-version.mjs gui patch
git commit -am "chore(release): bump gui"

# 2. tag the release
git tag -a 2026.07.0 -m "Release 2026.07.0"

# 3. regenerate the changelog against the new tag, then commit the artifact
node scripts/generate-changelog.mjs --out gui/public/changelog.json
git commit -am "docs: regenerate changelog for 2026.07.0"

# 4. push the branch and the tag
git push origin main
git push origin 2026.07.0

# 5. redeploy so the app serves the new changelog
docker compose up -d --build web
```

Notes:

- **Tag before regenerating** (step 2 before step 3): the generator names the release from the newest tag, so the tag must exist when it runs.
- `gui/public/changelog.json` is **baked into the web image at build time** (`quasar build`), so the changelog only changes after a `--build` redeploy (step 5) — not on a plain restart.
- The `docs: regenerate changelog` commit lands one commit *after* the tag, so it shows up as the first `Unreleased` entry at the next release. That is expected for a tag-driven changelog and is harmless.
- Run the generator **outside** the Docker build — it needs the `.git` history, which is not present in the build context.

---

## Project structure

```
├── backend/                   # Main API service
├── docker/
│   └── certbot/               # Docker image for Let's Encrypt cert issuance
│       ├── Dockerfile
│       └── entrypoint.sh      # Runs certbot + exports PFX
├── gui/                       # Quasar SSR frontend
│   └── src-ssr/
│       └── middlewares/
│           └── api.js         # No-op — routing is handled by nginx
├── infra/                     # Azure Bicep templates
│   ├── main.bicep             # Subscription-scoped entry point; creates resource group
│   ├── main.parameters.json   # Non-secret deployment parameters
│   └── resources.bicep        # All Azure resources
├── nginx/
│   ├── aca.conf               # nginx config for Azure (uses __NAMESERVER__ and __DOMAIN__ placeholders)
│   ├── default.conf           # nginx config for local Docker Compose
│   ├── docker-entrypoint.sh   # Substitutes placeholders and starts nginx at container startup
│   └── Dockerfile             # Builds the custom nginx image for Azure
├── nlp_api/                   # NLP processing service
├── scripts/
│   ├── bootstrap-dns.sh       # Creates the Azure DNS zone and prints nameservers (run once)
│   ├── issue-cert.sh          # Obtains/renews a Let's Encrypt cert and exports SSL_* env vars
│   ├── bump-version.mjs       # SemVer bump per component; syncs versions.json + VERSION files
│   └── generate-changelog.mjs # Builds changelog.json from git history for display
├── unwrap_api/                # Graph unwrapping service
├── wrap_up_api/               # Graph wrapping service
├── versions.json              # Source of truth for per-component SemVer versions
├── changelog.json             # Generated JSON changelog (regenerate before releases)
├── docker-compose.yml
└── deploy.sh
```
