# A-Lock

A lock server for synchronizing concurrent AI agent access to shared resources.

---

## Problem

Running multiple AI agents against the same resources creates race conditions. One agent can modify a resource that a second agent has already read, causing the second agent to operate on stale context. This manifests across domains:

- **Storywriting** – an agent updates a character's persona while another writes dialogue for the old one.
- **Coding** – two agents edit the same file and produce conflicting changesets.
- **Business proposals** – financial figures are revised while another agent drafts a section that cites the old numbers.

## Solution

A-Lock implements a **resource-level lock system** accessible over HTTP (suitable as an MCP tool backend). Before reading and modifying a shared resource, an agent acquires an exclusive lock. Other agents that want the same resource poll until the lock is released.

This approach was chosen over alternatives because:

| Alternative | Reason discarded |
|---|---|
| Let agents self-verify (re-read and diff) | Wastes compute; does not guarantee consistency |
| Serialize all agents (global lock) | Defeats the purpose of parallelism |
| **Resource-level locks (chosen)** | Maximises parallelism while guaranteeing consistency per resource |

Atomicity is guaranteed at the database layer via PostgreSQL's `INSERT ... ON CONFLICT DO NOTHING` on a unique-constrained `resource_id` column — no two concurrent requests can both receive a successful lock for the same resource.

> **MVP scope:** This implementation intentionally omits crash recovery (deadlock from agent termination), circular dependency detection, cross-resource semantic grouping, authentication/authorization, and data-at-rest encryption. These are documented as future work.

---

## Architecture

The codebase follows **Domain-Driven Design**:

```
src/
├── domain/              # Business rules; no framework dependencies
│   ├── entities/        # Lock (aggregate root)
│   ├── value-objects/   # ResourceId, AgentId, LockToken
│   ├── repositories/    # ILockRepository (interface)
│   └── services/        # LockDomainService
├── application/         # Orchestration / use cases
│   └── use-cases/       # AcquireLock, ReleaseLock, GetLockStatus
├── infrastructure/      # Framework & I/O implementations
│   ├── config/          # Environment variable loading
│   └── database/        # PostgreSQL pool + repository implementation
└── interfaces/          # Delivery mechanism (HTTP)
    └── http/
        ├── controllers/
        ├── middleware/
        └── routes/
```

---

## API

All endpoints accept and return `application/json`.

### Acquire a lock

```
POST /locks
```

**Body**

```json
{ "resourceId": "story.md", "agentId": "agent-1" }
```

**Responses**

| Status | Meaning |
|--------|---------|
| `201` | Lock acquired. Body contains `lockToken` — **store this; you need it to release the lock**. |
| `400` | Missing `resourceId` or `agentId`. |
| `423` | Resource is already locked. Body contains the conflicting agent ID and acquisition time. |

### Release a lock

```
DELETE /locks/:lockToken
```

**Responses**

| Status | Meaning |
|--------|---------|
| `200` | Lock released successfully. |
| `400` | `lockToken` is not a valid UUID. |
| `404` | No active lock matches the token. |

### Query lock status

```
GET /locks/:resourceId/status
```

**Responses**

| Status | Body |
|--------|------|
| `200` | `{ "locked": false }` or `{ "locked": true, "agentId": "...", "acquiredAt": "..." }` |

### Health check

```
GET /health
```

Returns `{ "status": "ok" }` with HTTP 200.

---

## Usage

### Agent workflow

```
1. POST /locks   { resourceId, agentId }
   → 201  { lockToken, ... }   ← acquire succeeded, proceed
   → 423                       ← locked; wait and retry

2. ... read/modify the resource ...

3. DELETE /locks/:lockToken    ← always release, even on error
```

### Running with Docker Compose

```bash
cp .env.example .env
# Fill in DB_NAME, DB_USER, DB_PASSWORD in .env
docker compose up --build
```

The API is available at `http://localhost:3000`.

### Running locally

```bash
cp .env.example .env
# Start a local PostgreSQL instance and apply migrations:
psql -U <user> -d <db> -f migrations/001_create_locks_table.sql

npm install
npm run dev
```

### Running tests

**Unit tests** (no database required):

```bash
npm run test:unit
```

**Integration tests** (requires the staging database):

```bash
docker compose -f docker-compose.staging.yml up -d
# Wait for the container to be healthy, then:
DB_HOST=localhost DB_PORT=5433 DB_NAME=alock_staging \
  DB_USER=alock_staging_user DB_PASSWORD=staging_password \
  npm run test:integration
```

---

## Environment variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Port the HTTP server listens on | `3000` |
| `NODE_ENV` | Runtime environment | `development` |
| `DB_HOST` | PostgreSQL host | *(required)* |
| `DB_PORT` | PostgreSQL port | `5432` |
| `DB_NAME` | Database name | *(required)* |
| `DB_USER` | Database user | *(required)* |
| `DB_PASSWORD` | Database password | *(required)* |

Copy `.env.example` to `.env` and fill in the values.

---

## MCP (Model Context Protocol)

A-Lock exposes its three lock operations as MCP tools over the **Streamable HTTP transport** at `POST /mcp`. Any MCP-compatible client (Cursor, Claude Desktop, custom agents) can call these tools directly without going through the REST API.

### Connecting from Cursor

A `.cursor/mcp.json` is included in the repository. When the server is running locally, Cursor picks it up automatically:

```json
{
  "mcpServers": {
    "a-lock": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

Point `url` at your deployed URL (e.g. `https://your-app.vercel.app/mcp`) for production use.

### Available Tools

| Tool | Parameters | Description |
|------|-----------|-------------|
| `acquire_lock` | `resourceId: string`, `agentId: string` | Atomically acquire an exclusive lock. Returns the lock JSON including `lockToken` on success. If already locked, returns who holds it — the agent should poll `get_lock_status` and retry. |
| `release_lock` | `lockToken: string` (UUID) | Release a previously acquired lock. Returns the released lock JSON. Returns a tool error if the token is not found. |
| `get_lock_status` | `resourceId: string` | Query whether a resource is locked. Returns `{ locked: false }` or `{ locked: true, agentId, acquiredAt }`. |

### Stateless Design

Each request creates a fresh server + transport pair — no session state is stored between calls. This makes the endpoint horizontally scalable and compatible with serverless deployments.

---

## CI/CD

GitHub Actions runs three jobs on every push:

1. **Lint & Format** – ESLint + Prettier
2. **Unit Tests** – Mocha/Chai, no external services
3. **Integration Tests** – Mocha/Chai against a PostgreSQL service container

On pushes to `main`, a **Deploy** job publishes the compiled output to Vercel. Configure the following repository secrets:

| Secret | Description |
|--------|-------------|
| `VERCEL_TOKEN` | Vercel API token |
| `VERCEL_ORG_ID` | Vercel organisation ID |
| `VERCEL_PROJECT_ID` | Vercel project ID |

> The Vercel deployment hosts the Express API. The PostgreSQL database must be hosted separately (e.g. Neon, Supabase, or a managed cloud database) and its connection details supplied via Vercel's environment variable settings.

---

## License

MIT
