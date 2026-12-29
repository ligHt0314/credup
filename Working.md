# CredUp (UpCred) — Underlying System Working & Mathematical Formulation

> Synthesized from `graphify-out` (544 nodes, 753 edges, 43 communities, 0 import cycles) and the live monorepo implementation (`packages/shared-types`, `apps/api`, `apps/web`, `prisma/schema.prisma`).

---

## 1. High-Level System Architecture & Core Loop

CredUp is an **action-first credit health planner** built as a 3-workspace TypeScript monorepo (`@credup/shared-types`, `@credup/api`, `@credup/web`). According to the codebase knowledge graph (`graphify-out/GRAPH_REPORT.md`), the system is organized around a single deterministic **Core Product Loop** with zero circular imports:

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│ 1. DIAGNOSE │ ──▶ │ 2. SIMULATE │ ──▶ │ 3. OPTIMIZE │ ──▶ │  4. TRACK   │
│ CreditXRay  │     │  What-If    │     │  Paydown &  │     │  Roadmap &  │
│  Service    │     │ Simulation  │     │ Threshold DP│     │  Disputes   │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
       │                   │                   │                   │
       └───────────────────┴─────────┬─────────┴───────────────────┘
                                     ▼
                    ┌─────────────────────────────────┐
                    │       CredUpRepository          │
                    │  (God Node — 21 graph edges)    │
                    ├─────────────────┬───────────────┤
                    │ PrismaRepository│ InMemoryRepo  │
                    │  (PostgreSQL)   │ (500-sess LRU)│
                    └─────────────────┴───────────────┘
```

### Key Architectural Hubs (from `graphify-out`)
- **Contract & Validation Layer (`packages/shared-types`)**: Single source of truth for all TypeScript types and Zod runtime schemas (90 nodes in Community 0), enforcing strict schema validation and active PII rejection before data reaches any domain service.
- **API Orchestration (`apps/api/src/app.ts` — `createApp()`)**: Express router with dependency injection (`AppDependencies`), Helmet security headers, CORS, `express-rate-limit` on write endpoints, and session isolation via `x-credup-session`.
- **Persistence Abstraction (`CredUpRepository`)**: Bridges the Express API and domain services to either `PrismaRepository` (PostgreSQL with indexed foreign keys and session-scoped isolation) or `InMemoryRepository` (bounded 500-session LRU fallback).
- **Frontend Workspace (`apps/web`)**: Next.js 15 App Router UI with 7 views (`Overview`, `Credit X-Ray`, `Simulator`, `Paydown Planner`, `Action Roadmap`, `Dispute Tracker`, `Settings / Data`) keyed by `report.id` to eliminate cross-profile stale state.

---

## 2. How CredUp Actually Helps Users Improve Their Credit Score

A deliberate, foundational design principle of CredUp is that **it never fabricates or predicts official bureau score points** (e.g., it will never claim *"Pay ₹15,000 to gain +28 CIBIL points"*). Bureau scoring models (CIBIL, Experian, Equifax, CRIF High Mark) are proprietary black boxes whose weights vary by segment and scorecard.

Instead, CredUp improves a user's real-world credit profile by systematically targeting the **5 observable, controllable levers** that underlie creditworthiness:

1. **Eliminating Revolving Utilization Spikes** (both aggregate and single-card peak utilization) via mathematical optimization (`PaydownOptimizerService` & `ThresholdCrossingPlanner`).
2. **Protecting Payment Timeliness (Zero Missed Minimum Dues)** via hard minimum-due feasibility guardrails and contractual due-date reminders.
3. **Preventing Harmful Blind Actions** (like closing an old high-limit card or closing a card with an unpaid balance) via immutable `WhatIfSimulationService` before/after testing.
4. **Rectifying Report Errors & Anomalies** (duplicate tradelines, closed-but-reported-active accounts, missing limits) via `CreditXRayService` flags + editable RBI-aligned dispute drafts with a 30-calendar-day tracker.
5. **Driving 7/30/60/90-Day Follow-Through** via a prioritized roadmap that separates *recommended*, *planned*, *user-reported*, and *verified* completions, culminating in a refreshed-report before/after comparison.

---

## 3. Exact Arithmetic & Money Primitives (`apps/api/src/shared/money.ts`)

Binary IEEE-754 floating-point math introduces rounding drift (`0.1 + 0.2 !== 0.3`). CredUp stores all currency values as **integer paise** ($1\text{ INR} = 100\text{ paise}$) and uses `BigInt` scaled integer arithmetic for ratios and interest estimates:

### 3.1 Utilization Percentage (Exact `BigInt` Half-Up Rounding)
For a revolving account with balance $b$ (paise) and positive credit limit $L > 0$ (paise), rounded to $d = 1$ decimal place ($S = 10^d = 10$):

$$\text{numerator} = b \times 100 \times S, \quad q = \left\lfloor \frac{\text{numerator}}{L} \right\rfloor, \quad r = \text{numerator} \bmod L$$

$$\text{Utilization\%} = \frac{q + \mathbb{I}(2r \ge L)}{S}$$

- If $L \le 0$ or $L = \text{null}$, returns `null` (**never** defaults to `0%` or `100%`).
- If $b > L$, the true value $> 100\%$ is **preserved without clamping**.

### 3.2 Illustrative Monthly Interest Reduction
When discretionary principal $x$ (paise) is applied to a card with known annual percentage rate $\text{APR}\%$:

$$\text{MonthlyInterestSaved}_{\text{paise}} = \text{round}_{\text{half-up}}\!\left(\frac{x \times \lfloor \text{APR} \times 1000 \rceil}{1{,}200{,}000}\right)$$

where $1{,}200{,}000 = 1000 \times 100 \times 12$. If $\text{APR} = \text{null}$, returns `null` (never guessed).

### 3.3 Time & Date Calculations
- **Account Age (Months)**: $\max\!\left(0, \left\lfloor \frac{t_{\text{analysis}} - t_{\text{opened}}}{30.4375 \times 86{,}400{,}000} \right\rfloor\right)$ using the Gregorian average month length ($365.25 / 12 = 30.4375\text{ days}$).
- **Calendar Days Between Dates**: Computed purely in UTC midnight timestamps (`Date.UTC(y, m, d)`) so daylight-saving or local timezone offsets can never shift a due date or RBI 30-day dispute clock by $\pm 1$ day.

---

## 4. Problem-by-Problem Solution Formulas & Algorithms

### Problem 1: Diagnosing What Is Hurting the Credit Profile (`CreditXRayService`)

**Goal:** Convert a raw normalized credit report into deterministic metrics, factor summaries, anomalies, and evidence-linked findings.

#### A. Revolving Eligibility Filter
An account $a$ is included in utilization calculations **if and only if**:
1. $a.\text{accountType} \in \{\text{CREDIT\_CARD}, \text{SECURED\_CARD}, \text{OVERDRAFT}\}$
2. $a.\text{accountStatus} = \text{ACTIVE}$
3. $a.\text{creditLimitPaise} > 0$

Installment loans (`HOME_LOAN`, `AUTO_LOAN`, `PERSONAL_LOAN`), closed/settled cards, and cards with missing limits are **excluded** from the utilization denominator and explicitly listed in `excludedAccountLabels`.

#### B. Aggregate & Peak Utilization Formulas
Let $\mathcal{E}$ be the set of eligible active revolving accounts:

$$\text{TotalRevolvingBalance} = \sum_{i \in \mathcal{E}} b_i, \qquad \text{TotalRevolvingLimit} = \sum_{i \in \mathcal{E}} L_i$$

$$\text{AggregateUtilization\%} = \text{computeUtilizationPct}\!\left(\sum_{i \in \mathcal{E}} b_i,\; \sum_{i \in \mathcal{E}} L_i\right)$$

$$\text{MaxCardUtilization\%} = \max_{i \in \mathcal{E}} \text{computeUtilizationPct}(b_i, L_i)$$

$$\text{TotalAvailableCredit} = \max\!\left(0,\; \sum_{i \in \mathcal{E}} L_i - \sum_{i \in \mathcal{E}} b_i\right)$$

$$\text{TotalReportedBalance} = \sum_{a:\; b_a > 0} b_a \quad \text{(includes unpaid balances even on CLOSED accounts)}$$

#### C. Configurable Utilization Heuristic Bands (`DEFAULT_THRESHOLD_CONFIG`)
Explicitly labeled as **CredUp product heuristics**, not official bureau cutoffs:

| Band | Condition | Finding Severity |
|---|---|---|
| `OVER_LIMIT` | $u > 100\%$ | `CRITICAL` (`OVER_LIMIT_UTILIZATION`) |
| `VERY_HIGH_UTILIZATION` | $70\% \le u \le 100\%$ | `NEEDS_ATTENTION` (`HIGH_CARD_UTILIZATION`) |
| `HIGH_UTILIZATION` | $50\% \le u < 70\%$ | `REVIEW` (`HIGH_CARD_UTILIZATION`) |
| `MODERATE_UTILIZATION` | $30\% \le u < 50\%$ | — |
| `LOWER_UTILIZATION` | $u < 30\%$ | — |
| `UNKNOWN` | $u = \text{null}$ | `REVIEW` (`MISSING_CREDIT_LIMIT` if active revolving) |

#### D. Deterministic Anomaly & Risk Rules
- **Overdue / DPD (`PAYMENT_HISTORY`)**: Triggers `CRITICAL` (`OVERDUE_REPORTED`) if `overdueAmountPaise > 0` or `paymentStatus ∈ {OVERDUE, DELINQUENT}`. Triggers `NEEDS_ATTENTION` (`HISTORICAL_DPD_PRESENT`) if `dpdHistory` has any entry with `daysPastDue > 0` but no current overdue.
- **Settled Status (`SETTLED_STATUS_PRESENT`)**: Triggers `REVIEW` with educational guidance explaining that `SETTLED` is not automatically an error and requires lender confirmation to alter.
- **Possible Duplicate Tradeline (`POSSIBLE_DUPLICATE_TRADELINE`)**: Pairwise $O(N^2)$ check flagging any pair $(a, b)$ where normalized `lenderLabel`, `maskedAccountReference`, `accountType`, and `openedAt` all match. Never auto-deletes.
- **Contradictory Status**: Flags `CLOSED_ACCOUNT_WITH_OPEN_STATUS` or `CONTRADICTORY_ACCOUNT_STATUS` when `contradictoryStatus !== accountStatus`.
- **Enquiry Clustering**: Counts enquiries within $0 \le \text{daysAgo} \le 90$ and $0 \le \text{daysAgo} \le 180$. Triggers `REVIEW` (`RECENT_ENQUIRIES_CLUSTER`) when `enquiriesLast90Days >= 3`.
- **New-to-Credit (NTC)**: When `reportedScore === null`, emits `INFO` (`NO_SCORE_AVAILABLE`) and renders *"No score available in this report"*—never `0`.
- **Overall Profile Status**: $\text{overallStatus} = \arg\max_{f \in \text{findings}} \text{rank}(f.\text{severity})$ where `HEALTHY(0) < INFO(1) < REVIEW(2) < NEEDS_ATTENTION(3) < CRITICAL(4)`.

---

### Problem 2: Testing Moves Safely Before Acting (`WhatIfSimulationService`)

**Goal:** Let users preview the exact observable impact of paying down a card, closing an account, opening a new card, or adding an enquiry without mutating the baseline report.

1. **Immutable Cloning**: Deep-clones `report`, `accounts[]`, `dpdHistory[]`, and `enquiries[]`.
2. **Action Transformations**:
   - `PAYDOWN_CARD`: Rejects if `amountPaise > currentBalancePaise`; otherwise $b_i \leftarrow b_i - \text{amountPaise}$.
   - `CLOSE_ACCOUNT`: Sets `accountStatus = "CLOSED"`, `closedAt = analysisDate`. **Preserves** `currentBalancePaise` in `totalBalancePaise` (closing a card does not erase debt) while removing its limit from the revolving denominator—accurately exposing utilization spikes!
   - `OPEN_NEW_ACCOUNT`: Appends a hypothetical `ACTIVE` account (and optional `HARD_CREDIT_ENQUIRY`).
   - `ADD_ENQUIRY`: Appends a hypothetical enquiry dated `enquiryDate`.
3. **Before vs. After Delta Classification (`DirectionalLabel`)**:
   Re-runs `computeObservableMetrics()` on the cloned snapshot and counts observable improvements vs. worsenings:
   - `aggregateUtilizationPct` delta $\le -0.1\%$ → `improved++`; delta $\ge +0.1\%$ → `worsened++`
   - `totalBalancePaise` decreases → `improved++`; increases → `worsened++`
   - `totalAvailableCreditPaise` decreases → `worsened++`
   - `enquiriesLast90Days` increases → `worsened++`

   Decision mapping:
   - `improved > 0 && worsened > 0` → `MIXED_EFFECT`
   - `improved > 0` → `OBSERVABLE_METRIC_IMPROVES`
   - `worsened > 0` → `OBSERVABLE_METRIC_WORSENS`
   - Both aggregate utilizations `null` and `improved === 0 && worsened === 0` → `INSUFFICIENT_DATA`
   - Otherwise → `NO_MATERIAL_OBSERVABLE_CHANGE`

---

### Problem 3: Allocating a Limited Cash Budget Across Multiple Cards (`PaydownOptimizerService`)

**Goal:** Given a total available cash budget $B$ (paise), a protected emergency cash reserve $R$ (paise), and a planning horizon $H$ (default 30 days), compute safe, deterministic repayment plans across 3 strategies.

#### Step 1: Minimum-Due Feasibility & Double-Payment Prevention
For every `ACTIVE` account $a$ with $b_a > 0$:
- If `minimumDuePaise` is missing (`null`), record $a$ in `missingMinimumDueAccounts`.
- If `minimumDuePaise > 0` and (`dueDate` is null OR `daysUntilDue <= H`), reserve:
  $$m_a = \min(a.\text{minimumDuePaise},\; b_a)$$
- Total minimum-due reserve:
  $$M = \sum_{a} m_a$$
- Discretionary pool & shortfall:
  $$D_{\text{raw}} = B - M - R, \qquad \text{shortfall} = \max(0, -D_{\text{raw}}), \qquad D = \max(0, D_{\text{raw}})$$

**Hard Safety Guardrails:**
1. **Guardrail 1 (`INSUFFICIENT_BUDGET`)**: If $\text{shortfall} > 0$, block all discretionary allocations ($D = 0$) and instruct the user to prioritize contractual minimum dues.
2. **Guardrail 2 (`INCOMPLETE_MINIMUM_DUE_DATA`)**: If `missingMinimumDueAccounts.length > 0` AND `!request.minimumDueDataConfirmed`, block discretionary allocations ($D = 0$) until the user confirms or supplies minimum dues.
3. **Post-Minimum-Due Balance Deduction**: Before running any strategy, each eligible revolving card's working balance is reduced by its already-reserved minimum due:
   $$b'_i = \max(0,\; b_i - m_i)$$
   This guarantees the optimizer **never double-pays** the same balance or allocates more than total owed debt.

---

#### Step 2: Strategy A — Utilization Balancer (Water-Filling Algorithm)

**Objective:** Minimize the **maximum individual card utilization ratio** across all eligible cards:

$$\min_{x_1, \dots, x_n} \; \max_{i \in \mathcal{E}} \frac{b'_i - x_i}{L_i}$$

subject to:
$$0 \le x_i \le \max\!\left(0,\; b'_i - \lceil f \cdot L_i \rceil\right), \qquad \sum_{i \in \mathcal{E}} x_i \le D$$

where $f \in [0, 1)$ is the optional floor ratio ($f = 0$ for pure Water-Filling; $f = \tau/100$ for Hybrid Phase 1).

**Exact Solution via Binary Search:**
For any candidate utilization ceiling $t \in \left[f,\; \max_i \frac{b'_i}{L_i}\right]$, the exact cash required to bring every card at or below $t$ is monotonically non-increasing in $t$:

$$C(t) = \sum_{i \in \mathcal{E}} \max\!\left(0,\; b'_i - t \cdot L_i\right)$$

1. If $D \ge \sum_i \text{maxPay}_i$, assign $x_i = \text{maxPay}_i$ immediately (no over-allocation).
2. Otherwise, run **80 iterations of binary search** on $[low, high]$:
   - $\text{mid} = (low + high) / 2$
   - If $C(\text{mid}) \le D$, set $high = \text{mid}$; else $low = \text{mid}$.
   - After 80 iterations, interval width is $\le 2^{-80} \approx 8.3 \times 10^{-25}$, far below 1 paisa precision.
3. Floor continuous allocations: $x_i = \min\!\left(\text{maxPay}_i,\; \lfloor \max(0, b'_i - t^* \cdot L_i) \rfloor\right)$.
4. **Deterministic Residual Paise Distribution**: Distribute leftover $D - \sum x_i$ one paisa at a time to the card with the highest current utilization $(b'_i - x_i)/L_i$ (tie-breaker: lexicographical `accountId`).

**Worked Example:**
- Card A: Post-min-due balance ₹80,000, Limit ₹1,00,000 (80% util)
- Card B: Post-min-due balance ₹30,000, Limit ₹50,000 (60% util)
- Discretionary pool $D = \text{₹}30{,}000$
- First ₹20,000 brings Card A from 80% down to 60% (matching Card B).
- Remaining ₹10,000 is split proportionally to limits ($100\text{k} : 50\text{k} = 2 : 1$) → ₹6,666.67 to Card A, ₹3,333.33 to Card B.
- Result: **Both** cards finish equalized at **53.3%**, achieving the mathematically minimum possible peak utilization.

---

#### Step 3: Strategy B — Debt Avalanche (Highest APR First)

**Objective:** Maximize estimated monthly interest savings by greedily paying down the highest known APR balance first.

1. Filter to cards with $b'_i > 0$ and $\text{APR}_i \ne \text{null}$. Cards with missing APR are **excluded** (never guessed) and flagged in `excludedAccounts`.
2. Sort descending by:
   1. $\text{APR}_i$ (descending)
   2. $b'_i$ (descending)
   3. `accountId` (lexicographical ascending — deterministic tie-breaker)
3. Greedily allocate $x_i = \min(D_{\text{rem}}, b'_i)$, updating $D_{\text{rem}} \leftarrow D_{\text{rem}} - x_i$.

---

#### Step 4: Strategy C — Hybrid Strategy (High Utilization → Avalanche)

**Objective:** Balance credit-profile risk reduction with interest savings in two sequential phases:

1. **Phase 1 (Utilization Cap)**: Run `runWaterFilling(cards, D, b', floorRatio = τ / 100)` (default $\tau = 50\%$) to pull any high-utilization card down to the heuristic threshold.
2. **Phase 2 (Interest Optimization)**: Compute remaining cash $D_2 = D - \text{spent}_1$ and post-Phase-1 balances $b''_i = b'_i - x_{i,1}$, then run `runDebtAvalanche(cards, D_2, b'')`.
3. Total allocation per card: $x_i = x_{i,1} + x_{i,2}$.

---

### Problem 4: Maximizing the Number of Cards Crossing Below a Target Threshold (`ThresholdCrossingPlanner`)

**Why This Is Separate from Water-Filling:** Water-Filling minimizes the *maximum* utilization across cards, which may leave 3 cards at 55% instead of bringing 2 of them below 50%. When a user wants to maximize the **count of cards** crossing below a target ratio $\tau\%$ (e.g., 50% or 30%), the problem becomes a **0/1 Knapsack Dynamic Programming** problem.

1. Reserve minimum dues ($M$) and protected cash ($R$); block on `INSUFFICIENT_BUDGET` if $B - M - R < 0$.
2. Compute post-min-due balances $b'_i = \max(0, b_i - m_i)$. Keep only cards with $b'_i / L_i > \tau / 100$.
3. **Dynamic Granularity Scaling**: Default unit is `granularityRupees = 100` (₹100). If $\frac{D}{\text{unitPaise}} > 5000$, dynamically coarsen:
   $$g_{\text{eff}} = \left\lceil \frac{D}{5000 \times 100} \right\rceil, \qquad U = g_{\text{eff}} \times 100\text{ paise}$$
   This guarantees $O(N \cdot 5000)$ bounded runtime without ever silently truncating large budgets.
4. **Required Payment per Card**:
   $$r_i = \min\!\left(b'_i,\; \left\lceil \frac{\max(0,\; b'_i - \lfloor (\tau/100) \cdot L_i \rfloor)}{U} \right\rceil \cdot U\right), \qquad w_i = \left\lceil \frac{r_i}{U} \right\rceil$$
5. **0/1 Knapsack DP Recurrence** over capacity $u \in [0, \lfloor D / U \rfloor]$:
   Each state stores a tuple `(count, costPaise, utilScore, chosen[])`. Transitions update `dp[u]` from `dp[u - w_i]` (iterating $u$ downward to enforce 0/1 selection) whenever the candidate strictly improves the lexicographical objective:
   1. **Maximize** `count` (number of cards crossed below $\tau\%$)
   2. **Minimize** `costPaise` (lowest cash spent for the same card count)
   3. **Maximize** `utilScore` ($\sum \text{beforeUtilPct}$, prioritizing higher-risk cards on ties)

---

### Problem 5: Turning Plans into Verified Follow-Through & RBI Dispute Tracking (`RoadmapAndDisputeService`)

#### A. 7/30/60/90-Day Action Roadmap
- Deterministically maps `CreditXRayService` findings into 4 time windows (`FIRST_7_DAYS`, `DAYS_8_30`, `DAYS_31_60`, `DAYS_61_90`) with deduplicated keys and target dates relative to `reportDate`.
- Enforces a strict **4-tier status hierarchy**:
  $$\text{RECOMMENDED} \longrightarrow \text{PLANNED} \longrightarrow \text{USER\_REPORTED\_COMPLETED} \longrightarrow \text{VERIFIED\_COMPLETED}$$
- Surfaces RBI CIC Amendment Directions (2025) reporting reference dates (**9th, 16th, 23rd, and month-end**, effective 1 July 2026) as educational context while emphasizing that contractual payment due dates always take priority.

#### B. Editable Dispute Drafts & RBI 30-Day Regulatory Clock
- `createDisputeDraft()` generates an editable, non-submitted draft (`status = "DRAFT"`) plus a 5-item evidence checklist. Users can edit and save `draftText` via `PATCH /disputes/:disputeId` while in `DRAFT`.
- **Timer Guardrail**: `timerStarted = false` while `status === "DRAFT"` or `submittedAt === null`.
- Once the user records an actual `submittedAt` date and `acknowledgementReference` (`POST /disputes`):
  $$\text{elapsed} = \max(0,\; \text{calendarDaysBetween}(\text{submittedAt},\; \text{today}))$$
  $$\text{daysRemaining} = \max(0,\; 30 - \text{elapsed})$$
  $$\text{isPotentiallyDelayed} = (\text{status} \notin \{\text{RESOLVED}, \text{REJECTED}\}) \land (\text{elapsed} > 30)$$
  Tracks the **30-calendar-day RBI window** (21 days Credit Institution + 9 days CIC) and flags potential delay without asserting legal entitlement to ₹100/day compensation.

---

### Problem 6: Privacy, Grounded AI Explanations & Session Isolation

- **Active PII Rejection (`packages/shared-types`)**: `CreditReportImportSchema`, `NormalizedAccountInputSchema`, and `NormalizedEnquiryInputSchema` use `.passthrough().superRefine(...)` with `validateAllowedAndNoForbiddenKeys()` to explicitly reject prohibited keys (`pan`, `aadhaar`, `aadhar`, `password`, `otp`, `bureaupassword`, `cvv`, `pin`) at **both root and nested levels** while also rejecting unrecognized keys.
- **Grounded AI Coach (`AiCoachService`)**: Sends only minimal structured finding metadata (`ruleCode`, `factor`, `severity`, `title`, `recommendedAction`) to an optional OpenAI adapter (`temperature: 0.2`, `max_tokens: 180`), falling back to deterministic templates if unconfigured or unreachable. Never sends raw reports, balances, or PII.
- **Privacy-Safe Analytics (`AnalyticsService`)**: Strips all non-allowlisted or PII/financial keys before persisting to `CredUpRepository`, and computes `meaningfulActionRate30dPct` strictly over a **rolling 30-day window** scoped to the active session:
  $$\text{MeaningfulActionRate}_{30\text{d}} = \frac{|\mathcal{S}_{\text{activated,30d}} \cap \mathcal{S}_{\text{action,30d}}|}{|\mathcal{S}_{\text{activated,30d}}|} \times 100$$
- **Multi-Session Prisma Isolation (`PrismaRepository`)**: Namespaces fixture child IDs (`CreditAccount.id`, `CreditEnquiry.id`) with `${reportId}::` on write and strips the prefix on read to prevent `P2002` primary key collisions across sessions, upserts findings without breaking FK links, and scopes all mutations and reads strictly by `sessionId`.
