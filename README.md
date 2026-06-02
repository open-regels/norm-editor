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
Application Gateway  (public IP, port 80)
   │  routes to ACA internal load balancer IP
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

The application is deployed to **Azure Container Apps** behind an **Azure Application Gateway** using Bicep infrastructure-as-code.

### Azure resources

Running `./deploy.sh` creates or updates the following:

| Resource | Purpose |
|---|---|
| Resource Group | Container for all resources |
| Virtual Network | Isolates the ACA environment; required by Application Gateway |
| NSG (App Gateway subnet) | Allows App Gateway management traffic and inbound HTTP |
| Application Gateway (Standard_v2) | Public entry point; routes to ACA's internal load balancer |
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

- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli) (`az`) — logged in with `az login`
- An Azure subscription with `Contributor` + `User Access Administrator` roles
- The following environment variables set in your shell:

| Variable | Description |
|---|---|
| `TRIPLY_KEY_R` | Triply API key |
| `REGISTRY_PASSWORD` | Container registry admin password |
| `REGISTRY_NAME` | Container registry name (without `.azurecr.io`) |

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

### Deploy

```bash
export TRIPLY_KEY_R=...
export REGISTRY_PASSWORD=...
export REGISTRY_NAME=...

./deploy.sh
```

The script prints the Application Gateway's public IP, the web URL, and the DNS nameservers when complete.

### DNS delegation

After the first deploy, Azure creates a DNS zone for your domain but you must tell your domain registrar to use Azure's nameservers. The deploy script prints four NS values like:

```
ns1-xx.azure-dns.com.
ns2-xx.azure-dns.net.
ns3-xx.azure-dns.org.
ns4-xx.azure-dns.info.
```

Log in to your domain registrar and replace the existing NS records with these four values. DNS propagation typically takes a few minutes but can take up to 48 hours.

Once propagated, the application is accessible at `http://<your-domain>`.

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

## Project structure

```
├── backend/                   # Main API service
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
├── unwrap_api/                # Graph unwrapping service
├── wrap_up_api/               # Graph wrapping service
├── docker-compose.yml
└── deploy.sh
```
