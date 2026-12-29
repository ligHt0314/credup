# CredUp — Architecture

> **Version:** 1.0  
> **Architecture style:** Modular monolith  
> **Frontend:** Next.js / React / TypeScript  
> **Backend:** Node.js / TypeScript / Express  
> **Database:** PostgreSQL  
> **ORM:** Prisma

## 1. Architecture Goals

- Keep the product straightforward to build and demonstrate.
- Isolate calculation logic from routes and persistence.
- Make the Credit X-Ray and optimizer deterministic and independently testable.
- Support synthetic demo data and validated manual/JSON input.
- Avoid a premature microservices architecture.
- Make future authorized bureau integration possible without requiring it in V1.

## 2. High-Level System Context

```mermaid
flowchart LR
    U[User / Interview Demo] --> FE[Next.js Frontend]
    FE --> API[Node.js Express API]
    API --> CORE[Domain Services]
    CORE --> DB[(PostgreSQL)]
    API --> PH[PostHog / Local Event Log]
    API -. optional .-> LLM[LLM Explanation Adapter]
    FIX[Versioned Synthetic Personas] --> API
```

The frontend never computes authoritative financial allocations on its own. It may display values and provide responsive previews, but the backend domain services return the persisted simulation and optimization result used by the product.

## 3. Technology Decisions

| Layer | Technology | Reason |
|---|---|---|
| Web app | Next.js + React + TypeScript | Component-based responsive product UI |
| UI styling | Tailwind CSS | Consistent design tokens and fast iteration |
| Charts | Recharts | Utilization and progress visualization |
| API | Node.js + Express + TypeScript | Simple HTTP layer with a typed service core |
| Request validation | Zod | Runtime validation for JSON and API inputs |
| Database | PostgreSQL | Relational persistence and constraints |
| ORM | Prisma | Typed database access and migrations |
| Logging | Pino | Structured server logs with redaction |
| Tests | Jest | Unit and integration tests |
| Product analytics | PostHog, optional local adapter | Event funnels and adoption metrics |
| AI | LLM provider adapter, optional | Plain-language explanations only |

Java and Spring Boot are explicitly not used in this architecture.

## 4. Backend Design

Use a modular monolith with four domain modules and shared infrastructure.

### 4.1 Credit X-Ray Module

Responsibilities:
- Parse normalized report data.
- Calculate observable profile metrics.
- Apply configurable diagnostic rules.
- Detect data anomalies and potential duplicates.
- Produce evidence-linked findings and actions.

Primary service: `CreditXRayService`.

### 4.2 What-If Module

Responsibilities:
- Accept a baseline credit profile and simulated actions.
- Clone the baseline state.
- Apply actions to the clone.
- Recalculate balances, available credit, account counts and utilization.
- Return exact before/after comparisons and qualitative cautions.

Primary service: `WhatIfSimulationService`.

### 4.3 Paydown Optimizer Module

Responsibilities:
- Validate user budget and card data.
- Reserve minimum dues due during the planning period.
- Return an insufficient-budget state when required.
- Run water-filling, debt-avalanche and hybrid strategies.
- Explain every allocation and show any unallocated remainder.

Primary service: `PaydownOptimizerService`.

### 4.4 Roadmap and Dispute Module

Responsibilities:
- Map findings to roadmap actions.
- Persist action statuses and due dates.
- Generate editable dispute drafts.
- Track complaint submission date, acknowledgement and status.
- Calculate elapsed calendar days and display regulatory process information.

Primary service: `RoadmapAndDisputeService`.

### 4.5 Analytics Module

Responsibilities:
- Capture allowlisted events.
- Remove or reject prohibited event properties.
- Support PostHog or a local logger adapter.
- Calculate application-level demo metrics such as action completion rate.

Primary service: `AnalyticsService`.

## 5. Suggested Repository Structure

```text
credup/
├── apps/
│   ├── web/                         # Next.js frontend
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── styles/
│   └── api/                         # Node.js Express backend
│       └── src/
│           ├── app.ts
│           ├── server.ts
│           ├── config/
│           ├── middleware/
│           ├── modules/
│           │   ├── credit-xray/
│           │   ├── simulation/
│           │   ├── optimizer/
│           │   ├── roadmap/
│           │   ├── disputes/
│           │   └── analytics/
│           ├── shared/
│           │   ├── errors/
│           │   ├── types/
│           │   ├── money/
│           │   └── validation/
│           └── tests/
├── packages/
│   └── shared-types/                # Shared API/domain types where practical
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── fixtures/
│   ├── personas/
│   └── reports/
├── docs/
│   ├── PRD.md
│   ├── Architecture.md
│   ├── Rules.md
│   ├── Phases.md
│   ├── Design.md
│   └── Memory.md
├── .env.example
├── package.json
└── README.md
```

The exact folder layout can be adjusted, but domain logic must remain separated from HTTP routing and UI presentation.

## 6. API Design

Base path: `/api/v1`.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness/readiness check |
| `GET` | `/personas` | List synthetic personas |
| `POST` | `/demo/personas/:personaId/load` | Load a demo profile |
| `POST` | `/reports/import/json` | Validate and import normalized JSON |
| `GET` | `/reports/current` | Retrieve active report/profile |
| `POST` | `/reports/:reportId/analyze` | Run Credit X-Ray |
| `POST` | `/simulations` | Run what-if simulation |
| `POST` | `/optimizers/paydown` | Generate repayment allocation strategies |
| `GET` | `/roadmaps/current` | Retrieve current roadmap |
| `PATCH` | `/actions/:actionId/status` | Update action status |
| `POST` | `/reminders` | Create an in-app reminder |
| `POST` | `/disputes/drafts` | Generate an editable dispute draft |
| `POST` | `/disputes` | Record an actually submitted complaint |
| `PATCH` | `/disputes/:disputeId` | Update recorded complaint status |
| `GET` | `/analytics/summary` | Retrieve privacy-safe product metrics |

All POST/PATCH endpoints validate payloads with Zod. Routes return a consistent response envelope and structured error codes.

### Response envelope

```json
{
  "data": {},
  "meta": {
    "requestId": "req_demo_123"
  }
}
```

### Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The supplied credit limit must be greater than zero.",
    "fieldErrors": {
      "creditLimit": ["Must be greater than zero"]
    }
  },
  "meta": {
    "requestId": "req_demo_123"
  }
}
```

## 7. Core Data Model

The schema is intentionally normalized. All demo data is synthetic.

### User / DemoSession
- `id`
- `displayName` (demo alias only)
- `createdAt`
- `mode` (`DEMO`, `MANUAL`)

### CreditReport
- `id`
- `userId`
- `sourceType` (`SYNTHETIC`, `MANUAL`, `AUTHORIZED_IMPORT`)
- `reportedScore` nullable
- `scoreProvider` nullable
- `reportDate` nullable
- `importedAt`
- `rawPayloadHash` nullable
- `schemaVersion`

Do not store the raw report payload longer than needed. Persist normalized, necessary fields only for V1.

### CreditAccount
- `id`
- `reportId`
- `accountType`
- `lenderLabel`
- `maskedAccountReference`
- `accountStatus`
- `openedAt` nullable
- `closedAt` nullable
- `creditLimit` nullable
- `currentBalance`
- `minimumDue` nullable
- `dueDate` nullable
- `apr` nullable
- `paymentStatus`
- `dpdHistory` JSON/normalized child records, if supplied

### CreditEnquiry
- `id`
- `reportId`
- `enquiryDate`
- `enquiryType` nullable
- `lenderLabel` nullable

### CreditFinding
- `id`
- `reportId`
- `factor`
- `severity`
- `ruleCode`
- `evidenceReference`
- `explanation`
- `createdAt`

### Simulation
- `id`
- `userId`
- `reportId`
- `actionPayload` JSON
- `beforeMetrics` JSON
- `afterMetrics` JSON
- `warnings` JSON
- `createdAt`

### PaydownPlan
- `id`
- `userId`
- `reportId`
- `availableBudget`
- `minimumDueReserve`
- `discretionaryBudget`
- `strategy`
- `status`
- `allocations` JSON
- `assumptions` JSON
- `createdAt`

### RoadmapAction
- `id`
- `userId`
- `findingId` nullable
- `title`
- `description`
- `priority`
- `status`
- `targetDate` nullable
- `completedAt` nullable
- `verifiedAt` nullable

### Dispute
- `id`
- `userId`
- `reportId`
- `findingId` nullable
- `institutionType` (`CI`, `CIC`, `UNKNOWN`)
- `submittedAt` nullable
- `acknowledgementReference` nullable
- `status`
- `lastUpdatedAt` nullable
- `notes`

A dispute draft is a separate record or draft state and must not be treated as submitted.

## 8. Core Data Flow

### Diagnosis flow

```mermaid
sequenceDiagram
    actor User
    participant Web
    participant API
    participant XRay as CreditXRayService
    participant DB as PostgreSQL
    User->>Web: Select persona / import JSON
    Web->>API: POST report input
    API->>API: Validate with Zod
    API->>DB: Save normalized report
    User->>Web: Open Credit X-Ray
    Web->>API: POST analyze
    API->>XRay: Analyze normalized report
    XRay-->>API: Findings + metrics + actions
    API->>DB: Persist diagnosis
    API-->>Web: Diagnosis result
    Web-->>User: Show evidence-linked findings
```

### Optimizer flow

```mermaid
sequenceDiagram
    actor User
    participant Web
    participant API
    participant Opt as PaydownOptimizerService
    User->>Web: Enter budget and choose strategy
    Web->>API: POST /optimizers/paydown
    API->>Opt: Validate + reserve minimum dues
    alt Budget insufficient
        Opt-->>API: INSUFFICIENT_BUDGET
    else Budget sufficient
        Opt->>Opt: Allocate discretionary budget
        Opt-->>API: Allocations + explanation
    end
    API-->>Web: Result and assumptions
    Web-->>User: Compare plans
```

## 9. Security and Privacy Architecture

- Use synthetic personas by default.
- Never request bureau passwords or OTPs.
- Do not collect PAN/Aadhaar in V1.
- Mask account identifiers in UI and persistence.
- Use HTTPS in deployed environments.
- Keep secrets in environment variables or a managed secret store.
- Hash passwords with a modern password hashing function if local authentication is implemented.
- Use secure, HTTP-only, same-site cookies or a documented token strategy.
- Enforce server-side authorization for user-owned records.
- Redact sensitive fields from Pino logs.
- Send only allowlisted properties to PostHog.
- Validate file type, file size and schema before importing JSON.
- Add rate limits to import, analysis and AI endpoints.
- Document deletion and retention behaviour before production use.

## 10. External Integrations

### PostHog
Optional in local development. An analytics adapter sends allowlisted events. If no PostHog key is configured, events are written to a local development log.

### LLM Provider
Optional. The backend sends only the minimum structured findings needed for explanation. It must not send raw identity information or unnecessary account-level details. The LLM does not decide allocations or calculate financial totals.

### Credit Bureau
Not included in V1. Future integration requires commercial access, permitted data use, security review, consent/authorization design and provider-specific implementation.

## 11. Deployment Topology

For the prototype:
- Next.js frontend deployed as one web application.
- Express API deployed as a separate Node service or same-origin backend service.
- Managed PostgreSQL or local PostgreSQL.
- PostHog optional.
- Environment-specific configuration.

Do not introduce Redis, queues or microservices unless an actual requirement emerges. A reminder scheduler can initially use a simple database-backed job or a managed scheduler in a later phase.

## 12. Observability

- Structured request logs with request IDs.
- API error rate and latency.
- Domain-level error codes.
- Optimizer result summaries without account-level personal data.
- Test coverage for calculation modules.
- PostHog funnels for diagnosis → simulation → plan → action.

## 13. Future Evolution

Possible later additions:
- Authorized bureau data connectors.
- Secure report document ingestion.
- Reminder delivery through approved channels.
- User-approved payment provider handoff (never automatic V1 payments).
- Better dispute status synchronization where partners permit it.
- Personalized recommendations based on observed action outcomes, subject to data quality and privacy review.

---

## 14. Architecture Decision Records

### ADR-001: Node.js backend

**Decision:** Use Node.js + TypeScript + Express.  
**Reason:** The project is a web-first prototype; a TypeScript domain layer keeps API contracts, calculations and frontend types aligned. Java/Spring Boot is removed from the stack.

### ADR-002: Modular monolith

**Decision:** One backend application with isolated domain modules.  
**Reason:** Easier to develop, test and deploy for V1 than microservices.

### ADR-003: No official score model

**Decision:** Pass through reported scores; calculate only observable metrics and transparent diagnostics.  
**Reason:** Bureau scoring models are proprietary and cannot be responsibly recreated from public heuristics.

### ADR-004: Deterministic optimizer

**Decision:** Use tested algorithms for repayment allocation.  
**Reason:** Financial allocations must be explainable, repeatable and testable. LLMs are not used for calculations.

### ADR-005: Synthetic data first

**Decision:** No live bureau integration in V1.  
**Reason:** Keeps the prototype achievable while avoiding unnecessary sensitive-data and partnership dependencies.
