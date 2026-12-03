# PulseWire - Real-Time Notification System

A production-grade, embeddable real-time notification service built with **Node.js, TypeScript (strict mode), PostgreSQL, Server-Sent Events (SSE), React 19, and Docker Compose**.

---

## Key Capabilities

### Backend (`backend/`)
- **Real-Time SSE Stream (`GET /notifications/stream`)**: Persistent HTTP stream with 25s heartbeat keep-alives, per-user multi-tab fan-out, and `Last-Event-ID` missed-event replay on reconnect.
- **Trigger API (`POST /notify`)**: Protected by constant-time API key authentication (`X-API-Key` or `Authorization: Bearer`) using SHA-256 + `crypto.timingSafeEqual`.
- **PostgreSQL Persistence**: Stores notifications (`info`, `success`, `warning`, `error`), monotonic `seq` ordering, `JSONB` metadata, and read receipts (`is_read`, `read_at`) with a partial index for fast unread counts.
- **Cross-Tab State Sync**: Marking a single notification or all notifications as read broadcasts `notification:read` / `notification:read_all` events so all open tabs update immediately.
- **Strict Validation & Observability**: Zod request validation, typed error envelopes with `X-Request-Id`, `GET /health` DB + SSE telemetry, and graceful `SIGINT`/`SIGTERM` shutdown.

### Frontend (`frontend/src/sdk/` + `frontend/src/demo/`)
- **Embeddable React SDK (`src/sdk/`)**:
  - `<NotificationProvider />` & `useNotifications()` hook (initial hydration, SSE lifecycle, optimistic mark-as-read with rollback, deduplication).
  - `<NotificationBell />` with live stream indicator dot, animated unread badge (`99+` cap), and keyboard/click-outside accessible dropdown.
  - `<NotificationDropdown />` with **All / Unread** tabs, single & bulk mark-as-read, and relative timestamps.
  - `<NotificationToaster />` with smooth enter/exit animations, auto-dismiss progress bar, and pause-on-hover.
  - `<NotificationWidget />` drop-in wrapper with `pw-`-scoped CSS and `--pw-*` custom properties.
- **Interactive Demo Host (`src/demo/`)**: Trigger simulator, multi-tab launcher, user identity switcher, live SSE event log, and cURL snippet generator.

---

## System Design & Trade-Offs

### Architecture Overview

```mermaid
flowchart LR
  T1["Browser Tab 1 (React SDK)"] -->|SSE + REST| NX["Nginx Reverse Proxy (buffering off)"]
  T2["Browser Tab 2 (React SDK)"] -->|SSE + REST| NX
  SVC["Upstream Service"] -->|"POST /notify (X-API-Key)"| API["Node.js / Express API"]
  NX -->|"/api/*"| API
  API -->|"NotificationService"| REPO["PostgresNotificationRepository"]
  API -->|"NotificationBroadcaster"| SSE["SSEBroker (userId -> Clients)"]
  REPO <-->|"Parameterized SQL + Partial Index"| PG[("PostgreSQL 16")]
  SSE -.->|"Horizontal Scale Path"| REDIS[("Redis Pub/Sub")]
```

### Why SSE Instead of WebSockets?

| **Dimension** | Server-Sent Events (SSE) - **Chosen** | WebSockets |
| :--- | :--- | :--- |
| **Directionality** | Server → Client push (matches notification delivery); mutations use standard REST (`POST`/`PATCH`). | Full-duplex bidirectional (unnecessary overhead when client only acknowledges/reads via REST). |
| **Protocol & Proxies** | Plain HTTP/1.1 & HTTP/2; passes through corporate proxies, CDNs, and load balancers without `Upgrade` issues. | Requires `101 Switching Protocols` upgrade; more fragile behind strict L7 proxies. |
| **Reconnection & Replay** | Native browser `EventSource` auto-reconnects and sends `Last-Event-ID` automatically. | Must hand-roll reconnect backoff, heartbeat framing, and resume tokens. |
| **Memory & Complexity** | Lightweight HTTP response streams; zero WebSocket frame parser overhead. | Stateful framing + custom ping/pong + higher library footprint. |

**Trade-offs & Mitigations:**
1. **HTTP/1.1 6-connection browser limit per origin**: Mitigated by HTTP/2 multiplexing in production (over TLS, SSE streams share a single TCP connection). On local HTTP/1.1, keeping one stream per tab is well within limits; the backend also caps per-user connections (`MAX_CONNECTIONS_PER_USER=20`) to prevent socket leaks.
2. **Header customization on browser `EventSource`**: Native `EventSource` does not support custom `Authorization` headers; in production, browsers authenticate via `HttpOnly` session cookies or short-lived signed stream tokens.
3. **Single-node vs Multi-node fan-out**: `NotificationService` depends on the `NotificationBroadcaster` interface rather than `SSEBroker` directly. Scaling horizontally across multiple Node instances only requires swapping or wrapping `SSEBroker` with a **Redis Pub/Sub** adapter (`PUBLISH user:<id> <event>`) so any instance receiving `POST /notify` fans out to tabs connected to any other instance.

### Database Schema & Performance

- `seq BIGSERIAL`: Provides a strictly monotonic sequence per notification so `Last-Event-ID` reconnect replay (`WHERE user_id = $1 AND seq > $2 ORDER BY seq ASC`) never drops or duplicates events due to timestamp collisions.
- **Partial Index (`idx_notifications_user_unread`)**: Indexing `(user_id) WHERE is_read = FALSE` keeps `unreadCount` queries and `markAllAsRead` fast even as historical read notifications grow into millions of rows.

---

## Project Structure

```text
.
├── backend/
│   ├── src/
│   │   ├── config/          # Zod-validated environment configuration
│   │   ├── db/              # pg Pool & idempotent DDL migrations
│   │   ├── domain/          # Domain types & typed AppError hierarchy
│   │   ├── middleware/      # Constant-time API key auth, request context, error handler
│   │   ├── repositories/    # Repository interface + PostgreSQL implementation
│   │   ├── routes/          # Express routers (/notify, /notifications, /health)
│   │   ├── services/        # NotificationService & SSEBroker
│   │   ├── validation/      # Zod request/query/param schemas
│   │   ├── app.ts           # Express app factory (DI-friendly)
│   │   └── index.ts         # Composition root & graceful shutdown
│   ├── tests/               # Unit & pg-mem PostgreSQL + SSE integration tests
│   ├── Dockerfile
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── sdk/             # Embeddable React Notification SDK (zero host coupling)
│   │   ├── demo/            # Demo Host Playground
│   │   └── test/            # JSDOM + React Testing Library test suite
│   ├── Dockerfile
│   ├── nginx.conf           # SPA + SSE proxy (`proxy_buffering off`)
│   └── tsconfig.json
├── docker-compose.yml       # PostgreSQL 16 + Backend + Nginx Frontend
├── .env.example
└── package.json             # npm workspaces root
```

---

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
cp .env.example .env
docker compose up --build
```

- **Frontend Demo UI:** `http://localhost:3000`
- **Backend API:** `http://localhost:4000`
- **Health Check:** `http://localhost:4000/health`

To test **multi-tab broadcasting**, click **"Open 2nd Tab"** in the UI (or open `http://localhost:3000/?userId=user-1` in two browser windows) and trigger a notification. Both tabs receive the toast and badge update instantly, and marking read in one tab syncs the other.

### Option 2: Local Development (Node.js 22+ & PostgreSQL 16)

```bash
npm install
cp .env.example .env

# Start backend (auto-applies PostgreSQL schema on boot)
npm run dev --workspace=backend

# In another terminal, start frontend
npm run dev --workspace=frontend
```

---

## API Reference

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/notify` | API Key | Persist & broadcast notification (`{ userId, title, message, type, metadata? }`) |
| `GET` | `/notifications?userId=...` | None | Fetch recent notifications, `unreadCount`, and `totalCount` |
| `GET` | `/notifications/stream?userId=...` | None | Open SSE stream (supports `Last-Event-ID` header / `lastEventId` query) |
| `PATCH` | `/notifications/:id` | API Key | Update notification (`{ userId, title?, message?, type?, metadata? }`) and sync tabs |
| `PATCH` | `/notifications/:id/read` | None | Mark single notification as read (`{ userId }`) and sync tabs |
| `PATCH` | `/notifications/read-all` | None | Mark all unread notifications for `userId` as read and sync tabs |
| `DELETE` | `/notifications/:id?userId=...` | None | Delete single notification and sync tabs |
| `DELETE` | `/notifications?userId=...` | None | Clear all notifications for `userId` and sync tabs |
| `GET` | `/health` | None | PostgreSQL connectivity & active SSE connection metrics |

**Example Trigger Request:**

```bash
curl -X POST http://localhost:4000/notify \
  -H "Content-Type: application/json" \
  -H "X-API-Key: dev-secret-api-key-change-in-production" \
  -d '{
    "userId": "user-1",
    "title": "Deployment Complete",
    "message": "Release v2.4.0 is now live.",
    "type": "success"
  }'
```

---

## Embedding in Any React Application

Copy `frontend/src/sdk/` (or publish it as an internal package) and wrap your header or app root:

```tsx
import { NotificationWidget } from './sdk';

export function AppHeader({ currentUserId }: { currentUserId: string }) {
  return (
    <header>
      <NotificationWidget
        userId={currentUserId}
        apiBaseUrl="https://notify.example.com"
        toastDurationMs={5000}
      />
    </header>
  );
}
```

Or compose `<NotificationProvider>`, `<NotificationBell />`, `<NotificationToaster />`, and `useNotifications()` independently for custom layouts, and override `--pw-*` CSS variables to match your brand palette.

---

## Typechecking & Tests

```bash
# TypeScript strict mode check (backend + frontend)
npm run typecheck

# Run all 28 unit + integration tests (backend + frontend)
npm test
```

- **Backend tests (`backend/tests/`)**: Zod validation, constant-time API key auth, `SSEBroker` multi-tab fan-out & connection eviction, and full HTTP + SSE + `pg-mem` PostgreSQL integration tests (persistence, unread counts, user isolation, real-time update/delete sync, and `Last-Event-ID` replay).
- **Frontend tests (`frontend/src/test/`)**: `NotificationBell` badge & `99+` cap, dropdown keyboard/filter interactions, individual & bulk mark-as-read, real-time SSE toast rendering & dismissal, cross-tab update/read/delete sync, and API client error handling.
