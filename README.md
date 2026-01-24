# Split Agent API

API built with Fastify and TypeScript.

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

## Project Structure

```
src/
├── app.ts              # Fastify app setup
├── server.ts           # Entry point
├── modules/            # Feature modules
│   └── health/         # Health check module
└── shared/             # Shared utilities
    └── general.ts      # General helpers
```
