# AzureDiagarm · Microsoft cloud architecture diagram builder

Sketch a Microsoft cloud architecture, review its design and estimated cost, then export an editable diagram for the next design review. Start with a blank canvas, an infrastructure template, or a plain-language brief.

[![CI](https://github.com/yang-jiayi/AzureDiagarm/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yang-jiayi/AzureDiagarm/actions/workflows/ci.yml)
[![Static code analysis](https://github.com/yang-jiayi/AzureDiagarm/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/yang-jiayi/AzureDiagarm/actions/workflows/codeql.yml)

**[Open the hosted editor](https://azurediagarm.mssql.biz)** (authorized users) · **[Run locally](#getting-started)** · **[Try an example template](demo-templates/README.md)**

## Contents

[What you can do](#what-you-can-do) · [Getting started](#getting-started) · [AI model policy](#ai-model-policy) · [Production deployment](#production-deployment) · [Contributing and license](#contributing-and-license)

## What you can do

| Task | In the editor |
| --- | --- |
| Sketch a system | Drag official Azure, Entra, Fabric, Power Platform, and Dynamics 365 icons onto the canvas. Connect services, group them into boundaries, and save an editable JSON diagram. |
| Start from existing infrastructure | Import ARM JSON, Bicep, Terraform HCL, or Terraform state. Compare the canvas with the imported baseline, or use [delegated Azure import](DOCS/IMPORT-FROM-AZURE-ONBOARDING.md) to read resources your account can access. |
| Generate a design | Use a prompt or an architecture image to draft a topology. For a whiteboard-style presentation, choose **Blueprint** (beta); choose **Both** for a topology and a blueprint PNG. Review proposed chat edits before applying them. |
| Review a proposal | Check findings against the [Azure Well-Architected Framework](DOCS/WAF-SCORING-FAQ.md), compare regional monthly cost estimates, and review Bicep or Terraform starter templates. |
| Share the right artifact | Export PNG or SVG for a document, PowerPoint, Visio, or draw.io for editing, or [animate a workflow](DOCS/workflow-animation.md) to explain how the components interact. |

> [!NOTE]
> A diagram review does not audit a running environment. Costs are estimates, not quotes; generated templates and deployment guides need an architect's review before use.

For an agent or IDE rather than a browser, see the [Model Context Protocol (MCP) tool reference](mcp-server/TOOLS.md). It covers the service catalog, design validation, pricing, rendering, and template generation.

<details>
<summary>Ignite 2026 product icons and attribution</summary>

The checked-in manifests distinguish source artwork from palette entries:

| Inventory | Count and scope |
| --- | --- |
| [Azure V25](Azure_Public_Service_Icons/manifest.json) | 721 official SVGs |
| [Fabric](Azure_Public_Service_Icons/fabric-manifest.json) | 117 palette entries, including 88 current official architecture families |
| [Entra](Azure_Public_Service_Icons/entra-manifest.json) | 14 source SVGs mapped to existing artwork, variants, or 2 newly added icons |
| [Microsoft product catalog](Azure_Public_Service_Icons/microsoft-product-manifest.json) | 229 entries: 205 Microsoft 365 architecture symbols, 16 Dynamics 365 icons, and 8 Power Platform icons |
| [Ignite concept symbols](Azure_Public_Service_Icons/ignite-manifest.json) | 4 locally authored, unofficial IQ symbols |

These are inventory counts, not a sum of distinct services or product logos; reused artwork and legacy symbols are retained for saved diagrams.

The palette includes **Fabric Apps**, **Foundry IQ**, **Azure HorizonDB**, and **Fabric HorizonDB**. Fabric Apps reuses its official Fabric icon; Foundry IQ and Azure HorizonDB use official Azure icons. Fabric HorizonDB uses a **generic PostgreSQL symbol**, not a HorizonDB product logo.

**Microsoft IQ, Work IQ, Fabric IQ, and Web IQ** use locally made generic concept symbols, each marked **Unofficial** in the palette. They are not Microsoft product logos; the Ignite announcement provided product names, not an icon license. No IQ product-page marketing imagery is redistributed.

Microsoft icon artwork is not covered by this repository's MIT license. Use each icon set only under its own terms. See the [icon licensing guide](Azure_Public_Service_Icons/ICON-LICENSING.md) and [Ignite 2026 icon review](Azure_Public_Service_Icons/IGNITE-2026-ICON-REVIEW-ja.md).

</details>

<a name="-getting-started"></a>

## Getting started

**For the hosted editor:** open [azurediagarm.mssql.biz](https://azurediagarm.mssql.biz) and sign in with your authorized Microsoft Entra account. Ask the application administrator for access; cloning this repository does not grant it.

**For a local canvas:** install **Node.js 26** and npm, then run:

```sh
git clone https://github.com/yang-jiayi/AzureDiagarm.git
cd AzureDiagarm
npm ci
npm run dev
```

Open `http://localhost:3000` (or the URL Vite prints). Drag two services from the palette, connect them, and export the diagram as JSON. This path needs no Azure account or model deployment. Vite alone does **not** start the API for AI or cloud storage.

Node 26 matches the application and MCP container images. The [GitHub CI workflow](.github/workflows/ci.yml) currently validates the project with Node 22.

### Configure the local API

To run the API alongside the editor, stop the standalone Vite process and run `bash scripts/dev-all.sh` from a Bash environment. The [launcher](scripts/dev-all.sh) starts Vite on port `3000` and the Node API on `3001`. For local work without Azure, use `bash scripts/dev-all.sh --skip-az-check`; this skips the CLI login check, not authentication for cloud services.

<details>
<summary>Enable managed AI for local development</summary>

Use an Azure OpenAI account with both approved model deployments, and sign in to Azure CLI with an identity allowed to call them. Put the endpoint and your **deployment aliases** in an untracked `.env` at the repository root before starting the launcher. For example:

```dotenv
VITE_AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
VITE_AZURE_OPENAI_DEPLOYMENT_GPT62SOL=gpt-6.2-sol
VITE_AZURE_OPENAI_DEPLOYMENT_GPT62ASTRA=gpt-6.2-astra
```

The launcher maps those public settings to the server's `AZURE_OPENAI_*` variables and builds `AZURE_OPENAI_ALLOWED_DEPLOYMENTS` from the two aliases. If you set the server values explicitly, they must agree. The browser reads `VITE_*` at build time; never put credentials there or in Docker build arguments. See the [configuration example](.env.example) for optional services.

</details>

### Docker deployment (local only)

<details>
<summary>Run the editor and API together without cloud credentials</summary>

```sh
docker build -t azurediagarm-local .
docker run --rm -p 127.0.0.1:8080:80 \
  -e APP_DEPLOYMENT_MODE=local \
  -e ACCESS_CONTROL_ENABLED=false \
  -e AI_BUDGET_STORE=memory \
  azurediagarm-local
```

Open `http://127.0.0.1:8080`. This recipe enables manual editing, not managed AI. It deliberately opts out of the image's public-mode protections: keep the loopback binding and never expose this container as a public service.

</details>

<details>
<summary>Current development stack</summary>

| Area | Declared major versions |
| --- | --- |
| [Editor and build tooling](package.json) | React 19, React Flow 11, Vite 8, `@vitejs/plugin-react` 6, `lucide-react` 1, TypeScript 7 |
| [Application API](server/package.json) | Express 5; Node 26 container runtime |
| [MCP server](mcp-server/package.json) | TypeScript 7, Zod 4, MCP SDK 1; Node 26 container runtime |
| [Linting](package.json) | ESLint 10 and React Hooks plugin 7 |

Package manifests declare the supported ranges; the corresponding lockfiles pin the installed versions. The editor and `NEW-WEB-APP` use [side-by-side TypeScript versions](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0): `@typescript/compiler-v7` supplies `tsc` 7, while `typescript` supplies the 6.x API for ESLint and tooling. The compiler alias avoids the optional `@typescript/native` peer used by `typescript-eslint`.

</details>

## AI model policy

The hosted app uses Azure OpenAI's Responses API. **GPT-6.2 Sol** (`gpt-6.2-sol`) is the default; **GPT-6.2 Astra** (`gpt-6.2-astra`) is also available. Choose a model and effort globally or override them for generation, validation, deployment guidance, and blueprints.

| Reasoning effort (both managed models) | Maximum output tokens per request |
| --- | ---: |
| `low` (default), `medium`, `high`, `xhigh` | 32,000 |
| `max` | 64,000 |

These ceilings include internal reasoning as well as visible output. A higher ceiling is not a guarantee of completion. See [managed reasoning settings](DOCS/MANAGED-MODEL-REASONING.md).

Generation runs as an [asynchronous job](DOCS/ASYNC-AI-JOBS.md), so the browser need not keep a single HTTP request open:

```mermaid
sequenceDiagram
    participant Editor
    participant API as Application API
    participant Model as Azure OpenAI
    Editor->>API: Submit generation request
    API-->>Editor: Accepted with job ID
    API->>Model: Run with selected effort
    loop While the job is active
        Editor->>API: Check job status
        API-->>Editor: Current state
    end
    Model-->>API: Output or error
    Editor->>API: Retrieve result
    API-->>Editor: Completed output or failure
```

> [!TIP]
> Keep the generation view open. Closing it requests cancellation. A status check does not submit a second generation request.

### Recover a topology preview without another AI request

Topology generation, including the topology part of **Both** mode, prepares the selected layout adapter before submitting AI work; ELK also starts its same-origin worker first. Missing layout assets are reported before inference, without automatically reloading and discarding your edits.

If generation succeeds in **Topology** mode but its preview fails, keep the dialog and original brief open. **Retry preview (no AI request)** reuses the retained result without overwriting newer canvas edits. To recover after a release makes old layout files unavailable:

1. Choose **Download generated topology** to save `generated-topology.json`.
2. Save your current diagram before reloading the application.
3. Use **Open JSON** to load the downloaded topology and review it with **zero additional inference**.

Changing the brief starts new generation. Closing the dialog or reloading loses an undownloaded in-memory result; the downloaded file can contain private architecture details. Older clients without this feature cannot recover results they already discarded. See [layout readiness and recovery](DOCS/ASYNC-AI-JOBS.md#layout-readiness-and-recovery).

### Bring your own AI

**Bring your own AI (BYO)** is off in the hosted release. On a separately administered installation, an administrator can opt in with the server setting `ALLOW_BYO_AI_ENDPOINTS=true`. Users then explicitly select a verified Azure OpenAI or official OpenAI connection. Keys are not saved, and a failed BYO connection never falls back to the app's managed identity. See [BYO policy and setup](DOCS/BYO-AI-CONNECTIONS.md).

## Production deployment

The hosted site runs on Azure Container Apps (`azurediagarm-app` in `AzureDiagarm_rg`). Front Door is the public entry point; clients cannot use the Container Apps origin to bypass the web application firewall.

```mermaid
flowchart TD
    User["Browser"] --> Edge["Azure Front Door + WAF"]
    Edge --> Auth["Container Apps: Entra Easy Auth"]
    Auth --> Gateway["Nginx + app access check"]
    Gateway --> UI["React editor"]
    Gateway --> API["Node API"]
    Gateway --> MCP["MCP server"]
    API --> AI["Azure OpenAI"]
    API --> Store["Azure Storage: diagrams, jobs, budgets"]
```

Ordinary access comes from the `AzureDiagarm.User` app role assigned to the `AzureDiagarmUsers` Entra group, or from the existing application email allowlist. Only the separately configured administrator account has in-app admin rights. The hosted API uses managed identity and enforces shared budgets across replicas. See [access and authentication](DOCS/APP-ACCESS-AND-AUTH.md) and [server security controls](server/SECURITY.md).

> [!IMPORTANT]
> Merging a reviewed change into `main` starts the [protected release workflow](.github/workflows/azurediagarm-sync-deploy.yml). Deployment is gated by required reviewer approval in the GitHub `production` environment. Manual dispatch on `main` is for **upstream synchronization only**, not an ordinary release or rollback. Do not use `azd` or local deployment scripts as substitutes.

The workflow checks the target, current `main` commit, and managed model identities before updating the Container Apps revision. Use the [production runbook](deployment/azurediagarm/README.md) for prerequisites, verification, and safe retries.
If `main` advances while a release awaits approval, that superseded release skips deployment; approve the newer validated release instead.

## Contributing and license

AzureDiagarm is the production-hardened fork of [Azure Architecture Diagram Builder](https://github.com/Arturo-Quiroga-MSFT/azure-architecture-diagram-builder), created by **Arturo Quiroga**. The [upstream baseline](.github/upstream-baseline.json) records the source revision. **Swarm Data SE, Jiayi Yang** maintains this fork and its production customizations. See [contributing](CONTRIBUTING.md) for changes and the [security policy](SECURITY.md) to report a vulnerability privately.

The project code retains the upstream [MIT License](LICENSE). Third-party components and icon assets have their own terms; in particular, the Microsoft Azure architecture icons are **not** covered by the repository's MIT license. See [third-party notices](NOTICE) and [Microsoft's trademark guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks).
