# Graph Report - UpCred  (2026-12-27)

## Corpus Check
- Corpus is ~44,746 words - fits in a single context window. You may not need a graph.

## Summary
- 544 nodes · 753 edges · 43 communities (23 shown, 20 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.86)
- Token cost: 35,697 input · 3,930 output

## Community Hubs (Navigation)
- Shared Types & Zod Schemas
- Domain Core & Credit X-Ray
- Next.js UI Shell & Views
- Express API Server & Config
- Web Workspace Dependencies
- API Workspace Dependencies
- Web TypeScript Config
- Root Monorepo Manifest
- API Test DevDependencies
- Shared-Types Manifest
- Prisma PostgreSQL Repository
- In-Memory Repository Adapter
- Base TypeScript Config
- Repository Contract Interface
- API TypeScript Config
- Shared-Types TS Config
- Session & Report Persistence
- API Test TS Config
- Analytics Event Storage
- Architecture & Optimizer Docs
- AI Coach Explanation Service
- Product Vision & Overview Doc
- Planner & Validation Docs
- Next.js Root Layout
- Demo Walkthrough Personas
- What-If Simulator Spec
- Next.js Config
- Next.js Type Declarations
- Tailwind Theme Config
- Dispute & RBI Compliance Docs
- Delivery Phases & Schema Doc
- Dispute Tracker Spec
- Analytics Service Concept
- Simulation Service Concept
- UX Information Architecture
- Delinquency Recovery Persona
- Report Error Persona
- NTC Beginner Persona
- Utilization-Trapped Persona

## God Nodes (most connected - your core abstractions)
1. `CredUpRepository` - 21 edges
2. `InMemoryRepository` - 21 edges
3. `PrismaRepository` - 20 edges
4. `compilerOptions` - 16 edges
5. `createApp()` - 14 edges
6. `CreditXRayService` - 11 edges
7. `formatINR()` - 11 edges
8. `formatPct()` - 11 edges
9. `compilerOptions` - 11 edges
10. `StoredAnalyticsEvent` - 10 edges

## Surprising Connections (you probably didn't know these)
- `RoadmapAndDisputeService` --cites--> `RBI CIC Amendment Directions 2025`  [INFERRED]
  Architecture.md → Rules.md
- `CreditXRayService` --shares_data_with--> `Overview Dashboard`  [INFERRED]
  Phases.md → Design.md
- `WhatIfSimulationService` --shares_data_with--> `What-If Simulator UI`  [INFERRED]
  Phases.md → Design.md
- `PaydownOptimizerService` --shares_data_with--> `Paydown Planner UI`  [INFERRED]
  Phases.md → Design.md
- `PaydownOptimizerService` --calls--> `Zod Validation Schemas`  [INFERRED]
  Phases.md → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Repayment Optimization Logic** — architecture_paydown_optimizer_service, rules_minimum_due_guardrail, rules_water_filling, rules_debt_avalanche [EXTRACTED 1.00]
- **Synthetic Demo Personas** — prd_persona_ntc, prd_persona_utilization, prd_persona_delinquency, prd_persona_error [EXTRACTED 1.00]
- **Core Domain Services** — architecture_credit_xray_service, architecture_what_if_simulation_service, architecture_paydown_optimizer_service, architecture_roadmap_dispute_service, architecture_analytics_service [EXTRACTED 1.00]
- **Core Product Loop (Diagnose-Simulate-Optimize-Track)** — apps_api_credit_xray_service, apps_api_whatif_simulation_service, apps_api_paydown_optimizer_service, apps_web_dispute_tracker [EXTRACTED 1.00]
- **Synthetic Persona System** — persona_utilization_trapped, persona_report_error, prisma_schema [INFERRED 0.85]

## Communities (43 total, 20 thin omitted)

### Community 0 - "Shared Types & Zod Schemas"
Cohesion: 0.02
Nodes (90): AccountMetricSummary, AccountStatus, AccountStatusSchema, AccountType, AccountTypeSchema, ActionPriority, ActionPrioritySchema, ActionStatus (+82 more)

### Community 1 - "Domain Core & Credit X-Ray"
Cohesion: 0.08
Nodes (31): AppDependencies, AnalyticsService, sanitizeAnalyticsProperties(), classifyUtilizationBand(), computeObservableMetrics(), CreditXRayService, findPossibleDuplicatePairs(), isRevolvingAccount() (+23 more)

### Community 2 - "Next.js UI Shell & Views"
Cohesion: 0.09
Nodes (31): SeverityBadge(), UtilizationBandBadge(), CredUpApp(), NAV_ITEMS, NavKey, DisputesView(), DisputesViewProps, OptimizerView() (+23 more)

### Community 3 - "Express API Server & Config"
Cohesion: 0.09
Nodes (27): asyncHandler(), createApp(), Express, Request, sendData(), zodFieldErrors(), AppConfig, loadConfig() (+19 more)

### Community 4 - "Web Workspace Dependencies"
Cohesion: 0.05
Nodes (36): dependencies, @credup/shared-types, lucide-react, next, react, react-dom, recharts, devDependencies (+28 more)

### Community 5 - "API Workspace Dependencies"
Cohesion: 0.06
Nodes (32): dependencies, cors, @credup/shared-types, dotenv, express, express-rate-limit, helmet, pino (+24 more)

### Community 6 - "Web TypeScript Config"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 7 - "Root Monorepo Manifest"
Cohesion: 0.08
Nodes (24): description, devDependencies, prisma, typescript, engines, node, typescript, name (+16 more)

### Community 8 - "API Test DevDependencies"
Cohesion: 0.10
Nodes (21): devDependencies, jest, supertest, ts-jest, tsx, @types/cors, @types/express, @types/jest (+13 more)

### Community 9 - "Shared-Types Manifest"
Cohesion: 0.12
Nodes (16): dependencies, zod, devDependencies, typescript, exports, typescript, zod, main (+8 more)

### Community 12 - "Base TypeScript Config"
Cohesion: 0.17
Nodes (11): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, module, moduleResolution, noUncheckedIndexedAccess, resolveJsonModule (+3 more)

### Community 14 - "API TypeScript Config"
Cohesion: 0.18
Nodes (10): compilerOptions, outDir, rootDir, sourceMap, exclude, extends, include, src/**/*.ts (+2 more)

### Community 15 - "Shared-Types TS Config"
Cohesion: 0.18
Nodes (10): compilerOptions, declaration, declarationMap, outDir, rootDir, sourceMap, extends, include (+2 more)

### Community 16 - "Session & Report Persistence"
Cohesion: 0.24
Nodes (3): formatDateOnly(), toBigIntOrNull(), SessionState

### Community 17 - "API Test TS Config"
Cohesion: 0.25
Nodes (7): compilerOptions, noEmit, rootDir, extends, include, src/**/*.ts, ./tsconfig.json

### Community 19 - "Architecture & Optimizer Docs"
Cohesion: 0.29
Nodes (7): CreditXRayService, CredUp Architecture, PaydownOptimizerService, Core Product Loop, Debt Avalanche, Minimum-Due Guardrail, Water-Filling Algorithm

### Community 21 - "Product Vision & Overview Doc"
Cohesion: 0.67
Nodes (3): CreditXRayService, Overview Dashboard, Product Vision & Core Loop

### Community 22 - "Planner & Validation Docs"
Cohesion: 0.67
Nodes (3): PaydownOptimizerService, Paydown Planner UI, Zod Validation Schemas

### Community 24 - "Demo Walkthrough Personas"
Cohesion: 0.67
Nodes (3): Demo Walkthrough Sequence, Ananya (Report Error), Meera (Utilization-Trapped)

## Knowledge Gaps
- **278 isolated node(s):** `name`, `version`, `private`, `type`, `build` (+273 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `CredUpRepository` connect `Repository Contract Interface` to `Domain Core & Credit X-Ray`, `Express API Server & Config`, `Prisma PostgreSQL Repository`, `In-Memory Repository Adapter`, `Session & Report Persistence`, `Analytics Event Storage`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `InMemoryRepository` connect `In-Memory Repository Adapter` to `Session & Report Persistence`, `Analytics Event Storage`, `Express API Server & Config`, `Repository Contract Interface`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `PrismaRepository` connect `Prisma PostgreSQL Repository` to `Session & Report Persistence`, `Analytics Event Storage`, `Express API Server & Config`, `Repository Contract Interface`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _278 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Shared Types & Zod Schemas` be split into smaller, more focused modules?**
  _Cohesion score 0.02197802197802198 - nodes in this community are weakly interconnected._
- **Should `Domain Core & Credit X-Ray` be split into smaller, more focused modules?**
  _Cohesion score 0.08166969147005444 - nodes in this community are weakly interconnected._
- **Should `Next.js UI Shell & Views` be split into smaller, more focused modules?**
  _Cohesion score 0.08880666049953746 - nodes in this community are weakly interconnected._