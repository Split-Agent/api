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
├── app.ts
├── server.ts
├── core/
│   ├── message.types.ts    # Common message interface
│   ├── message.service.ts  # Business logic
│   └── adapters.ts         # Adapter registry
├── modules/
│   ├── health/
│   ├── webhook/            # Generic webhook handler
│   └── telegram/
│       └── telegram.adapter.ts
└── shared/
    └── general.ts
```
