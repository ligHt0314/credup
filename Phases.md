# CredUp — Development Phases and Delivery Plan

> **Version:** 1.0  
> **Delivery approach:** Incremental vertical slices  
> **Stack:** Next.js + Node.js/TypeScript/Express + PostgreSQL

## 1. Delivery Strategy

Build the smallest complete user journey first, then add algorithmic depth. Every phase should end with something runnable and testable.

The order is deliberate:

1. Establish the app and normalized data contract.
2. Build the diagnosis engine.
3. Build simulations.
4. Build and test the optimizer.
5. Add roadmaps and dispute tracking.
6. Add analytics, polish and demo readiness.

## 2. Phase 0 — Project Foundation

### Objectives
- Initialize repository and shared development tooling.
- Create Next.js frontend and Express API.
- Configure PostgreSQL and Prisma.
- Create environment configuration and health endpoint.
- Establish linting, formatting and test commands.

### Deliverables
- Monorepo or clearly separated `web` and `api` apps.
- `.env.example` without secrets.
- Prisma schema and first migration.
- API `/health` endpoint.
- Frontend shell with navigation and responsive layout.
- README with setup instructions.

### Acceptance criteria
- Fresh clone can be installed using documented commands.
- Database can be started and migrated.
- Frontend can call backend health endpoint.
- No Java or Spring Boot dependencies exist.

## 3. Phase 1 — Data Model and Persona System

### Objectives
- Define normalized credit report schema.
- Build four synthetic personas.
- Add manual input and JSON validation.
- Persist reports and accounts.

### Deliverables
- Persona fixtures: NTC Beginner, Utilization-Trapped, Delinquency Recovery, Report Error Case.
- Versioned JSON schema.
- Zod validators.
- Prisma models for reports and accounts.
- Persona switcher in the UI.

### Acceptance criteria
- All four personas load and switch without data leakage between profiles.
- Invalid JSON produces field-level errors.
- Unknown values remain unknown, not zero.
- All fixture data is clearly marked synthetic.

## 4. Phase 2 — Credit X-Ray

### Objectives
- Implement deterministic credit-health diagnostics.
- Add evidence-linked findings.
- Implement anomaly detection with conservative wording.

### Deliverables
- `CreditXRayService`.
- Configurable utilization thresholds.
- Payment-history, utilization, age, enquiry and credit-mix diagnosis.
- Duplicate/contradiction/missing-data flags.
- Credit X-Ray dashboard screen.

### Acceptance criteria
- Same report and rule configuration always produce the same findings.
- Every finding has a rule code and evidence reference.
- No score point deductions are generated.
- Zero balance on an active account is not flagged automatically.
- Settled status is not labelled as an error by default.
- Unit tests cover normal, missing and contradictory data.

## 5. Phase 3 — What-If Simulator

### Objectives
- Simulate measurable consequences of common credit actions.
- Keep baseline report immutable.
- Show exact before/after values and qualitative cautions.

### Deliverables
- `WhatIfSimulationService`.
- Paydown, account closure and new-account simulation actions.
- Before/after utilization and account metrics.
- Simulation history.
- Simulator UI.

### Acceptance criteria
- Baseline records never mutate after simulation.
- All monetary values reconcile.
- Utilization calculations match test fixtures.
- No exact score prediction or guaranteed score impact appears.
- Average account-age statistic is clearly descriptive.

## 6. Phase 4 — Paydown Optimizer (Core Engineering Milestone)

### Objectives
- Implement budget feasibility and repayment allocation strategies.
- Make allocations deterministic and explainable.

### Deliverables
- `PaydownOptimizerService`.
- Minimum-due reserve guardrail.
- Water-filling utilization balancer.
- Debt avalanche strategy.
- Hybrid strategy.
- Strategy comparison UI.
- Unit tests and edge-case fixtures.

### Acceptance criteria
- No plan is generated when budget is insufficient for minimum dues and protected reserve.
- Water-filling minimizes the maximum eligible card utilization for the supplied budget within rounding tolerance.
- Avalanche uses APR descending and does not invent missing APR values.
- Hybrid executes its defined utilization phase before avalanche phase.
- Allocations never exceed account balances or discretionary budget.
- Every result explains exclusions, assumptions and unallocated remainder.

## 7. Phase 5 — Roadmap and Dispute Kit

### Objectives
- Turn findings into trackable actions.
- Generate draft dispute correspondence.
- Track actual filing details and the applicable regulatory timeline.

### Deliverables
- Persona-aware roadmap generation.
- 7/30/60/90-day timeline UI.
- Action statuses: recommended, planned, user-reported complete, verified complete.
- In-app reminders.
- Editable dispute draft generator.
- Dispute record with filing date, acknowledgement and status history.

### Acceptance criteria
- Roadmap contains actionable, non-guaranteed tasks.
- Draft dispute cannot start the regulatory timer.
- Timer starts only when actual filing date is recorded.
- UI explains 21-day CI / nine-day CIC / 30-day overall framework without determining compensation entitlement.
- Reminder creation does not execute a payment.

## 8. Phase 6 — Analytics and AI Coach (Optional AI)

### Objectives
- Measure product adoption and user actions.
- Add optional plain-language explanations.

### Deliverables
- PostHog adapter and local event adapter.
- Event allowlist and analytics payload sanitizer.
- Funnel: diagnosis → simulation → plan → action.
- Meaningful Credit Action Rate summary.
- Optional AI Coach grounded only in structured findings.

### Acceptance criteria
- No prohibited PII or raw financial data reaches analytics.
- Planned, reported-complete and verified-complete actions are separate events.
- AI does not calculate balances, allocations or bureau score points.
- AI output includes limitations and references the structured finding it explains.

## 9. Phase 7 — QA, Demo and Release Readiness

### Objectives
- Stabilize the end-to-end demonstration.
- Improve accessibility and responsive behaviour.
- Prepare reproducible sample data and a walkthrough.

### Deliverables
- Unit, integration and end-to-end tests.
- Mobile and desktop layout checks.
- Empty, loading, error and insufficient-budget states.
- Demo reset function.
- README, PRD, architecture and rules documentation.
- 3–5 minute demonstration script.

### Acceptance criteria
- Demo works from a clean database using documented commands.
- Persona switching, diagnosis, simulation, optimization and action tracking work end to end.
- No critical calculation or data-isolation defects remain.
- All visible sample financial data is marked synthetic.
- No claims of official score prediction or guaranteed outcomes are present.

## 10. Suggested Prioritization

| Priority | Deliverable | Why |
|---|---|---|
| P0 | Synthetic personas and normalized schema | Enables all other work |
| P0 | Credit X-Ray | Core user value |
| P0 | Minimum-due guardrail | Essential safety condition |
| P0 | Water-filling and avalanche | Differentiating technical core |
| P0 | What-if paydown simulation | Makes the product interactive |
| P1 | Roadmap and action statuses | Completes the action loop |
| P1 | Dispute draft and tracker | Useful for report-error persona |
| P1 | PostHog/local analytics | Demonstrates product ownership |
| P2 | AI Coach | Helpful, but not required for core correctness |
| P2 | Threshold-crossing planner | Additional algorithmic option |
| P3 | Live bureau integration | Requires separate partner/compliance work |

## 11. Definition of Done for Any Feature

A feature is done when:
- Requirements and edge cases are documented.
- Input validation exists.
- Business logic is separate from route/UI code.
- Unit tests cover normal and boundary behaviour.
- API responses and errors are documented.
- UI has loading, empty and error states.
- Sensitive data is not logged or sent to analytics.
- Product language does not make unsupported credit-score claims.

## 12. Demo Rehearsal Sequence

1. Load the Utilization-Trapped persona.
2. Open Credit X-Ray and explain high per-card utilization.
3. Run a ₹20,000 or ₹25,000 What-If paydown.
4. Compare Water-Filling, Debt Avalanche and Hybrid plans.
5. Show before/after utilization and allocation reasoning.
6. Switch to Report-Error persona.
7. Open a possible report discrepancy and generate a dispute draft.
8. Record a simulated submission with a synthetic acknowledgement number to demonstrate the dispute tracker.
9. Show the analytics funnel and distinguish planned from completed actions.

The entire demonstration must state that all persona information is synthetic.
