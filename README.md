# Malet Backend

Backend Application for the **Malet** platform, built with [NestJS](https://nestjs.com/).

## 🚀 Overview

This repository contains the server-side logic for the Malet platform. It is a robust, scalable backend handling user identities, financial wallets, task management (Taskiti), store sales, credit tracking, the Malet AI agent (BYOK providers, conversations, streaming runs and approvals), and integrations with external systems like Garzon.

The architecture follows **Domain-Driven Design (DDD)** principles, organizing the codebase into distinct Bounded Contexts to ensure maintainability and scalability.

## 🛠️ Tech Stack

*   **Runtime**: Node.js
*   **Framework**: NestJS (TypeScript)
*   **Database**: PostgreSQL
*   **ORM**: Prisma
*   **Caching & Pub/Sub**: Redis
*   **Real-Time**: Socket.io (WebSockets)
*   **File Storage**: AWS S3
*   **Authentication**: JWT & Passport
*   **Email**: Nodemailer (SMTP)

## 📂 Project Structure

The source code is structured around functional domains located in `src/context/`:

*   **`users`**: User management, profiles, authentication, and email verification.
*   **`wallet`**: Management of accounts, balances, and transactions.
*   **`shared-accounts`**: Shared accounts management.
*   **`sync`**: Generic entity sync engine (push/pull) for offline-first clients.
*   **`taskiti`**: Task app context: auth, tasks CRUD + offline sync, and analytics.
*   **`sales`**: Store notebook: products, payment methods, sales, receipts and QR invites, with a currency per store.
*   **`credit`**: Accounts receivable/payable with a monthly calendar and wallet settlement.
*   **`modules`**: Opt-in module activation per user (`user_modules`); the feature gate used by optional modules.
*   **`updater`**: Desktop app updater (manifest + release upload).
*   **`ai`**: Malet AI agent harness: multi-provider BYOK, tools, approvals, conversations, feedback and SSE runs. See `src/context/ai/README.md`.
*   **`garzon`**: Adapters for integration with the external "Garzon" system.

### 🗺️ Roadmap / planificados

Los siguientes dominios están previstos pero aún no tienen implementación en `src/context/`:

*   `communities`, `feed`, `messaging`, `onboarding`, `integrations`

## ⚙️ Prerequisites

Before running the project, ensure you have the following installed:

*   **Node.js** (v22, igual que la imagen Docker)
*   **npm** (or pnpm/yarn)
*   **PostgreSQL** (running locally or accessible via URL)
*   **Redis** (optional for dev, required for WebSocket scaling)

## 🔧 Installation

1.  **Clone the repository**:
    ```bash
    git clone <repository-url>
    cd malet-backend
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```

## 🔐 Configuration

1.  **Environment Variables**:
    Copy the example configuration file to create your local `.env` file:
    ```bash
    cp .env.example .env
    ```

2.  **Update `.env`**:
    Edit the `.env` file and provide values for the following key sections:
    *   **Database**: `DATABASE_URL` for PostgreSQL connection.
    *   **Redis**: `REDIS_HOST`, `REDIS_PORT`, etc.
    *   **AWS S3**: Credentials for file storage (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, etc.).
    *   **Security**: `JWT_SECRET` for token signing.
    *   **AI**: `TOKEN_ENCRYPTION_KEY` (32+ chars, encrypts BYOK keys) and the optional `AI_*` / provider fallback keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`). See `.env.example` and `src/context/ai/README.md`.

## 🗄️ Database Setup

Use Prisma to initialize your database schema:

```bash
# Generate Prisma Client (run this after every schema change)
npx prisma generate

# Run database migrations (development)
npx prisma migrate dev

# Apply pending migrations in production (the Docker image does this on start)
npx prisma migrate deploy
```

## ▶️ Running the Application

```bash
# Development mode
npm run start

# Watch mode (Auto-reload)
npm run start:dev

# Production build & run
npm run build
npm run start:prod
```

## 🧪 Testing

```bash
# Run unit tests
npm run test

# Run tests in watch mode
npm run test:watch

# Run end-to-end tests
npm run test:e2e
```

## 📚 Documentation & Resources

*   **Security Audit**: Refer to `.security-audit-report.md` for security details.
*   **API contracts** (Markdown, in the repository root):
    *   `taskiti-api-contract.md` — task app (auth, tasks, sync, analytics).
    *   `sales-api-contract.md` — store notebook (stores, products, payment methods, sales, reports, receipts, invites).
    *   `credit-api-contract.md` — accounts receivable/payable and calendar.
*   **Malet AI harness** (providers, endpoints, migrations and tests): `src/context/ai/README.md`.
*   **Wallet / shared accounts**: see `.api-usage-guide.md`.

## 📄 License

This project is proprietary and UNLICENSED.
