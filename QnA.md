# CredUp (UpCred) — Technical & Product Interview Q&A

> Deep-dive interview preparation covering product philosophy, exact mathematical formulas, algorithmic complexity, edge cases, architecture (`graphify-out`), database/security hardening, and system design extensions.

---

## Section 1: Product Philosophy & Credit Domain Fundamentals

### Q1. How does CredUp help users improve their credit score if it refuses to predict credit score points?
**Answer:**  
Official bureau models (CIBIL, Experian, Equifax, CRIF High Mark) are proprietary, segmented, and change over time—any consumer app claiming *"pay ₹10,000 to gain +24 points"* is fabricating precision. CredUp instead targets the **observable, controllable mathematical drivers** that actually move credit health:
1. **Revolving utilization** (both aggregate and single-card peak) via deterministic Water-Filling, Debt Avalanche, Hybrid, and 0/1 Knapsack Threshold-Crossing planners.
2. **On-time payment protection** via hard minimum-due reservation guardrails and due-date reminders.
3. **Mistake prevention** via an immutable What-If Simulator (e.g., showing how closing an old card spikes utilization or fails to erase unpaid debt).
4. **Report accuracy** via conservative anomaly detection (duplicates, contradictory statuses, missing limits) paired with editable dispute drafts and an RBI 30-day timeline tracker.
5. **Follow-through** via a 7/30/60/90-day roadmap and refreshed-report before/after comparison.

---

### Q2. Why do you treat 30%, 50%, and 70% utilization as "CredUp heuristics" rather than official CIBIL rules, and why aren't over-limit balances clamped to 100%?
**Answer:**  
- Bureaus do not publish hard step-function cutoffs like "50% = penalty." Presenting 30%/50%/70% as configurable product heuristics (`DEFAULT_THRESHOLD_CONFIG`) keeps the UX honest and auditable while still giving users actionable bands (`LOWER`, `MODERATE`, `HIGH`, `VERY_HIGH`, `OVER_LIMIT`).
- Clamping a ₹1,20,000 balance on a ₹1,00,000 limit to `100%` hides ₹20,000 of over-limit exposure (which carries fees and immediate risk). Preserving `120.0%` ensures both the X-Ray finding (`OVER_LIMIT_UTILIZATION`) and the Water-Filling optimizer see the true excess balance that needs to be paid down first.

---

### Q3. How does CredUp handle New-to-Credit (NTC) users or missing data fields like credit limit, APR, or report date?
**Answer:**  
CredUp follows a strict **"Never Fabricate Unknowns"** rule:
- **Missing score (`reportedScore === null`)**: Rendered as *"No score available in this report"* with an `INFO` finding (`NO_SCORE_AVAILABLE`)—never displayed as `0` (which looks like a catastrophic score).
- **Missing or zero credit limit on a revolving card**: Excluded from the utilization denominator (rather than dividing by zero or assuming 100%) and flagged with `MISSING_CREDIT_LIMIT`.
- **Missing APR**: Excluded from Debt Avalanche and Hybrid Phase 2 rankings (never assumed to be 0% or 40%), with an explicit partial-comparison warning.
- **Missing minimum due**: Triggers `INCOMPLETE_MINIMUM_DUE_DATA` in the optimizer unless the user explicitly confirms minimum dues are covered.
- **Missing report date**: Flags `UNKNOWN_REPORT_DATE` so the user knows enquiry lookback windows are anchored to today's date rather than the original report date.

---

## Section 2: Core Algorithms, Formulas & Edge Cases

### Q4. Why did you use integer paise and `BigInt` instead of standard JavaScript `number` floats for financial calculations?
**Answer:**  
JavaScript `number` is IEEE-754 double-precision floating point, which cannot represent base-10 decimals like `0.1` or `0.2` exactly—causing cumulative drift in sums, percentages, and paise-level optimizer residuals.
- Every monetary field is stored as an **integer paisa** (`1 INR = 100 paise`).
- `sumPaise()` accumulates in `BigInt`.
- `computeUtilizationPct(balancePaise, limitPaise, decimals = 1)` scales the numerator in `BigInt`:
  $$\text{numerator} = b \times 100 \times 10^d, \quad q = \lfloor \text{numerator} / L \rfloor, \quad r = \text{numerator} \bmod L$$
  and performs exact **round-half-up** via `remainder * 2n >= denominator ? quotient + 1n : quotient`.
- `estimateMonthlyInterestReductionPaise()` similarly scales APR to milli-percent (`BigInt(Math.round(apr * 1000))`) and divides by `1_200_000n` (`1000 * 100 * 12`) with exact half-up rounding.

---

### Q5. Explain the Water-Filling algorithm in `PaydownOptimizerService`. What is its mathematical objective, why use binary search, and why 80 iterations?
**Answer:**  
**Objective:** Minimize the **maximum single-card utilization** across eligible cards given discretionary budget $D$:
$$\min_{x_i} \max_{i \in \mathcal{E}} \frac{b'_i - x_i}{L_i} \quad \text{s.t.} \quad 0 \le x_i \le \text{maxPay}_i,\; \sum_i x_i \le D$$

**Why Binary Search:**  
Define the required spend to bring all cards down to utilization ceiling $t$:
$$C(t) = \sum_{i \in \mathcal{E}} \max(0,\; b'_i - t \cdot L_i)$$
Because $C(t)$ is continuous, piecewise-linear, and strictly non-increasing in $t$, binary search on $t \in [f, \max_i (b'_i / L_i)]$ finds the exact optimal ceiling $t^*$ in $O(N \log(1/\epsilon))$ time without complex breakpoint bookkeeping.

**Why 80 Iterations:**  
After 80 halvings, the search interval shrinks by $2^{-80} \approx 8.3 \times 10^{-25}$—which exceeds IEEE-754 mantissa precision (53 bits) and guarantees sub-paisa convergence even for multi-crore credit limits, while running in microseconds for $N \le 20$ cards.

**Integer Paise Rounding:**  
Continuous allocations are floored to integer paise, and any leftover paise ($D - \sum \lfloor x_i \rfloor$, typically at most $N$ paise) are distributed 1 paisa at a time to the card with the highest current utilization (tie-breaking by lexicographical `accountId`), ensuring **100% deterministic, budget-exact** output.

---

### Q6. What subtle bug happens if you reserve minimum dues from the budget *without* deducting them from card balances? How did you fix it?
**Answer:**  
Suppose a user has a single card with a ₹10,000 balance, ₹2,000 minimum due, and ₹10,000 total budget (₹0 reserve).
- **Buggy approach**: Reserve ₹2,000 for minimum due → discretionary pool = ₹8,000. Run optimizer on the *original* ₹10,000 balance → allocates ₹8,000, leaving an apparent ₹2,000 "post-plan balance" even though the user paid ₹2,000 + ₹8,000 = ₹10,000! Worse, if budget was ₹12,000, the optimizer would allocate ₹10,000 on top of the ₹2,000 minimum due, **double-paying ₹2,000**.
- **CredUp's fix**: For every active account within the planning horizon, we compute `reservedMinDueForAccount = Math.min(minDue, currentBalancePaise)`, add it to `minimumDueReservePaise`, and set the card's optimizer working balance to:
  $$b'_i = \max(0,\; b_i - \text{reservedMinDueForAccount})$$
  Now discretionary allocations operate strictly on **post-minimum-due balances**, so utilization percentages, post-plan balances, and total spend are exact and never double-pay.

---

### Q7. Compare all 4 repayment strategies in CredUp: Water-Filling, Debt Avalanche, Hybrid, and Threshold-Crossing DP. When does each win?
**Answer:**

| Strategy | Mathematical Objective | Algorithm & Complexity | Best When... |
|---|---|---|---|
| **Water-Filling** | Minimize $\max_i \frac{b'_i - x_i}{L_i}$ (peak utilization) | 80-iter binary search + residual pass, $O(N)$ | One or two cards are heavily spiked (e.g., 85%–105%) and APRs are similar. |
| **Debt Avalanche** | Minimize monthly interest $\sum x_i \cdot \text{APR}_i / 1200$ | Sort by descending APR, greedy fill, $O(N \log N)$ | Card APRs differ materially (e.g., 42% vs. 28%) and utilization is already moderate. |
| **Hybrid** | Cap peak utilization at $\tau\%$ (default 50%), then minimize interest | Phase 1 Water-Filling (floor $\tau/100$) → Phase 2 Avalanche, $O(N \log N)$ | Best balanced default: eliminates high-utilization spikes first, then routes surplus to highest APR. |
| **Threshold-Crossing DP** | Maximize **count** of cards brought $\le \tau\%$ | Bounded 0/1 Knapsack DP, $O(N \cdot U_{\max})$ ($U_{\max} \le 5000$) | User has a tight budget and wants to clear as many individual cards below 50%/30% as possible. |

---

### Q8. Explain the 0/1 Knapsack DP in `ThresholdCrossingPlanner` and how you prevent memory/CPU blowups on large budgets.
**Answer:**  
Each card above target $\tau\%$ has a discrete "all-or-nothing" cost $r_i$ (paise) required to pull its post-min-due balance $b'_i$ down to $\lfloor (\tau/100) \cdot L_i \rfloor$, quantized upward to rupee unit $U$ so `costUnits = ceil(r_i / U)`.

- **DP State**: `dp[u]` stores `{ count, costPaise, utilScore, chosen[] }` for spending at most $u$ units.
- **Transition**: For each card $i$, iterate $u$ **downward** from `maxUnits` to `c.costUnits` (standard 1D 0/1 knapsack to prevent reusing the same card twice). Update `dp[u]` if the candidate strictly beats the existing state under the lexicographical comparator:
  1. Higher `count` (more cards crossed below $\tau\%$)
  2. Lower `costPaise` (cheaper way to cross the same number of cards)
  3. Higher `utilScore` ($\sum \text{beforeUtilPct}$, prioritizing riskier cards on ties)
- **Large-Budget Protection**: A naive DP table of size `discretionaryBudget / ₹100` would blow up on a ₹50,00,000 budget (50,000 units) or silently truncate budget if capped with `Math.min(units, 5000)`. Instead, CredUp **dynamically scales `effectiveGranularityRupees`** whenever `budget / (granularity * 100) > 5000`:
  $$g_{\text{eff}} = \left\lceil \frac{D}{5000 \times 100} \right\rceil$$
  This bounds the table strictly to $\le 5000$ entries while covering 100% of the user's budget.

---

### Q9. What happens in `WhatIfSimulationService` when a user simulates closing a credit card that still has an unpaid balance?
**Answer:**  
1. The cloned account's `accountStatus` is changed to `"CLOSED"` and `closedAt` is set to `analysisDate`.
2. Its `currentBalancePaise` is **NOT zeroed out**—closing a card does not erase owed debt.
3. Because `computeObservableMetrics()` sums `totalBalancePaise` over all accounts with `currentBalancePaise > 0` (regardless of `CLOSED` status), total debt stays unchanged, while removing the card's limit from the active revolving denominator **decreases `totalAvailableCreditPaise`** and **raises aggregate utilization** on remaining open cards.
4. The simulator therefore emits `OBSERVABLE_METRIC_WORSENS` and an explicit warning explaining that closing does not erase unpaid debt and shrinks available credit.

---

## Section 3: System Architecture & Codebase Structure (`graphify-out`)

### Q10. Walk through the architecture of CredUp. Why is `CredUpRepository` the highest-betweenness "God Node" in the dependency graph?
**Answer:**  
In `graphify-out/GRAPH_REPORT.md`, `CredUpRepository` has the highest centrality (21 edges, betweenness 0.021) because it acts as the **Ports-and-Adapters (Hexagonal) boundary** between domain/HTTP logic and storage:
- `createApp(deps: AppDependencies)` accepts any `CredUpRepository` implementation via dependency injection.
- **`PrismaRepository`** persists to PostgreSQL via Prisma ORM (production/local DB mode).
- **`InMemoryRepository`** provides a zero-dependency fallback (bounded to 500 sessions via LRU eviction) so the app and all unit tests run cleanly without PostgreSQL.
- The dependency graph has **zero import cycles**: `apps/web` and `apps/api` both depend one-way on `@credup/shared-types`, and domain services (`CreditXRayService`, `PaydownOptimizerService`, etc.) are pure classes with no Express or Prisma imports.

---

### Q11. Why share Zod schemas in `packages/shared-types` instead of duplicating types between backend and frontend?
**Answer:**  
Putting Zod schemas + inferred TypeScript types in `@credup/shared-types` guarantees compile-time and runtime contract parity across the API boundary. Whenever we updated a domain contract—such as adding `"INCOMPLETE_MINIMUM_DUE_DATA"` to `StrategyPlanResult["status"]` or adding `draftText` to `UpdateDisputeSchema`—both `apps/api` and `apps/web` immediately typecheck against the exact same schema.

---

## Section 4: Database, Security, Privacy & RBI Compliance

### Q12. How does CredUp prevent sensitive PII (PAN, Aadhaar, OTP, passwords) from entering the system via JSON import? What Zod pitfall did you avoid?
**Answer:**  
**The Zod Pitfall:** If you write `z.object({...}).strict().superRefine(...)`, Zod's `.strict()` check runs *before* `.superRefine()` and aborts with a generic *"Unrecognized key(s)"* error—making a custom PII error message unreachable, and missing nested objects if only checked at root.

**CredUp's Solution:** We replaced `.strict()` with `.passthrough().superRefine(...)` paired with a shared helper `validateAllowedAndNoForbiddenKeys(val, allowedKeys, ctx)` applied to `CreditReportImportSchema`, `NormalizedAccountInputSchema`, and `NormalizedEnquiryInputSchema`:
1. Any key matching the case-insensitive forbidden set (`pan`, `aadhaar`, `aadhar`, `password`, `otp`, `bureaupassword`, `cvv`, `pin`) immediately emits a targeted `custom` issue: *"Prohibited sensitive field '<key>' is not accepted by CredUp."*
2. Any remaining unrecognized key is still rejected with *"Unrecognized key '<key>' is not allowed in CredUp schema v1.0."*
This guarantees both strict schema enforcement and explicit PII rejection at root and nested account/enquiry levels.

---

### Q13. What database concurrency and security bugs existed in `PrismaRepository`, and how were they fixed?
**Answer:**  
1. **Multi-Session `P2002` Primary Key Collision**: Synthetic persona fixtures use static account/enquiry IDs like `util_acc_1`. When two sessions loaded the same persona in PostgreSQL, the second insert failed with a unique primary key violation (`P2002`). **Fix:** Namespace child IDs as `${reportId}::${id}` on write (`scopeChildId`) and strip the prefix on read (`unscopeChildId`).
2. **Broken Foreign Keys on Re-Analysis**: `saveDiagnosis()` originally did `deleteMany` + `createMany` on `CreditFinding`, which wiped `dismissed` flags and nullified `RoadmapAction.findingId` / `Dispute.findingId` (`onDelete: SetNull`). **Fix:** Upsert each finding (preserving `dismissed`) and delete only stale IDs not present in the new diagnosis.
3. **Incomplete Session Rehydration**: `getSession()` originally returned `latestDiagnosis: null` and `plans: []` from Postgres, and dropped `Simulation.directionalLabel` / `summaryExplanation`. **Fix:** Added missing columns + `@@index` declarations to `prisma/schema.prisma`, queried `findings` and `plans` in `getSession()`, and reconstructed full domain objects.
4. **Cross-Session IDOR & Analytics Leakage**: `updateFindingDismissed` and `updateRoadmapAction` updated by bare `id` without checking `sessionId`, and `GET /analytics/summary` returned events across all sessions. **Fix:** Converted to `updateMany` scoped by `{ id, sessionId }` and scoped `listAnalyticsEvents(limit, sessionId)` + `resetSession()` strictly by `sessionId`.

---

### Q14. How does the RBI 30-day dispute clock work, and why doesn't generating a draft start it?
**Answer:**  
Under the RBI Credit Information Companies framework, the overall dispute resolution window is **30 calendar days** (21 days for the Credit Institution + 9 days for the CIC), with potential ₹100/calendar-day delay compensation.
- Generating a draft inside CredUp does **not** file a complaint with a bank or bureau—CredUp never auto-submits disputes. Starting a timer on a draft would mislead the user into thinking a legal clock is running.
- `computeDisputeTimeline()` enforces `timerStarted = false` while `status === "DRAFT"` or `submittedAt === null`.
- Only after the user manually submits the dispute externally and records the actual `submittedAt` date + `acknowledgementReference` (`POST /disputes`) does the UTC calendar-day counter begin, flagging `isPotentiallyDelayed = true` if `!isClosed && elapsed > 30`.

---

### Q15. How do you prevent the AI Coach (`AiCoachService`) from hallucinating financial math or leaking user PII?
**Answer:**  
1. **Zero Math Delegation**: The LLM never computes utilization, balances, optimizer allocations, or score points. All numbers come from deterministic TypeScript services.
2. **Minimal Grounded Payload**: Only 5–6 structured fields (`ruleCode`, `factor`, `severity`, `title`, `recommendedAction`) are ever passed to the optional OpenAI adapter (`temperature: 0.2`, `max_tokens: 180`). Raw reports, account numbers, names, and balances are never sent.
3. **Graceful Deterministic Fallback**: If `LLM_PROVIDER !== "openai"`, `LLM_API_KEY` is unset, or the HTTP call fails, `AiCoachService` seamlessly returns a vetted deterministic template explanation and tags `source: "DETERMINISTIC_TEMPLATE"`.

---

### Q16. How does `AnalyticsService` measure the North Star metric (`meaningfulActionRate30dPct`) while protecting user privacy?
**Answer:**  
- **Allowlist Sanitizer**: `sanitizeAnalyticsProperties()` drops every key not in `ALLOWED_EVENT_PROPERTIES` and actively blocks `PROHIBITED_KEYS` (`pan`, `aadhaar`, `accountnumber`, `balance`, `creditlimit`, `drafttext`, etc.) before saving or forwarding to PostHog.
- **True 30-Day Rolling Window**: `getSummary()` filters events by `Date.parse(ev.createdAt) >= Date.now() - 30 * 86_400_000`. A session is "activated" if it logged `diagnosis_viewed` in the last 30 days, and counted as having a meaningful action if it also logged `action_user_reported_completed`, `action_verified_completed`, or `dispute_submission_recorded` in that 30-day window.

---

## Section 5: Frontend Engineering, State Management & UX

### Q17. What frontend state bugs did you fix in the Next.js app?
**Answer:**  
1. **Cold-Session Boot Race**: On first load, `CredUpApp` originally called `getCurrentReport()`, `getRoadmap()`, and `listDisputes()` in parallel via `Promise.all()`. On a brand-new session, all three hit `ensureCurrentReport()` concurrently, racing to seed the default persona. **Fix:** `await credupApi.getCurrentReport()` first, then `Promise.all([getRoadmap(), listDisputes()])`.
2. **Stale Component State on Persona Switch**: Switching personas or importing a JSON report kept old local state (`result`, `selectedAccountId`, `summaryExp`, `tcResult`) mounted inside child views. **Fix:** Keyed every view by `key={report.id}` so React cleanly resets view state whenever the active report changes.
3. **Cryptographic Session IDs**: Replaced `Math.random().toString(36)` with `crypto.randomUUID()` for `credup_session_id`.
4. **Editable Dispute Drafts & Complete Workflows**: Replaced read-only `<pre>` dispute drafts with an editable `<textarea>` + `PATCH /disputes/:disputeId` persistence + copy button; wired `listSimulations()` history in `SimulatorView`; wired `markFindingOpened()` telemetry in `XRayView`; and handled `INCOMPLETE_MINIMUM_DUE_DATA` with a confirmation guardrail banner in `OptimizerView`.

---

### Q18. What accessibility and responsive design techniques are used in the frontend?
**Answer:**  
- **Accessible Form Validation**: Native `:user-invalid` CSS paired with a global `blur`/`input`/`invalid` listener in `CredUpApp` that syncs `aria-invalid="true|false"` for screen readers.
- **Container-Query Responsive Tables (`.credup-table-wrapper`)**: Uses CSS `container-type: inline-size` and `@container (width < 640px)` to transform wide financial tables into stacked key-value cards on narrow viewports, using `data-label` pseudo-elements so screen-reader and mobile usability stay intact.
- **WAI-ARIA Tabs & Non-Color Indicators**: Strategy tabs use `role="tablist"`, `role="tab"`, `aria-selected`, and a structural bottom underline (`::after`) so active state never relies on color alone; severity badges pair icons + text labels.

---

## Section 6: System Design & V2 Scaling Follow-Ups

### Q19. If CredUp scales to 100,000+ concurrent users with real bureau integrations in V2, what changes would you make?
**Answer:**  
1. **Auth & Session Security**: Replace the client-generated `x-credup-session` header with proper OAuth2/JWT authentication (HttpOnly secure cookies) tied to `User.id`, with row-level authorization on every repository query.
2. **Distributed Rate Limiting & Caching**: Move `express-rate-limit` from in-memory store to Redis, and disable `InMemoryRepository` in production (enforcing PostgreSQL + read replicas).
3. **Licensed Bureau / Account Aggregator (AA) Ingestion**: In India, integrate via an RBI-licensed Account Aggregator or authorized CIC consent flow with explicit user consent artifacts, encrypted-at-rest storage (KMS envelope encryption), and strict retention/deletion policies.
4. **Multi-Month Dynamic Repayment Optimizer**: Upgrade the single-cycle optimizer to a multi-period cash-flow planner that models compounding average-daily-balance interest, statement closing dates vs. due dates, and recurring monthly budgets.
5. **Async Jobs & Observability**: Offload PostHog forwarding, scheduled due-date notifications (email/push/WhatsApp), and 30-day RBI dispute deadline alerts to a durable job queue (e.g., BullMQ / Cloud Tasks) with OpenTelemetry tracing.
