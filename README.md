# Norm Editor

The Norm Editor is a web application that allows users to create interpretations of sources of norms in FLINT in a user-friendly and interactive way. It is built with [Vue.js](https://vuejs.org/) and [Quasar](https://quasar.dev/) as a single-page app, backed by several specialised API services.

---

## Architecture

### Local (Docker Compose)

```
Browser
   │
   ▼
nginx  (:80)
   ├── /api/process_graph    → rdf-api:5001
   ├── /api/predict          → nlp-api:8081
   ├── /api/process_and_save → rdf-api:5001
   ├── /api/*                → backend:3000
   └── /*                    → web:8080 (the built GUI)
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
          │     ├── /api/process_graph    → rdf-api.{domain}
          │     ├── /api/predict          → nlp-api.{domain}
          │     ├── /api/process_and_save → rdf-api.{domain}
          │     ├── /api/*                → backend.{domain}
          │     └── /*                    → localhost:8080
          └── web   (:8080)  ← nginx with the built GUI (internal only)

       backend, nlp-api, rdf-api  ← internal only, not internet-accessible
          └── nlp-api + backend mount the "nlp-models" Azure Files share at /mnt/models
```

| Service | Description | Local port |
|---|---|---|
| `nginx` | Reverse proxy / entry point | 80 |
| `web` | The built GUI, static files served by nginx | 8080 (internal) |
| `backend` | Main API | 3000 |
| `nlp-api` | NLP processing | 8081 |
| `rdf-api` | Editor JSON ↔ FLINT RDF conversion (`/process_graph`, `/process_and_save`, `/health`) | 5001 |

All API routing is handled by nginx. The `web` container is never exposed directly.

---

## Development

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/)
- [Node.js](https://nodejs.org/) (v22.12 or newer; the images and the workflows use 24) for running the GUI outside Docker and for the `.mjs` scripts

### Environment variables

Create a `.env` file in the project root:

```env
TRIPLY_KEY_R=your-triply-api-key
```

The NLP models are not in the repository. Without them everything runs except the predictions: `/api/predict` answers HTTP 500, `Model does not exist on filesystem.` They go in `nlp_api/API_NLP/models/`, one directory per model (see [NLP models](#nlp-models)).

Optional variables read from the container environment. From `.env`, only `TRIPLY_KEY_R` and `ALLOWED_ORIGINS` reach a container; add the others to `docker-compose.yml`:
- `ALLOWED_ORIGINS`: comma-separated CORS origins (default `http://localhost:8080`; empty means the default). `backend`, `nlp-api` and `rdf-api` all read it; `docker-compose.yml` only sets it for `rdf-api`.
- `FLASK_DEBUG`: set to `1` to run Flask in debug mode (`rdf-api` and `nlp-api`; not set by `docker-compose.yml`).
- `TRIPLY_ACCOUNT` (default `TNO`) and `TRIPLY_DATASET_NAME` (default `editor`): the Triply account and dataset `backend/src/triply.js` reads and writes through the SDK. `TRIPLY_DATASET` (the SPARQL path, e.g. `datasets/TNO/editor/sparql`) must point at the same dataset.

### Run the full stack

```bash
docker compose up --build
```

The application is available at `http://localhost`.

Individual service ports are also exposed for debugging:
- Backend: `http://localhost:3000`
- NLP API: `http://localhost:8081`
- RDF API: `http://localhost:5001`

### Run the GUI only (hot reload)

For frontend-only development. Calls to `/api` go to `http://localhost:80`, so [the full stack](#run-the-full-stack) has to run as well:

```bash
cd gui
npm ci
npm run dev
```

The app is served at `http://localhost:9000` by default.

```bash
# Custom port
npm run dev -- --port=3333
```

### Build the GUI

```bash
cd gui
npm ci
npm run build    # writes gui/dist/spa
```

---

## Deployment

The application is deployed to **Azure Container Apps** behind an **Azure Application Gateway** using Bicep infrastructure-as-code. HTTPS is terminated at the Application Gateway using a certificate you provide.

### Azure resources

`./deploy.sh` deploys at **subscription scope** (`az deployment sub create`) and creates or updates two resource groups:

| Resource group | Contents |
|---|---|
| `{name}-{environment}-rg` | Everything belonging to one environment — VNet, Container Apps, App Gateway, storage, logs |
| `{name}-general-rg` | Shared across environments — the container registry, an identity that may pull from it, and the DNS zone |

With the default `APP_NAME=regels` / `ENVIRONMENT=acceptance` those are `regels-acceptance-rg` and `regels-general-rg`.

Inside them:

| Resource | Group | Purpose |
|---|---|---|
| Virtual Network | environment | Isolates the ACA environment; required by Application Gateway |
| NSG (App Gateway subnet) | environment | Allows App Gateway management traffic and inbound HTTP/HTTPS |
| Application Gateway (Standard_v2) | environment | Public entry point; redirects HTTP→HTTPS, terminates TLS, routes to ACA |
| Public IP | environment | Static IP attached to the Application Gateway |
| Container Apps Environment | environment | Internal-only; services not reachable from the internet directly |
| Container App: `web` | environment | nginx sidecar + the built GUI; the only app with external ACA ingress |
| Container Apps: `backend`, `nlp-api`, `rdf-api` | environment | Internal only |
| Storage Account + `nlp-models` file share | environment | Azure Files share holding the NLP models, mounted into `nlp-api` and `backend` — see [NLP models](#nlp-models) |
| Key Vault | environment | Stores registry credentials |
| Log Analytics Workspace | environment | Centralised logs for all Container Apps |
| Azure DNS Zone | general | Public DNS zone for your domain. The A record of the domain itself points to the App Gateway of `production`, that of `acc.` to the one of any other environment |
| Azure Container Registry | general | Stores all Docker images — referenced as **existing**; the deploy does not create it |
| Managed Identity `regelc-acr-pull` + AcrPull role assignment | general | Assigned to every Container App and allowed to pull from ACR. The apps do not use it yet: they log in to ACR with `REGISTRY_PASSWORD` |

The registry half lives in `infra/container.bicep`, deployed as a module scoped to `{name}-general-rg`. `main.bicep` wires it with `newOrExisting: 'existing'`, so the ACR must already exist — the module only creates the pull identity and its role assignment, and hands the identity to `resources.bicep`. This is why registry and identity survive tearing down an environment resource group.

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) — for building images and running the cert helper
- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli) (`az`) — logged in with `az login`
- An Azure subscription with `Contributor` + `User Access Administrator` roles
- `jq` installed (`brew install jq` / `apt install jq`), and `openssl`
- A bash shell. On Windows use WSL: in Git Bash the folders that `issue-cert.sh` mounts in its container get a wrong path
- The following environment variables set in your shell:

| Variable | Description |
|---|---|
| `TRIPLY_KEY_R` | Triply API key |
| `REGISTRY_PASSWORD` | Container registry admin password |
| `REGISTRY_NAME` | Container registry name (without `.azurecr.io`) |
| `SSL_CERTIFICATE_DATA` | Base64-encoded PFX certificate (see [SSL certificate](#ssl-certificate)) |
| `SSL_CERTIFICATE_PASSWORD` | Password for the PFX certificate |

### Configuration

`deploy.sh` passes its Bicep parameters on the command line. `infra/main.parameters.json` is **not** read by the deploy — the `PARAMETERS_FILE` variable is still declared in the script, but nothing uses it, and the file's `resourceGroupSuffix` no longer corresponds to a template parameter.

The values the script passes come from these environment variables:

| Variable | Default | Bicep parameter | Description |
|---|---|---|---|
| `APP_NAME` | `regels` | `name` | Application name — prefix for every resource name |
| `ENVIRONMENT` | `acceptance` | `environment` | Environment name — second segment of the resource group name |
| `IMAGE_TAG` | Full hash of the current git commit | `imageTag` | Docker image tag to deploy |
| `LOCATION` | `westeurope` | — | Azure region (deployment location) |
| `DNS_ZONE_NAME` | *(unset)* | `dnsZoneName` | Domain for the Azure DNS zone; passed only when non-empty |
| `REVISION_SUFFIX` | *(unset)* | `revisionSuffix` | Container App revision suffix; passed only when non-empty |
| `TEMPLATE_FILE` | `infra/main.bicep` | — | Path to the Bicep template |

`dnsZoneName` has no default in the template and is no longer supplied by a parameters file, so **set `DNS_ZONE_NAME`** — otherwise `az` stops and prompts for it interactively.

`RESOURCE_GROUP_SUFFIX`, `WEB_APP_NAME` and `OUTPUT_DIR` are still declared in `deploy.sh` but are no longer used; the resource group name now comes from `{name}-{environment}-rg` in the template. There is no `RESOURCE_GROUP` override any more — change `APP_NAME`/`ENVIRONMENT` instead.

Parameters that have no environment variable — override them by editing the template. The first two are in `infra/main.bicep`, so adding them to the `az deployment` call in `deploy.sh` works too; the others are in `infra/resources.bicep`, which that call does not reach:

| Parameter | Default | Description |
|---|---|---|
| `resourceFullGroupName` | `{name}-{environment}-rg` | Environment resource group |
| `containergeneralResourceGroup` | `{name}-general-rg` | Resource group holding the ACR, the pull identity and the DNS zone |
| `nlpModelShareName` | `nlp-models` | Azure Files share for the NLP models |
| `nlpModelShareQuota` | `5` | Share size in GiB |
| `storageAccountName` | `{name}{uniqueString(rg)}`, truncated to 24 chars | Storage account backing the share |
| `vaultName` | `vault{name}{uniqueString(rg)}`, truncated to 24 chars | Key Vault name |

---

### First-time deployment

The first deploy requires a valid SSL certificate, which in turn requires the DNS zone to already exist and your registrar to be pointing at Azure's nameservers. Follow these steps in order.

#### Step 1 — Bootstrap the DNS zone

Create the Azure DNS zone and get the nameservers:

```bash
RESOURCE_GROUP=regels-general-rg DNS_ZONE_NAME=example.com ./scripts/bootstrap-dns.sh
```

Use the shared resource group — `{APP_NAME}-general-rg` — so the zone `dns.bicep` manages is the one you delegated, rather than a second zone for the same domain.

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
source <(DOMAIN=acc.example.com DNS_ZONE_NAME=example.com EMAIL=you@example.com \
  RESOURCE_GROUP=regels-general-rg ./scripts/issue-cert.sh | grep '^export SSL_')
```

`DOMAIN` is the address of the environment: `example.com` for `production`, `acc.example.com` for any other. `RESOURCE_GROUP` is the one of the DNS zone.

On first run the script creates a dedicated Azure service principal with `DNS Zone Contributor` rights and caches its credentials in `certs/.certbot-sp.env`. The obtained certificate and Let's Encrypt account data are stored under `certs/letsencrypt/` so subsequent runs can renew without re-issuing.

To use an existing service principal instead, for example in a CI pipeline, set `SP_CLIENT_ID` and `SP_TENANT_ID` plus one credential. The service principal needs `DNS Zone Contributor` (or `Contributor`) on the DNS zone.

| Credential | Variable |
|---|---|
| Client secret | `SP_CLIENT_SECRET` |
| Certificate (PEM file with certificate and private key) | `SP_CERTIFICATE_PATH` |
| Federated OIDC token, e.g. a GitHub Actions ID token | `SP_FEDERATED_TOKEN` or `SP_FEDERATED_TOKEN_FILE` |

`SP_SUBSCRIPTION_ID` defaults to the subscription of the current `az` login; set it as well and `az` is not needed at all. With a federated token, here in `AZURE_ID_TOKEN` ([`renew-certificate.yml`](.github/workflows/renew-certificate.yml) requests one from GitHub Actions in the same way):

```bash
SP_CLIENT_ID=$AZURE_CLIENT_ID SP_TENANT_ID=$AZURE_TENANT_ID \
SP_SUBSCRIPTION_ID=$AZURE_SUBSCRIPTION_ID SP_FEDERATED_TOKEN=$AZURE_ID_TOKEN \
DOMAIN=acc.example.com DNS_ZONE_NAME=example.com EMAIL=you@example.com \
RESOURCE_GROUP=regels-general-rg ./scripts/issue-cert.sh
```

After the `source` command, `SSL_CERTIFICATE_DATA` and `SSL_CERTIFICATE_PASSWORD` are set in your shell. When they are not, run the script without `source` and `grep` to see why. Run like that, it prints the two `export` lines for you to copy.

#### Step 4 — Deploy

The registry has to exist and to hold all five images with the tag you deploy (see [Deploy a specific version](#deploy-a-specific-version)); the deploy creates neither.

```bash
export TRIPLY_KEY_R=...
export REGISTRY_PASSWORD=...
export REGISTRY_NAME=...
export DNS_ZONE_NAME=example.com
# SSL_CERTIFICATE_DATA and SSL_CERTIFICATE_PASSWORD are already set from step 3

./deploy.sh                                    # regels / acceptance
APP_NAME=regels ENVIRONMENT=production ./deploy.sh   # a second environment, with a certificate for its own address
```

`APP_NAME` and `ENVIRONMENT` together decide the resource group, so deploying a second environment is a matter of changing `ENVIRONMENT` and the certificate — the registry and the DNS zone in `{APP_NAME}-general-rg` are shared between them.

The script prints the Application Gateway's public IP, the web URL (`https://example.com` for `production`, `https://acc.example.com` for any other environment), and the DNS nameservers when complete.

---

### Subsequent deployments

For regular deploys (new image tag, config change, etc.) steps 1 and 2 are skipped. Re-run step 3 only if the certificate is within 30 days of expiry — certbot skips issuance otherwise.

```bash
# Renew cert if needed, then deploy
source <(DOMAIN=acc.example.com DNS_ZONE_NAME=example.com EMAIL=you@example.com \
  RESOURCE_GROUP=regels-general-rg ./scripts/issue-cert.sh | grep '^export SSL_')

TRIPLY_KEY_R=... REGISTRY_PASSWORD=... REGISTRY_NAME=... DNS_ZONE_NAME=example.com ./deploy.sh
```

### Migrating to rdf-api (one-time)

`rdf-api` replaces the old `unwrap-api` and `wrap-up-api` apps. A Bicep deployment is incremental: removing them from the template does not delete them, and neither `scripts/roll-images.sh` (what the GitHub workflows run) nor `scripts/update-revision.sh` can create the new `rdf-api` app. Acceptance and production both have `rdf-api`; steps 2 to 4 remain there until the old apps are gone. An environment without it migrates once:

1. Roll out with a full `IMAGE_TAG=<full sha> ./deploy.sh`, not `roll-images.sh` or `update-revision.sh`. Deploy the backend, gui and rdf-api images together: `/api/getTask` changed its response encoding, so an old GUI with the new backend breaks. Always give the tag: the default is the commit you have checked out, which has images only when it was pushed to `acc`.
2. Verify loading and saving a task on acceptance.
3. Delete the old apps. The old `wrap-up-api` image still contains a route that printed the Triply token:
   ```bash
   az containerapp delete -n unwrap-api -g regels-acceptance-rg
   az containerapp delete -n wrap-up-api -g regels-acceptance-rg
   ```
   (resource group `{APP_NAME}-{ENVIRONMENT}-rg`; use the one of the environment you migrate.)
4. Once verified, delete the ACR repositories `interpretation-editor-unwrap-api` and `interpretation-editor-wrap-up-api` from the registry in `{APP_NAME}-general-rg`.

### Deploy a specific version

Images are tagged with the full hash of a commit on `acc`: the workflow builds them on every push to that branch, and only there. The deploy script defaults to the current commit:

```bash
# Deploy the current commit; check out acc first
./deploy.sh

# Deploy an earlier commit of acc
IMAGE_TAG=<full sha> ./deploy.sh
```

A short hash or a release tag does not work, because no image has that name. Check that the image exists before you deploy it:

```bash
az acr repository show-tags -n <registry> --repository interpretation-editor-gui --orderby time_desc --top 10 -o tsv
```

### Forcing a new revision (image upgrade)

Azure Container Apps only creates a new revision — and re-pulls the image — when the container template **changes**. If you redeploy with the same image tag (e.g. a new image was pushed under a tag that already existed, or you re-run the same commit), the template is identical and ACA keeps the cached image, so your new build never goes live.

To avoid this, every Container App template includes a `revisionSuffix` that changes on each deploy. By default it is set to the deployment timestamp (`utcNow`), so **each `./deploy.sh` run always creates a new revision and pulls the newest image** for the referenced tag — no manual step required.

In CI you can pass an explicit suffix (e.g. the build id or commit sha) for traceable revision names:

```bash
REVISION_SUFFIX="$GITHUB_SHA" ./deploy.sh
```

The suffix is lowercased and prefixed with `r` to satisfy ACA's naming rules. It must be unique per deploy — re-deploying with the exact same `REVISION_SUFFIX` will fail because that revision already exists; leave it unset to use the timestamp default.

To roll a new revision for **individual containers** without a full `./deploy.sh` bicep run, use `scripts/update-revision.sh`. It takes component names (`gui` and `nginx` resolve to the `web` app, which runs both) or `all`, and supports `--dry-run`. It does not build or push images:

```bash
scripts/update-revision.sh backend              # new revision for the backend app
scripts/update-revision.sh gui                  # roll the web app (gui + nginx)
scripts/update-revision.sh all                  # roll every app
scripts/update-revision.sh --dry-run nlp-api    # show the az commands without running them
```

It resolves the resource group as `${APP_NAME}-rg`, where its own `APP_NAME` defaults to `regels-acceptance` — i.e. the *full* `{name}-{environment}` pair, not the `APP_NAME=regels` that `deploy.sh` uses. For another environment, pass the pair:

```bash
APP_NAME=regels-production scripts/update-revision.sh all
```

---

### Deploying from GitHub

Work reaches the environments of `open-regels/norm-editor` through two branches. `acc` is the default branch and holds what acceptance runs; `main` holds what is released to production. Both change through pull requests only:

```
feature ──pull request──> acc ──push──> build images, roll out to acceptance
                           │
                           └──promotion pull request──> main ──push──> roll out those images to production
```

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | pull request to `acc` or `main` | Check `test`: linters, unit tests, contract tests, the tests of the scripts, shellcheck and a secret scan of the full history. Check `build`: builds all five images and starts each one; the `nlp-api` image also runs its tests against a small made-up model |
| `ci.yml` | push to `acc` | Runs `test` again, then builds all five images tagged with the full commit sha, starts each before pushing it, and rolls `regels-acceptance-rg` to that sha. Ends by comparing one prediction of the real model with `nlp_api/API_NLP/prediction-baseline.json` |
| `deploy-production.yml` | push to `main` | Works out which `acc` commit the merge promoted, checks that its `ci.yml` run on `acc` succeeded and that all five images exist, and rolls `regels-production-rg` to that sha. Nothing is rebuilt: production runs the exact images acceptance ran |
| `deploy-production.yml` | run by hand with a `sha`, from `main` | Rollback: checks the sha is on the history of `main` and all five images exist, and rolls `regels-production-rg` to it |
| `zizmor.yml` | every pull request; push to `acc` or `main` | Check `audit`: the workflows, the pinned versions and the lock files. On a pull request also `lockfile-review` and `requirements-review`: what it changes in the npm and Python packages |
| `semgrep.yml` | every pull request; push to `acc` or `main` | Check `scan`: Semgrep Code and Supply Chain |
| `sbom.yml` | push to `main`; pull request that changes `versions.json`, `docs/sbom/` or the scripts that write it | Check `release-sbom`: every released component has a list of its packages. Not required, and it does not stop a deploy |
| `dependency-audit.yml` | every day | Checks the packages of `acc` and `main` against the known advisories, and opens an issue when one fails |
| `dependency-review.yml` | every quarter | Reports in an issue whether each direct dependency is still maintained |
| `renew-certificate.yml` | every Monday; by hand | Renews the certificates, see [below](#renewing-the-certificate-from-github) |

[SECURITY-PIPELINE.md](SECURITY-PIPELINE.md) says what is pinned, who updates it and what the checks cover. Renovate opens the update pull requests, into `acc`.

Two scripts behind the `ci.yml` checks also run locally:

```bash
docker build -t norm-editor-backend:test backend
scripts/smoke-image.sh backend norm-editor-backend:test                       # start an image and probe it
node scripts/check-prediction.mjs https://acc.norm-editor.open-regels.nl      # compare a prediction
```

When a change to the predictions is intended, record the new answer in `prediction-baseline.json`; until then the acceptance run stays red.

Both deploys roll images with `scripts/roll-images.sh`, which PATCHes each Container App's template to the new tag and waits for every new revision to come up healthy (backends first, `web` last). It changes images only. Secrets, ingress, the App Gateway and its certificate stay as `./deploy.sh` last left them, so a release needs no PFX, Triply key or registry password. Infrastructure changes still go through `./deploy.sh`. Pass it `IMAGE_TAG=<sha now running>`, because the default is the commit you have checked out. If you use a script of your own around it (`secret-*.sh`, not in git), check that it does not use `latest`: the workflows never push that tag.

**Promoting to production.** Open a pull request from `acc` to `main` and merge it with *Create a merge commit*. The merge is the approval: `deploy-production.yml` starts by itself and rolls out the `acc` commit that was merged, also when `acc` has moved on since. `scripts/promotion-sha.mjs` makes these checks first, and the run stops with the reason when one fails:

| The run says | What to do |
|---|---|
| `acceptance is still running` | Wait for the `ci.yml` run of that commit to turn green, then re-run the failed production run |
| `did not succeed` or `there is no ci.yml run` | Re-run the `ci.yml` run of that commit, then the production run. That puts acceptance back on that commit, so if `acc` has moved on, promote the newer commit instead |
| `is not a merge commit` | The pull request was squashed or rebased, or somebody committed on `main`. Production stays as it is; bring the change to `acc` and promote with a merge commit |
| `is not on acc` or `differs from` | `main` received something other than `acc`. Bring that change to `acc` first, then promote again |
| `main has moved on since this run` | Something newer was merged to `main`. Look at the newest production run instead |

Only the newest production run can be re-run: an older one is refused, because it would take production back to its own commit. To go back on purpose, [roll back](#rolling-back).

When two promotions follow each other quickly, the first is refused if `main` has already moved on by the time it checks. If the second is refused as well, production stays where it is until the second run is re-run successfully or a sha is rolled out by hand.

To bring production back to an earlier release, see [Rolling back](#rolling-back).

`roll-images.sh` also runs locally; `--dry-run` reads the apps and prints what it would change:

```bash
SUBSCRIPTION=<subscription id> scripts/roll-images.sh --dry-run regels-acceptance-rg <sha>
```

#### One-time setup

Each environment has its own user-assigned managed identity in its own resource group, trusted through a federated credential for that GitHub environment. There is no client secret to store or rotate.

| | acceptance | production |
|---|---|---|
| Identity | `norm-editor-acc` in `regels-acceptance-rg` | `norm-editor-prod` in `regels-production-rg` |
| Credential | `github-acceptance` | `github-production` |
| Role on the registry `dcr2regelc1427` | `AcrPush` (builds and pushes) | `AcrPull` (only reads the images) |
| Role on its own resource group | `Container Apps Contributor` | `Container Apps Contributor` |

The subject of the credential contains the numeric ids of the GitHub organisation and repository; it has to match exactly, or `azure/login` is refused.

```bash
SUB=<subscription id>        # the subscription holding regels-*-rg
ACR_ID=$(az acr show -n dcr2regelc1427 --subscription $SUB --query id -o tsv)

setup() {  # <environment> <identity> <role on the registry>
  local env=$1 identity=$2 acr_role=$3 rg="regels-$1-rg" principal
  az identity create -g $rg -n $identity --subscription $SUB
  az identity federated-credential create -g $rg --identity-name $identity \
    --subscription $SUB --name github-$env \
    --issuer https://token.actions.githubusercontent.com \
    --subject "repo:open-regels@329479288/norm-editor@1381027008:environment:$env" \
    --audiences api://AzureADTokenExchange
  principal=$(az identity show -g $rg -n $identity --subscription $SUB --query principalId -o tsv)
  az role assignment create --assignee-object-id $principal --assignee-principal-type ServicePrincipal \
    --role "Container Apps Contributor" --scope "/subscriptions/$SUB/resourceGroups/$rg"
  az role assignment create --assignee-object-id $principal --assignee-principal-type ServicePrincipal \
    --role $acr_role --scope $ACR_ID
}

setup acceptance norm-editor-acc AcrPush
setup production norm-editor-prod AcrPull
```

Then, on GitHub under *Settings → Environments*, create `acceptance` and `production`. Give each the variables `AZURE_CLIENT_ID`, with its identity's `clientId`, and `AZURE_TENANT_ID`. Add the repository variable `AZURE_SUBSCRIPTION_ID`. Under *Deployment branches*, let `acceptance` accept `acc` only, and `production` accept `main` and `acc`: the certificate renewal below uses both environments, and its schedule runs from the default branch. For the same reason `production` has no required reviewers, because a scheduled run would wait for one; the promotion pull request is the approval.

#### Renewing the certificate from GitHub

`renew-certificate.yml` runs every Monday and can be started by hand for one or both environments. It reads the certificate the site serves now. With fewer than 30 days left, or when started with *force*, it runs `scripts/issue-cert.sh` (federated mode, as the environment's identity) and replaces `appGwSslCert` on `regels-appgw` in that environment. It finishes by checking that the site serves the new certificate. The PFX and its password never reach the log (`PRINT_EXPORTS=0`) and are deleted from the runner afterwards.

The runner keeps no certbot state between runs, so every renewal is a fresh issuance. The 30-day check is what keeps a weekly schedule inside Let's Encrypt's limit of five identical certificates a week, so use *force* sparingly.

It needs two roles beyond the deploy ones, and a repository variable `LETSENCRYPT_EMAIL` for expiry notices:

```bash
ZONE_ID=$(az network dns zone show -g regels-general-rg -n norm-editor.open-regels.nl --subscription $SUB --query id -o tsv)
for pair in acceptance:norm-editor-acc production:norm-editor-prod; do
  rg="regels-${pair%%:*}-rg"
  principal=$(az identity show -g $rg -n "${pair#*:}" --subscription $SUB --query principalId -o tsv)
  az role assignment create --assignee-object-id $principal --assignee-principal-type ServicePrincipal \
    --role "DNS Zone Contributor" --scope $ZONE_ID
  az role assignment create --assignee-object-id $principal --assignee-principal-type ServicePrincipal \
    --role "Network Contributor" --scope "/subscriptions/$SUB/resourceGroups/$rg"
done
```

`./deploy.sh` still sets the certificate from `SSL_CERTIFICATE_DATA`, so a manual deploy after a renewal needs a current certificate from `issue-cert.sh`. Otherwise it puts the older one back.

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

### NLP models

The models are **not** baked into the `nlp-api` image. The deploy creates a Standard_LRS storage account with an Azure Files share (`nlp-models`, 5 GiB by default), registers it on the Container Apps environment as a ReadWrite `AzureFile` storage, and mounts it at `/mnt/models` in both `nlp-api` and `backend`. `nlp-api` additionally gets `MODEL_PATH=/mnt/models`.

`nlp_api/API_NLP/app.py` resolves each request to `$MODEL_PATH/{model}`, where `{model}` is a key of its `AVAILABLE_MODELS` registry, and returns HTTP 500 `Model does not exist on filesystem` when that directory is absent. Every selectable model therefore needs its own directory on the share:

```
/mnt/models/
├── bertje_2022_e4/            # DEFAULT_MODEL
└── legal-bert-dutch-english/
```

The share starts out empty, so upload the models once after the first deploy. They are not in the repository, so you need a copy in `nlp_api/API_NLP/models/` first:

```bash
# storage account name is generated — read it back from the resource group
STORAGE=$(az storage account list -g regels-acceptance-rg --query "[0].name" -o tsv)

az storage file upload-batch \
  --account-name "$STORAGE" \
  --destination nlp-models \
  --destination-path bertje_2022_e4 \
  --source nlp_api/API_NLP/models/bertje_2022_e4
```

Locally, Docker Compose mounts `./nlp_api/API_NLP/models` at the same `/mnt/models`, so the layout is identical in both environments. Adding a model means uploading its directory and adding a key to `AVAILABLE_MODELS`; raise `nlpModelShareQuota` in `infra/resources.bicep` if 5 GiB runs out.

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
2. Try it locally: `docker compose restart nginx` reads `default.conf` again
3. Merge it into `acc`: `ci.yml` builds the image with the new `aca.conf` and rolls it out to acceptance

### Building and pushing the nginx image

`ci.yml` does this for all five images on every push to `acc`. By hand it is needed only for a registry that the workflow does not fill. Use the full commit sha as the tag, because `deploy.sh` gives all five images the same one:

```bash
az acr login --name <registry name>
docker build -t <registry>/interpretation-editor-nginx:<tag> ./nginx
docker push <registry>/interpretation-editor-nginx:<tag>
```

---

## Versioning & changelog

### Component versions (SemVer)

Each deployable component has its own [SemVer](https://semver.org/) version. The single source of truth is **`versions.json`** at the repo root:

```json
{
  "gui": "0.6.0",
  "backend": "0.4.1",
  "nlp-api": "0.5.0",
  "rdf-api": "1.0.0",
  "nginx": "0.4.0"
}
```

Use `scripts/bump-version.mjs` to read or update versions. It writes the new version to `versions.json`, to a plain-text `VERSION` file in each component directory (so it can be `COPY`'d into the image / read at runtime), and to the `version` field of `package.json` for node components (`gui`, `backend`).

```bash
node scripts/bump-version.mjs list                 # show current versions
node scripts/bump-version.mjs gui patch            # 0.6.0 -> 0.6.1
node scripts/bump-version.mjs backend minor        # 0.4.1 -> 0.5.0
node scripts/bump-version.mjs nlp-api set 2.0.0    # set an exact version
node scripts/bump-version.mjs --all patch          # bump every component
node scripts/bump-version.mjs sync                 # rewrite VERSION/package.json from versions.json
```

Components: `gui`, `backend`, `nlp-api`, `rdf-api`, `nginx`.

Bump versions in the release pull request only (see [Cutting a release](#cutting-a-release)): a new version of any component but `nginx` needs a new file in `docs/sbom/`, or the check `release-sbom` fails.

### Changelog (JSON)

`scripts/generate-changelog.mjs` builds a JSON changelog from git history for display in the app. Releases are grouped by git tag (newest first); commits after the latest tag — or all commits if there are no tags — are named after the `RELEASE` file, or go under `"Unreleased"`. Commit subjects are parsed as [Conventional Commits](https://www.conventionalcommits.org/) (`type(scope)!: description`) so the UI can group changes by type.

On GitHub Actions it also records the commit and the run. The header shows them after the address and the release, as in `acc.example.nl · v2026.12.5 · build 2a625d0 · #21`; the last two are links. Commits after the last release show `unreleased`, and on your own machine it says `local build`. Production runs the images that were built for acceptance, so it shows the run that built them, not the promotion.

`RELEASE` at the repository root is optional and holds one line, `YYYY.MM.patch`. It names the release being built, because the images are built before the release tag exists. Once a tag of that name exists, later commits are `"Unreleased"` again. Any other content makes the generator fail.

`gui/public/changelog.json` is generated, not committed (it is in `.gitignore`). The workflows generate it before they build the GUI image. For a local image build, or to see the changelog page in development, make it yourself first:

```bash
node scripts/generate-changelog.mjs                                  # writes ./changelog.json
node scripts/generate-changelog.mjs --out gui/public/changelog.json  # served by the GUI at /changelog.json
node scripts/generate-changelog.mjs --stdout                         # print instead of writing
```

Run it outside the Docker build, since it needs the `.git` history and tags.

Output shape:

```json
{
  "generatedAt": "<iso>",
  "build": { "sha": "<commit>", "run": "<number>", "runId": "<id>" },
  "versions": { "gui": "0.6.0", "...": "..." },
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

`build` is `null` outside GitHub Actions.

### Commit messages & git hooks

Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org/) so `generate-changelog.mjs` can group them into typed sections:

```
<type>[(scope)][!]: <subject>
```

`type` must be one of `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `style`, `chore`, `revert` — the set the changelog UI renders with its own icon. Anything else parses, but falls under **Other changes**.

Dependency-free hooks in `.githooks/` enforce this:

| Hook | Runs | Does |
|---|---|---|
| `commit-msg` | on every commit | rejects a non-conforming subject immediately |
| `pre-push` | on every push | re-checks all outgoing commit subjects — a net for commits made without the hook installed |

They live in the repo, but `core.hooksPath` is local config, so enable them **once per clone**:

```bash
git config core.hooksPath .githooks
```

Merge, revert and fixup/squash commits are skipped automatically.

### Cutting a release

A release is a state of `acc` that goes to production. Its name is `YYYY.MM.number`, with a number higher than the last one of that month; `git tag --sort=-creatordate` lists the names used so far, newest first. The name ends up in the file `RELEASE` and in a git tag. It is separate from the versions of the components in `versions.json`.

The examples below release `2026.12.5`, after `2026.12.04`.

**1. Open a release pull request into `acc`.** It names the release, bumps the components that changed, and writes the list of packages (SBOM) of each of those:

```bash
git fetch origin --tags
git switch -c release/2026.12.5 origin/acc

# which components changed since the last release?
git diff --stat 2026.12.04 -- gui backend rdf_api nlp_api nginx

node scripts/bump-version.mjs gui minor
node scripts/bump-version.mjs rdf-api patch
echo 2026.12.5 > RELEASE

node scripts/write-sbom.mjs --component gui         # gui and backend
python scripts/write-sbom.py --component rdf-api    # rdf-api and nlp-api; nginx has none
```

- Bump a component also when only its packages changed. The SBOM is named after the version, and the file of a version that is already released must stay as it is: `release-sbom` refuses a pull request that changes, renames or deletes an SBOM that is on `main`.
- **The first release bumps all four components with an SBOM**, `gui`, `backend`, `rdf-api` and `nlp-api`. Their version numbers were in use before, with older packages, and one number must not stand for two sets of packages. For the same reason it deletes the four files from before the bump; that is possible only as long as they are not on `main`.
- `write-sbom.py` needs the tool `cyclonedx-py`. When that is missing, the script says what to install.
- Commit everything as `chore: release 2026.12.5`, open the pull request and merge it with *Create a merge commit*.

**2. Test acceptance.** The merge makes `ci.yml` build the images and roll them out to acceptance. The header of the site shows the release, the commit and the run; check that they are the new ones, and test.

Whatever is merged into `acc` from now on goes to production with this release, so hold other pull requests until step 3 is done. If one cannot wait, test again after it. If it changes the packages of a component, its SBOM has to follow in the same pull request: see the two cases under step 3.

**3. Open the promotion pull request, from `acc` to `main`.** Look at all its checks before you merge, not only the required ones: `release-sbom` does not block the merge. Merge with *Create a merge commit*. A squash or rebase is not rolled out.

A warning from `release-sbom` means that the packages of a component changed after its SBOM was written. Correct that first, through a pull request into `acc`:

- the component was not bumped since the last release: bump it and write the SBOM of the new version. Leave the old file alone;
- the component was bumped for this release: write its SBOM again, under the same version.

**4. Check production.** The merge starts `deploy-production.yml`, which rolls out the images that acceptance runs. When it stops with a reason, see the table under [Deploying from GitHub](#deploying-from-github). When it is green, the header of the production site shows the same release, commit and run as acceptance did.

**5. Tag the release**, on the `acc` commit that was promoted. That is the second parent of the merge on `main`, and the commit the images were built from:

```bash
git fetch origin
git log -1 origin/main^2      # the commit in the header of the production site?
git tag -a 2026.12.5 -m "Release 2026.12.5" origin/main^2
git push origin 2026.12.5
```

Do not skip this. Until the tag exists, the changelog counts later commits on `acc` as part of this release; after it they are `Unreleased`. Production needs no new build: its images already have the name from `RELEASE`.

**6. Update the GitLab mirror.** GitLab (`regels/editor`) has a copy of `acc`, `main` and the release tag. It runs no pipeline, and nothing updates it but this step. In a clone that has it as the remote `gitlab`:

```bash
scripts/check-mirror.sh 2026.12.5     # compares, and prints the pushes that are needed
# run the pushes it prints, and then:
scripts/check-mirror.sh 2026.12.5     # everything must be equal now
git ls-remote gitlab acc main 2026.12.5
```

The script pushes nothing itself. When it says that a branch or tag *has diverged*, GitLab has something that GitHub does not, and it prints no push at all. Stop and find out what it is; never force the push.

### Rolling back

A rollback puts production back on the images of an earlier release. Nothing is built.

1. Find the full sha that production ran before. It is the commit of the release tag, `git rev-parse 2026.12.5^{commit}`, or the one that the step *Work out the commit* names in the earlier run of *Deploy to production*. It is a commit of `acc`, not the merge commit on `main`, which has no images.
2. Open *Actions → Deploy to production → Run workflow*, choose `main` as the branch (the form proposes `acc`), and paste the sha.
3. Check the header of the production site: it shows the release and the commit of that time.

The run checks that the commit is on `main` and that all five images are in the registry, and stops before it changes anything when they are not. It does not look at the acceptance run.

Only the images change. Settings, secrets, infrastructure, the NLP models and saved data stay as they are, and so do `main` and `acc`. So repair the problem on `acc` and make a new release with a new name. Until then, do not re-run the last promotion's run: that would roll out the faulty release again.

**Rolling back the first promotion.** The images that production ran before the first promotion from `acc` have no sha as their tag, so the workflow cannot bring them back. Just before that promotion, all five get the tag `pre-regime` in the registry. The way back is then by hand, logged in with `az` to the subscription of production:

```bash
scripts/roll-images.sh --dry-run regels-production-rg pre-regime   # do all five images exist, and what would change?
scripts/roll-images.sh regels-production-rg pre-regime
```

Run the first command before that promotion too. When the tag is missing on an image, the script names that image and stops before it changes anything.

---

## Project structure

```
├── .githooks/                 # Checks of the commit messages, see "Commit messages & git hooks"
├── .github/
│   ├── rulesets/              # Record of the branch rulesets
│   └── workflows/             # See "Deploying from GitHub"
├── backend/                   # Main API service
├── contracts/                 # JSON Schema, OpenAPI spec and namespaces the components share, with tests
├── docs/
│   └── sbom/                  # List of packages (CycloneDX) of every released component version
├── docker/
│   └── certbot/               # Docker image for Let's Encrypt cert issuance
│       ├── Dockerfile
│       └── entrypoint.sh      # Runs certbot + exports PFX
├── gui/                       # Quasar frontend, built to static files
├── infra/                     # Azure Bicep templates
│   ├── container.bicep        # ACR (existing) + acr-pull identity, in the shared "general" RG
│   ├── dns.bicep              # DNS zone and its records, in the shared "general" RG
│   ├── main.bicep             # Subscription-scoped entry point; creates both resource groups
│   ├── main.json              # Compiled ARM output of main.bicep
│   ├── main.parameters.json   # Legacy parameters file — not read by deploy.sh
│   └── resources.bicep        # All per-environment Azure resources
├── interpretations/           # Example interpretations, which the tests also use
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
│   ├── generate-changelog.mjs # Builds changelog.json from git history for display
│   ├── all-green.mjs          # Turns the required checks red unless every job they need succeeded
│   ├── smoke-image.sh         # Starts one image and checks that it answers
│   ├── check-prediction.mjs   # Compares a prediction of a running site with the recorded one
│   ├── check-supply-chain.mjs # Compares the action pins with SECURITY-PIPELINE.md and GitHub
│   ├── check-versions.mjs     # Fails when a version written in two files differs
│   ├── check-hashes.mjs       # Fails when a requirements file has a package without a hash
│   ├── write-sbom.mjs         # Writes or checks the SBOM of gui or backend
│   ├── write-sbom.py          # The same for rdf-api and nlp-api
│   ├── check-mirror.sh        # Compares acc, main and a release tag on GitLab with GitHub
│   ├── audit-signatures.sh    # Verifies the npm registry signatures of the installed packages
│   ├── roll-images.sh         # Points every app of one environment at the images of one commit
│   ├── promotion-sha.mjs      # Works out which acc commit a merge to main promoted
│   ├── pip-compile.sh         # Compiles the Python requirements files, in Docker
│   ├── …                      # The dependency checks, see SECURITY-PIPELINE.md, and the tests of the scripts
│   └── update-revision.sh     # Rolls a new ACA revision per app, without a full deploy
├── rdf_api/                   # Editor JSON ↔ FLINT RDF conversion service (rdf-api)
├── SECURITY-PIPELINE.md       # What is pinned, who updates it and what the checks cover
├── versions.json              # Source of truth for per-component SemVer versions
├── changelog.json             # Generated JSON changelog (default output, not committed)
├── docker-compose.yml
└── deploy.sh
```
