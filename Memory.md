# CredUp — Project Memory and Working Context

> This file is the persistent project context for developers and AI coding assistants. It records stable decisions and constraints so future implementation work remains consistent.

## 1. Project Identity

- **Name:** CredUp
- **Purpose:** Help users understand their credit profile and take responsible, trackable actions to improve credit health.
- **Primary market:** India.
- **Product type:** Responsive web application.
- **V1 data:** Synthetic personas, manual input and validated synthetic JSON.
- **Backend:** Node.js + TypeScript + Express.
- **Frontend:** Next.js + React + TypeScript.
- **Database:** PostgreSQL with Prisma.

## 2. The Core Product Loop

`Diagnose → Simulate → Optimize → Track`

1. Credit X-Ray diagnoses report information using transparent rules.
2. What-If Simulator calculates exact changes to observable metrics.
3. Paydown Optimizer compares safe repayment allocation strategies.
4. Roadmap and Progress Tracker help the user follow through.

## 3. Non-Negotiable Product Decisions

1. Do not use Java or Spring Boot. Node.js/TypeScript/Express is the backend.
2. Do not invent CIBIL score weights or point deductions.
3. Do not predict an official bureau score or promise a score increase.
4. Pass through a reported score only when it is provided by the report source.
5. Calculate observable values such as balances, credit limits and utilization deterministically.
6. Minimum dues and protected cash reserve must be handled before discretionary paydown.
7. If the budget is insufficient, return an explicit insufficient-budget result and no discretionary allocation.
8. Water-filling minimizes the maximum eligible card utilization; it does not maximize the number of cards below a threshold.
9. Debt Avalanche allocates to highest APR first when valid APR information exists.
10. Hybrid uses a configurable high-utilization heuristic first, then avalanche for remaining cash.
11. All threshold values are CredUp heuristics, not official bureau scoring cutoffs.
12. A dispute draft is not a filed dispute. Start the regulatory timer only from an actual submission date recorded by the user.
13. Do not execute payments, file disputes or contact lenders automatically in V1.
14. All demo personas and records are synthetic.
15. Analytics must not contain PAN, Aadhaar, full account numbers, names, contact details, raw report payloads or other sensitive identifiers.
16. AI is optional and may explain structured findings only. It must not perform the financial calculations or invent credit outcomes.

## 4. Target Personas

- `NTC_BEGINNER`: no usable credit history or no score available.
- `UTILIZATION_TRAPPED`: high per-card or aggregate revolving utilization.
- `DELINQUENCY_RECOVERY`: overdue/DPD or settled status requiring education and a responsible plan.
- `REPORT_ERROR`: possible inaccurate account/balance/payment/status information.

No-history must not be represented as a score of zero or automatically labelled bad credit.

## 5. Technology Stack

| Concern | Decision |
|---|---|
| Frontend framework | Next.js / React |
| Frontend language | TypeScript |
| Styling | Tailwind CSS |
| Charts | Recharts |
| Backend runtime | Node.js |
| Backend language | TypeScript |
| API framework | Express |
| Validation | Zod |
| ORM | Prisma |
| Database | PostgreSQL |
| Logging | Pino |
| Tests | Jest |
| Analytics | PostHog with local fallback |
| AI | Optional LLM adapter |

## 6. Domain Services

- `CreditXRayService`: diagnose normalized report data and identify potential anomalies.
- `WhatIfSimulationService`: apply hypothetical actions to an immutable copy and return before/after metrics.
- `PaydownOptimizerService`: reserve minimum dues, check feasibility and run Water-Filling, Avalanche and Hybrid strategies.
- `RoadmapAndDisputeService`: generate actions, store statuses, create dispute drafts and track recorded submissions.
- `AnalyticsService`: send allowlisted privacy-safe events to PostHog or local logger.

## 7. Critical Calculation Notes

### Utilization

`perCardUtilization = balance / creditLimit * 100`

`aggregateUtilization = sum(eligible balances) / sum(eligible limits) * 100`

Unknown or zero credit limits are excluded from the ratio and flagged as missing data.

### Minimum-due guardrail

`discretionaryBudget = availableBudget - minimumDueReserve - protectedCashReserve`

When the result is negative, return `INSUFFICIENT_BUDGET`.

### Water-filling objective

Minimize the maximum post-allocation individual-card utilization subject to the discretionary budget and each account's outstanding balance.

### Debt avalanche

Allocate to the highest valid APR balance first. Never invent APR for an account where it is missing.

### Hybrid

Apply water-filling to cards above a configurable high-utilization threshold, then allocate remaining cash using debt avalanche.

### Interest estimate

A simplified estimate may use:

`allocatedPrincipal * annualAPR / 12`

Label this as an illustrative monthly estimate. Actual issuer interest calculations can differ.

## 8. Regulatory/Domain Notes to Recheck

- RBI Credit Information Companies Amendment Directions, 2025 introduced reporting reference dates of the 9th, 16th, 23rd and month-end, effective 1 July 2026. Incremental records for the three in-month dates are due within four calendar days; month-end full file is due by the fifth day of the next month. Do not present these as guaranteed consumer score-refresh dates.
- Credit-report dispute process: the RBI framework describes an overall 30-calendar-day resolution period, with 21 days attributed to the credit institution and the remaining nine days to the CIC. The ₹100-per-calendar-day compensation framework applies to qualifying delay beyond 30 days and is apportioned according to responsibility. Do not determine entitlement in the app.
- Credit bureaus publish explanatory information about credit factors, but their scoring models and exact weights are proprietary. Do not reverse-engineer or fabricate score impact.
- CIBIL offers a Score Simulator. CredUp differentiation is action planning, repayment allocation and follow-through, not claiming to be the only simulator.
- Recheck current RBI/CIBIL directions and have production claims reviewed before public launch.

Reference links:
- RBI CIC Amendment: https://www.rbi.org.in/Scripts/NotificationUser.aspx/www.mastercirculars.rbi.org.in/Scripts/Scripts/NotificationUser.aspx?Id=13189
- RBI CIC Directions: https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12926&Mode=0
- CIBIL FAQ: https://www.cibil.com/faq-brochure
- CIBIL Score Simulator: https://www.cibil.com/faq/score-simulator

## 9. Event Vocabulary

Use these event names consistently:
- `persona_selected`
- `report_imported`
- `diagnosis_viewed`
- `finding_opened`
- `simulation_run`
- `optimizer_run`
- `plan_saved`
- `action_planned`
- `action_user_reported_completed`
- `action_verified_completed`
- `dispute_draft_generated`
- `dispute_submission_recorded`
- `refreshed_report_imported`

Do not use a checkbox interaction as proof of a verified repayment.

## 10. Development Workflow

Before implementing a feature:
1. Read this file and the relevant PRD/Rules section.
2. Confirm the input/output contract.
3. Implement domain logic without HTTP or database dependencies where possible.
4. Add unit tests for normal, boundary and failure cases.
5. Add API validation and persistence.
6. Add UI states: loading, empty, success, validation error and server error.
7. Add analytics only using allowed, non-sensitive properties.
8. Update documentation when a product rule or architecture decision changes.

## 11. Suggested Initial Build Order

1. Repository/tooling and database.
2. Normalized report schema and four synthetic personas.
3. Credit X-Ray engine and tests.
4. What-If Simulator and tests.
5. Minimum-due feasibility check.
6. Water-filling, avalanche and hybrid optimizer with extensive tests.
7. Roadmap and dispute tracker.
8. PostHog/local analytics.
9. Optional AI Coach.
10. Demo polish and documentation review.

## 12. Current Status

- Project renamed from ScorePath to **CredUp** across all documentation files.
- Monorepo scaffolded (`packages/shared-types`, `apps/api`, `apps/web`, `prisma/schema.prisma`, `fixtures/`).
- Four synthetic personas implemented and validated with Zod (`NTC_BEGINNER`, `UTILIZATION_TRAPPED`, `DELINQUENCY_RECOVERY`, `REPORT_ERROR`).
- Deterministic backend domain services implemented: `CreditXRayService`, `WhatIfSimulationService`, `PaydownOptimizerService` (Water-Filling, Debt Avalanche, Hybrid + minimum-due feasibility guardrail), `RoadmapAndDisputeService`, and `AnalyticsService` (with PII/financial property sanitizer).
- Express REST API (`/api/v1/*`) implemented with structured envelopes, rate limiting, helmet, Pino redaction, and session-isolated state.
- **Prisma PostgreSQL repository adapter** implemented (`apps/api/src/shared/repository.ts`, `prismaRepository.ts`, `repositoryFactory.ts`) supporting `PERSISTENCE_MODE=auto|prisma|memory` with Prisma Client v6 generated cleanly.
- **Optional AI Coach service** implemented (`apps/api/src/modules/ai-coach/aiCoachService.ts`) grounded strictly in structured finding fields, with deterministic plain-language template fallback when `LLM_API_KEY` is unset and optional OpenAI-compatible HTTP adapter.
- **Optional Threshold-Crossing Planner** implemented (`apps/api/src/modules/optimizer/thresholdCrossingPlanner.ts`) using 0/1 knapsack DP in configurable rupee granularity units (`Rules.md` §8.6), separate from Water-Filling.
- Responsive Next.js frontend implemented with all 7 screens (Overview, Credit X-Ray with Explain button, Simulator, Paydown Planner with optional Threshold-Crossing Planner, Action Roadmap, Dispute Tracker, Settings / Data with Manual Account Entry + JSON importer + Analytics funnel).
- Demo walkthrough script added in `DEMO_SCRIPT.md`.
- Note on local runtime: Everything runs locally without Docker or CI. `PERSISTENCE_MODE=auto` safely uses `InMemoryRepository` when no PostgreSQL instance is configured. To persist data in PostgreSQL later, set `DATABASE_URL` to a local or managed Postgres DB and run `npm run prisma:db:push`.

When future implementation work continues, update this section with completed phases, unresolved defects and any approved decision changes.
