# CredUp — Product Requirements Document (PRD)

> **Version:** 1.0  
> **Status:** Approved V1 scope  
> **Product:** CredUp  
> **Backend:** Node.js + TypeScript + Express  
> **Primary users:** People in India who want to understand and improve their credit health

## 1. Product Objective

Build a responsive web application that helps a user:

1. Understand the credit information available in their report.
2. Identify report issues and behaviours worth reviewing.
3. Simulate the measurable effects of possible account actions.
4. Allocate a repayment budget responsibly using transparent algorithms.
5. Follow a personalized improvement roadmap.
6. Track actions and credit-report disputes.

The application does not calculate an official bureau score, reverse-engineer scoring weights or promise score improvement.

## 2. Goals

### Product goals
- Turn credit-report information into understandable explanations.
- Convert explanations into realistic actions.
- Make repayment recommendations transparent and affordable.
- Help users keep track of follow-through.
- Demonstrate product adoption and user journeys through analytics.

### Engineering goals
- Build the calculation core as deterministic TypeScript modules.
- Validate all user and JSON inputs.
- Keep the backend modular and testable.
- Persist core records in PostgreSQL.
- Instrument privacy-safe product events.

## 3. Non-Goals

- Computing or predicting an official CIBIL/Experian/Equifax/CRIF score.
- Providing guaranteed score increases, loan approval or rate changes.
- Retrieving real bureau data in V1.
- Scraping bureau websites or storing bureau login credentials/OTPs.
- Executing payments or UPI transactions.
- Automatically sending disputes or contacting lenders.
- Providing legal, debt-settlement or individualized investment advice.
- Building a native iOS/Android app.
- Building or training an ML credit-scoring model.

## 4. Personas

### P1 — New-to-Credit Beginner
Needs to understand how to establish a responsible credit history. May have no score or a “no history” state. Do not represent no-history as a numeric score or as a poor score.

### P2 — Utilization-Trapped User
Has revolving balances that are high relative to one or more credit limits. Needs card-level and aggregate calculations plus a safe repayment plan.

### P3 — Delinquency-Recovery User
Has overdue/DPD or settled records. Needs to distinguish accurate records from incorrect ones and build consistent payment habits.

### P4 — Report-Error User
Believes a tradeline, balance, payment marker or account status is inaccurate. Needs an evidence checklist, an editable dispute draft and status tracking.

## 5. Core User Stories and Acceptance Criteria

### Epic A — Onboarding and Profile Input

**US-A1: Load a demo persona**  
As a demo user, I want to select a sample persona so that I can explore the product immediately.

Acceptance criteria:
- Four synthetic personas are available.
- Selecting a persona loads its report, accounts, payment history and sample issues.
- Switching persona replaces the active demo dataset without mixing records.
- Every persona is visibly labelled as synthetic/demo data.

**US-A2: Enter a manual credit profile**  
As a user, I want to enter account details manually so that I can test the product without connecting a bureau.

Acceptance criteria:
- Required numeric fields are validated.
- Credit limits and balances cannot be negative.
- Outstanding balance cannot exceed a limit without a warning; it may be allowed if the report genuinely shows an over-limit position.
- Missing values are represented as unknown, not silently converted to zero.
- The app identifies the report source and date.

**US-A3: Import normalized JSON**  
As a user, I want to upload a synthetic JSON report so that I can test custom scenarios.

Acceptance criteria:
- Only the documented CredUp JSON schema is accepted.
- Invalid fields return actionable validation messages.
- File size and record count are limited.
- Raw report files are not sent to analytics.
- The importer does not accept credentials, PAN or Aadhaar as necessary fields.

### Epic B — Credit X-Ray

**US-B1: View credit-health diagnosis**  
As a user, I want a clear summary of my credit-health factors.

Acceptance criteria:
- The app shows reported score and score date only when included in the input.
- The app displays factor labels and explanations based on available evidence.
- The app never displays invented point deductions or predicted bureau points.
- Each warning links to the account or report field that triggered it.
- Missing data is clearly labelled.

**US-B2: Review report anomalies**  
As a user, I want possible data inconsistencies highlighted.

Acceptance criteria:
- Duplicate detection is labelled “possible duplicate” until confirmed.
- Contradictory status fields can trigger an inconsistency flag.
- A zero balance on an active account alone does not trigger an error.
- A settled account is explained and flagged for review, not automatically called incorrect.
- The user can dismiss or mark an issue for dispute review.

### Epic C — What-If Simulator

**US-C1: Simulate a card paydown**  
As a user, I want to see how a payment changes my account metrics.

Acceptance criteria:
- The simulation computes exact before-and-after balances.
- Per-card and aggregate utilization are recalculated.
- Payment cannot exceed the outstanding balance unless the input model explicitly supports a credit balance/refund.
- No score prediction is generated.
- The output explains that bureau reflection depends on lender reporting and bureau processing.

**US-C2: Simulate account closure/opening**  
As a user, I want to understand observable consequences of an account change.

Acceptance criteria:
- Available credit and utilization are recalculated.
- The app may show a descriptive average age of included accounts, clearly labelled.
- The app does not present this statistic as the bureau's official age-of-credit calculation.
- The user sees a caution about potential changes to the credit profile, not an exact score impact.

### Epic D — Paydown Optimizer

**US-D1: Check budget feasibility**  
As a user, I want the system to reserve minimum amounts due before suggesting discretionary repayments.

Acceptance criteria:
- User budget is explicitly defined as inclusive of minimum dues due in the planning period.
- The system computes minimum-due reserve.
- If budget is lower than the reserve, result status is `INSUFFICIENT_BUDGET`.
- No discretionary optimizer allocation is returned in the insufficient-budget case.
- The UI explains the shortfall and recommends contacting the issuer where appropriate.

**US-D2: Compare utilization-balancing plan**  
As a user, I want to reduce the highest individual utilization ratio in a transparent way.

Acceptance criteria:
- Water-filling allocation minimizes the maximum post-payment utilization among eligible cards, within the available discretionary budget.
- No allocation exceeds a card's balance.
- All allocations sum to the amount actually allocated.
- Unallocated remainder is shown.
- The result includes step-by-step reasoning.

**US-D3: Compare debt-avalanche plan**  
As a user, I want to prioritize expensive revolving debt.

Acceptance criteria:
- Cards are sorted by APR descending when APR is supplied.
- Missing APR values are not guessed.
- Interest savings are labelled estimates and show the assumption used.
- If APR data is incomplete, the UI warns that the comparison is partial.

**US-D4: Compare hybrid plan**  
As a user, I want a strategy that addresses high utilization and then expensive debt.

Acceptance criteria:
- The threshold is configurable and labelled as a CredUp heuristic.
- The algorithm first applies available surplus to eligible cards above the configured threshold using water-filling.
- Remaining cash is allocated by debt avalanche.
- Minimum-due reserve is applied before either step.

### Epic E — Roadmap and Reminders

**US-E1: Receive a personalized roadmap**  
Acceptance criteria:
- Roadmap recommendations are based on the user's report evidence and persona.
- Each action has a priority, explanation, target date and status.
- The app does not promise a specific score result or time-to-score-improvement.
- Users can mark actions as planned, reported complete or verified complete where evidence is available.

**US-E2: Create a payment reminder**  
Acceptance criteria:
- User can set reminder date and label.
- Reminder is clearly a reminder, not a payment instruction.
- The app does not initiate payment.
- Due-date reminders take priority over bureau reference-date suggestions.

### Epic F — Dispute Kit

**US-F1: Generate dispute draft**  
Acceptance criteria:
- User selects an issue and supplies their explanation.
- The app creates an editable draft with placeholders for account identifiers and supporting evidence.
- The draft is not marked as submitted automatically.

**US-F2: Track filed complaint**  
Acceptance criteria:
- User must enter actual submission date and acknowledgement/reference number to start the clock.
- The app shows the overall 30-calendar-day period and the 21-day CI / nine-day CIC process guidance.
- The app does not claim to determine legal entitlement to compensation.
- Possible delayed resolution is flagged for user review.
- Rejected complaints can still be tracked with the stated reasons and status.

### Epic G — Analytics

**US-G1: Track product events**  
Acceptance criteria:
- Events include persona selection, diagnosis viewed, simulation run, plan generated, action planned/completed, dispute draft generated and complaint submitted.
- Events do not include direct identifiers or raw financial data.
- Local event logging works if PostHog is not configured.
- Analytics distinguishes planned, reported-complete and verified-complete actions.

## 6. Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Load four synthetic personas | Must |
| FR-02 | Manual account entry | Must |
| FR-03 | Validated JSON import | Must |
| FR-04 | Rule-based Credit X-Ray | Must |
| FR-05 | Report anomaly flags with evidence | Must |
| FR-06 | Paydown What-If simulation | Must |
| FR-07 | Account open/close simulation | Should |
| FR-08 | Minimum-due feasibility guardrail | Must |
| FR-09 | Water-filling optimizer | Must |
| FR-10 | Debt-avalanche optimizer | Must |
| FR-11 | Hybrid optimizer | Must |
| FR-12 | 30/60/90-day roadmap | Must |
| FR-13 | Payment reminders (in-app) | Should |
| FR-14 | Dispute draft and manually recorded tracker | Must |
| FR-15 | Privacy-safe analytics | Must |
| FR-16 | Optional AI explanations | Could |
| FR-17 | Live bureau integration | Out of scope |
| FR-18 | Payment execution | Out of scope |

## 7. Non-Functional Requirements

- **Correctness:** Financial calculations must be deterministic and unit-tested.
- **Performance:** Typical demo persona analysis and simulation should return within 500 ms on a local development environment, excluding network/API latency.
- **Reliability:** The backend returns structured errors and never silently accepts invalid numeric data.
- **Security:** Secrets stay server-side; passwords are hashed; sensitive fields are excluded from logs and analytics.
- **Privacy:** Synthetic data is the default. Any real-data use requires a separate approved data-handling design.
- **Accessibility:** Keyboard operation, visible focus states, labels and adequate contrast.
- **Maintainability:** Business rules are isolated from HTTP controllers and UI components.
- **Portability:** Local development can run with documented environment variables and database migrations.

## 8. Data and Validation Requirements

- Money is stored as integer minor units (paise) or integer rupees with explicit precision rules; do not use binary floating point for financial totals.
- APR is stored as a decimal percentage with documented annual basis.
- Dates use ISO 8601 and a documented timezone policy.
- Unknown values remain `null`/unknown, not zero.
- Credit account identifiers are masked or synthetic in demos.
- Duplicate detection is a warning requiring user confirmation.

## 9. Analytics Definitions

**Activation:** User loads or imports a profile and opens the completed diagnosis.

**Meaningful Credit Action Rate (30-day):** Number of activated users who complete at least one qualifying credit-health action within 30 days / number of activated users eligible for the full 30-day observation window.

Qualifying actions include a completed repayment plan action, payment reminder setup, verified report correction submission, or completion of an educational/administrative action that is relevant to the user's diagnosis. A simulation alone is not an action completed.

**Action status hierarchy:** `RECOMMENDED → PLANNED → USER_REPORTED_COMPLETED → VERIFIED_COMPLETED`.

## 10. Release Acceptance Criteria

V1 is ready for demonstration when:
- All four personas load consistently.
- Credit X-Ray outputs stable findings for labelled fixtures.
- Simulator metrics match independently calculated expected results.
- Water-filling, avalanche and hybrid pass unit tests, including insufficient-budget and rounding edge cases.
- No strategy allocates more than the available discretionary budget or account balance.
- Dispute countdown starts only after a recorded submission date.
- Analytics events do not include prohibited sensitive fields.
- Documentation, local setup instructions and demo script are complete.
