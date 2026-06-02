# Norm Editor

The Norm Editor is a web application that allows users to create interpretations of sources of norms in FLINT in a user-friendly and interactive way. It is built with [Vue.js](https://vuejs.org/) and [Quasar](https://quasar.dev/) (SSR mode), backed by several specialised API services.

---

## Architecture

```
Browser
   │
   ▼
nginx  (:80)
   ├── /api/process_graph    → unwrap-api
   ├── /api/predict          → nlp-api
   ├── /api/process_and_save → wrap-up-api
   ├── /api/*                → backend
   └── /*                    → web (Quasar SSR)
```

| Service | Description | Port |
|---|---|---|
| `nginx` | Reverse proxy / entry point | 80 |
| `web` | Quasar SSR frontend | 8080 (internal) |
| `backend` | Main API | 3000 |
| `nlp-api` | NLP processing | 8081 |
| `unwrap-api` | Graph unwrapping | 5001 |
| `wrap-up-api` | Graph wrapping | 5002 |

All API routing is handled by nginx. The Quasar SSR server is not exposed directly.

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

The application is deployed to **Azure Container Apps** using Bicep infrastructure-as-code.

### Architecture on Azure

- **Container Apps Environment** — shared network for all services
- **nginx + web** — run as a two-container pod in the `web` Container App; nginx handles routing and is the only externally exposed service
- **backend, nlp-api, unwrap-api, wrap-up-api** — internal Container Apps, not reachable from the internet
- **Azure Container Registry** — stores all Docker images
- **Key Vault** — stores registry credentials
- **Log Analytics Workspace** — centralised logging for all services

### Prerequisites

- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli) (`az`) — logged in with `az login`
- An Azure subscription with `Contributor` + `User Access Administrator` roles
- An Azure Container Registry with images already pushed
- The following environment variables set in your shell:

| Variable | Description |
|---|---|
| `TRIPLY_KEY_R` | Triply API key |
| `REGISTRY_PASSWORD` | Container registry admin password |
| `REGISTRY_NAME` | Container registry name (without `.azurecr.io`) |

### Configuration

Non-secret deployment parameters live in `infra/main.parameters.json`:

| Parameter | Default | Description |
|---|---|---|
| `location` | `westeurope` | Azure region |
| `name` | — | Application name, used as a prefix for all resources |
| `resourceGroupName` | — | Resource group suffix (`{name}-{suffix}`) |

The `deploy.sh` script also reads the following optional environment variables:

| Variable | Default | Description |
|---|---|---|
| `IMAGE_TAG` | Current git commit hash | Docker image tag to deploy |
| `APP_NAME` | Value of `name` parameter | Overrides the application name |
| `RESOURCE_GROUP` | `{APP_NAME}-{suffix}` | Overrides the full resource group name |
| `LOCATION` | `westeurope` | Overrides the Azure region |
| `TEMPLATE_FILE` | `infra/main.bicep` | Path to the Bicep template |
| `PARAMETERS_FILE` | `infra/main.parameters.json` | Path to the parameters file |

### Deploy

```bash
export TRIPLY_KEY_R=...
export REGISTRY_PASSWORD=...
export REGISTRY_NAME=...

./deploy.sh
```

The script will print the public URL of the `web` Container App when complete.

### Deploy a specific version

Images are expected to be tagged with the git commit hash. The deploy script defaults to the current commit:

```bash
# Deploy current commit (default)
./deploy.sh

# Deploy a specific commit
IMAGE_TAG=a3f9c21 ./deploy.sh

# Deploy a release tag
IMAGE_TAG=v1.2.0 ./deploy.sh

# Deploy latest
IMAGE_TAG=latest ./deploy.sh
```

### What gets deployed

Running `./deploy.sh` is idempotent — re-running it updates existing resources in place:

1. Creates the resource group if it does not exist
2. Deploys or updates:
   - Managed identity for registry pulls
   - Key Vault with registry credentials
   - Log Analytics Workspace
   - Container Apps Environment
   - `unwrap-api`, `wrap-up-api`, `nlp-api`, `backend` — internal only
   - `web` — external, with nginx sidecar routing traffic to all services

### Nginx routing

API routing is configured in two files that must be kept in sync:

| File | Used by |
|---|---|
| `nginx/default.conf` | Docker Compose — volume-mounted at runtime |
| `nginx/aca.conf` | Azure Container Apps — baked into `interpretation-editor-nginx` image |

`aca.conf` uses Azure's internal DNS resolver (`168.63.129.16`) and variable-based upstream names to ensure ACA service names resolve correctly at request time. `default.conf` uses Docker Compose service names with explicit ports.

If you add a new API route, update both files and rebuild the nginx image before deploying.

### Building and pushing the nginx image

The nginx image must be built and pushed to the registry whenever `nginx/aca.conf` changes:

```bash
docker build -t <registry>/interpretation-editor-nginx:<tag> ./nginx
docker push <registry>/interpretation-editor-nginx:<tag>
```

---

## Project structure

```
├── backend/          # Main API service
├── gui/              # Quasar SSR frontend
│   └── src-ssr/
│       └── middlewares/
│           └── api.js  # No-op — routing is handled by nginx
├── infra/            # Azure Bicep templates
│   ├── main.bicep
│   ├── main.parameters.json
│   └── resources.bicep
├── nginx/
│   └── default.conf  # nginx config for local development
├── nlp_api/          # NLP processing service
├── unwrap_api/       # Graph unwrapping service
├── wrap_up_api/      # Graph wrapping service
├── docker-compose.yml
└── deploy.sh
```
