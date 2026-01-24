# Split Agent API

Payment splitting agent that helps groups manage shared expenses.

## Channels

| Channel | Status |
|---------|--------|
| Telegram | Primary |
| WhatsApp | Soon |
| Email | Soon |

## Requirements

- Node.js 18+

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

Server runs at `http://localhost:3000`

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build for production |
| `npm start` | Run production build |

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Health check |
| GET | `/docs` | API Documentation (Scalar) |
| POST | `/webhook/:provider` | Receive webhooks (telegram, whatsapp, email) |
| POST | `/auth/login` | User login |
| POST | `/auth/register` | User registration |
| POST | `/auth/logout` | User logout |
| GET | `/users` | List users |
| GET | `/users/:id` | Get user by id |
| PUT | `/users/:id` | Update user |
| DELETE | `/users/:id` | Delete user |
| GET | `/dashboard/summary` | Dashboard summary |
| GET | `/dashboard/stats` | Dashboard stats |

## Architecture

```
POST /webhook/telegram  →  Telegram Adapter  →  MessageService
POST /webhook/whatsapp  →  WhatsApp Adapter  →  MessageService
POST /webhook/email     →  Email Adapter     →  MessageService
```

All providers use the same `MessageService` for business logic.

## Project Structure

```
src/
├── app.ts                 # Fastify setup and route registration
├── server.ts              # Entry point
├── core/                  # Core business logic (provider-agnostic)
├── modules/               # Feature modules
└── shared/                # Shared utilities
```

## Folder Responsibilities

### `src/core/`

Core business logic that is **provider-agnostic**. This code should work regardless of whether the message comes from Telegram, WhatsApp, or Email.

| File | Responsibility |
|------|----------------|
| `message.types.ts` | Common interfaces (`IncomingMessage`, `OutgoingMessage`, `Provider`) |
| `message.service.ts` | Main business logic for processing messages |
| `adapters.ts` | Registry to map providers to their adapters |

### `src/modules/`

Each module is a self-contained feature with its own routes and controllers.

| Module | Responsibility |
|--------|----------------|
| `health/` | Health check endpoint |
| `webhook/` | Generic webhook receiver (routes to correct adapter) |
| `telegram/` | Telegram-specific adapter (converts Telegram payload → `IncomingMessage`) |
| `auth/` | Authentication (login, register, logout) |
| `user/` | User CRUD operations |
| `dashboard/` | Dashboard data and statistics |

### `src/shared/`

Shared utilities used across modules.

| File | Responsibility |
|------|----------------|
| `general.ts` | General helper functions (e.g., `CalculateTimeBetweenDates`) |

## Adding a New Provider

1. Create `src/modules/{provider}/{provider}.adapter.ts`
2. Implement the adapter function that converts provider payload to `IncomingMessage`
3. Call `registerAdapter('{provider}', parse)` at the end
4. Import the adapter in `src/app.ts`

Example:
```typescript
// src/modules/whatsapp/whatsapp.adapter.ts
import { IncomingMessage } from '../../core/message.types.js'
import { registerAdapter } from '../../core/adapters.js'

function parse(payload: unknown): IncomingMessage | null {
  // Convert WhatsApp payload to IncomingMessage
}

registerAdapter('whatsapp', parse)
```

## Adding a New Module

1. Create folder `src/modules/{module}/`
2. Create `{module}.controller.ts` with your handlers
3. Create `{module}.routes.ts` to register routes
4. Import and register in `src/app.ts`

```typescript
// app.ts
import { myRoutes } from './modules/my/my.routes.js'
await app.register(myRoutes, { prefix: '/my' })
```
