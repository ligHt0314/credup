# CredUp

CredUp is an action-first credit-health improvement platform (V1 prototype) built with **Next.js + React + TypeScript + Tailwind CSS + Recharts** on the frontend and **Node.js + TypeScript + Express + Zod** on the backend, with a **PostgreSQL / Prisma** schema ready for database persistence.

**Core product loop:** `Diagnose → Simulate → Optimize → Track`

> **Important:** CredUp does not compute an official bureau score, predict exact score-point changes, execute payments, or guarantee credit-score improvement. All V1 personas use synthetic data.

## Quick Start (Local Demo)

```bash
# 1. Install workspace dependencies
npm install

# 2. Build shared types
npm run build --workspace=@credup/shared-types

# 3. Copy environment template (optional; defaults run in local memory mode)
cp .env.example .env

# 4. Run unit + API integration tests
npm test

# 5. Start API (port 4000) and Web (port 3000) in two terminals
npm run dev:api
npm run dev:web
```

### Optional: PostgreSQL (Local or Managed)

If you install PostgreSQL locally (e.g., Homebrew / Postgres.app) or connect a managed database (e.g., Neon, Supabase, Railway), set `DATABASE_URL` in `.env` and run:

```bash
npm run prisma:generate
npm run prisma:db:push
```

## Workspace Structure

```text
├── apps/
│   ├── api/                 # Node.js Express API + deterministic domain modules + Jest tests
│   └── web/                 # Next.js responsive UI (Overview, X-Ray, Simulator, Planner, Roadmap, Disputes, Settings/Data)
├── packages/
│   └── shared-types/        # Shared Zod validation schemas & TypeScript API contracts
├── fixtures/
│   ├── personas/            # Four synthetic Indian credit personas
│   └── reports/             # Sample importable JSON report
├── prisma/
│   └── schema.prisma        # Normalized PostgreSQL schema
└── .env.example
```

## Documentation Pack

| File | Purpose |
|---|---|
| [Product_Report.md](./Product_Report.md) | Full product concept, problem, users, modules, metrics, risks and implementation approach |
| [PRD.md](./PRD.md) | Product requirements, user stories, acceptance criteria and scope |
| [Architecture.md](./Architecture.md) | Node.js system architecture, services, API design and data model |
| [Rules.md](./Rules.md) | Deterministic diagnosis, simulation, optimizer and dispute rules |
| [Phases.md](./Phases.md) | Development phases, deliverables and acceptance criteria |
| [Design.md](./Design.md) | UX structure, screens, interaction rules and design system |
| [Memory.md](./Memory.md) | Stable project decisions and context for future development sessions |

## Verification Commands

- `npm test` — Runs unit and API integration test suites in `apps/api`
- `npm run typecheck` — Typechecks `shared-types`, `api`, and `web`
- `npm run build` — Compiles all workspaces including the production Next.js build
