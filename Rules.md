# CredUp — Product and Calculation Rules

> **Version:** 1.0  
> **Purpose:** Single source of truth for deterministic business rules used by the V1 backend.

## 1. Rule Categories

CredUp rules are divided into:

1. Data validation rules.
2. Credit-health diagnostic heuristics.
3. What-if simulation rules.
4. Paydown optimizer rules.
5. Roadmap and dispute rules.
6. Analytics and privacy rules.

Every rule must have a stable identifier, a description, inputs, output, severity and automated tests.

## 2. Global Principles

- Never infer missing data as zero.
- Never create an official score or point impact.
- Never claim a heuristic threshold is a bureau rule.
- Never recommend discretionary paydown before accounting for minimum dues in the planning period.
- Never allocate more than the available budget or an account's balance.
- Never claim a dispute draft was submitted.
- Never place sensitive personal or account data in analytics events.

## 3. Numeric and Money Handling

- Store money as integer paise, or integer rupees when the product's input precision is restricted to whole rupees.
- Use decimal arithmetic or integer arithmetic for ratios and allocations.
- Avoid JavaScript binary floating-point arithmetic for money totals.
- Convert to formatted INR only at the UI boundary.
- Round displayed percentages consistently (for example, one decimal place) while retaining full internal precision.
- Record the precision and rounding method in tests.

## 4. Credit Utilization Rules

### 4.1 Per-card utilization

For an eligible revolving account with a positive credit limit:

`perCardUtilizationPct = (currentBalance / creditLimit) * 100`

Eligibility:
- Account type is a revolving credit facility supported by the normalized schema.
- `creditLimit` is known and greater than zero.
- Balance is known.
- Account is not excluded by a product rule.

If the credit limit is zero or unknown, utilization is `UNKNOWN`, not zero.

A card may legitimately be above 100% utilization. Preserve the value and show an over-limit warning rather than clamping it to 100%.

### 4.2 Aggregate utilization

`aggregateUtilizationPct = (sum(eligibleBalances) / sum(eligibleLimits)) * 100`

Only accounts with valid limits and balances are included. The UI must show how many accounts were included and identify excluded accounts.

### 4.3 Product thresholds

Default V1 heuristic thresholds may be:
- Below 30%: `LOWER_UTILIZATION` label.
- 30% to below 50%: `MODERATE_UTILIZATION` label.
- 50% to below 70%: `HIGH_UTILIZATION` label.
- 70% or above: `VERY_HIGH_UTILIZATION` label.

These are CredUp diagnostic heuristics only. They are not official CIBIL cutoffs, guarantee score movement or prove that one threshold is optimal for every user. Make thresholds configurable and include the threshold version in results.

## 5. Credit X-Ray Rules

### 5.1 Payment history

Inputs may include payment status, days-past-due history and dates. If no payment history is present, show `INSUFFICIENT_DATA`.

- Reported overdue or DPD entries are surfaced with account and period evidence.
- Do not infer that a user missed a payment if the report data is absent.
- Distinguish an accurate negative record from a potential reporting error.
- Recommend contacting the lender when the user believes the record is inaccurate.

### 5.2 Credit age

- Calculate account age from `openedAt` and a defined analysis date when available.
- Show age as a descriptive statistic.
- If an open-account average is displayed, label it `Average age of open accounts in this dataset`.
- Do not claim it exactly reproduces a bureau's age-of-credit feature or weight.
- Closed accounts should not be silently deleted from historical report data.

### 5.3 Enquiries

- Count enquiries in configurable lookback windows.
- Default demo windows may include 90 and 180 days for product analysis, not as asserted bureau scoring windows.
- Distinguish hard/credit enquiries from other enquiry types when source data permits.
- If enquiry type is unknown, label it unknown rather than assuming it is a hard enquiry.
- Avoid telling users to avoid every credit application; explain that unnecessary repeated applications can create additional enquiries.

### 5.4 Credit mix

- Describe the secured/unsecured account mix if data is available.
- Do not advise opening a new loan simply to diversify credit mix.
- Do not calculate a credit-mix point contribution.

### 5.5 BNPL and new credit facilities

- Treat BNPL as a reported account only when it appears in the report or validated input.
- Do not claim every BNPL product is reported or has the same score effect.
- A newly opened reported account may change the descriptive account profile and enquiry information; do not assign an exact score penalty.

## 6. Report Anomaly Rules

Possible rule codes:

| Rule code | Condition | Output |
|---|---|---|
| `POSSIBLE_DUPLICATE_TRADELINE` | High-confidence match across lender, masked reference, type and dates | Review warning |
| `CONTRADICTORY_ACCOUNT_STATUS` | Explicit status fields conflict in the same normalized record | Data inconsistency |
| `CLOSED_ACCOUNT_WITH_OPEN_STATUS` | Source explicitly says closed and active simultaneously | Review warning |
| `HIGH_CARD_UTILIZATION` | Per-card utilization above configured threshold | Credit-health warning |
| `OVERDUE_REPORTED` | Source reports overdue amount or DPD | Payment-history finding |
| `SETTLED_STATUS_PRESENT` | Account status is settled | Educational warning; not automatically an error |
| `MISSING_CREDIT_LIMIT` | Revolving balance exists but limit is missing | Incomplete data |
| `UNKNOWN_REPORT_DATE` | Report date missing | Freshness warning |

Important safeguards:
- A zero balance on an active account is not an anomaly by itself.
- A settled status is not an error by itself.
- A closed account appearing in a historical report is not an error by itself.
- Duplicate matching is probabilistic; never auto-delete a tradeline.
- Require user review before creating a dispute draft.

## 7. What-If Simulation Rules

### 7.1 Baseline and copy

- Simulations run against an immutable snapshot of a report.
- Actions are applied to a copy, never the stored baseline.
- Store the baseline report ID and simulation schema version.

### 7.2 Paydown action

For account `i`:
- `newBalance = max(0, oldBalance - paymentAmount)`
- `paymentAmount` must be non-negative.
- `paymentAmount` cannot exceed the outstanding balance in V1.
- Recalculate per-card and aggregate utilization.

### 7.3 Account closure action

- Mark the hypothetical account closed in the simulation only.
- Recalculate available revolving credit from remaining eligible accounts.
- Recalculate aggregate utilization.
- Recalculate descriptive average age of open accounts only if dates are available.
- Show a caution if available credit decreases or aggregate utilization increases.
- Do not claim an exact official score effect.

### 7.4 New account action

- Add the hypothetical account only to the simulation copy.
- Require valid account type and opening date.
- If a limit is unknown, do not include it in utilization denominator.
- Show that new credit may create an enquiry or change account-age descriptions only when those facts are explicitly part of the scenario.

### 7.5 Directional labels

Permitted labels:
- `OBSERVABLE_METRIC_IMPROVES`
- `OBSERVABLE_METRIC_WORSENS`
- `MIXED_EFFECT`
- `NO_MATERIAL_OBSERVABLE_CHANGE`
- `INSUFFICIENT_DATA`

Do not label these as exact score impact. A short explanation must name the metric that improved or worsened.

## 8. Paydown Optimizer Rules

### 8.1 Input contract

Required:
- `availableBudget` — total cash the user says is available for the planning period, including amounts needed for minimum dues.
- Credit cards with `balance` and `creditLimit`.

Optional:
- `minimumDue`, `dueDate`, `apr`, user reserve, selected strategy and threshold settings.

Validation:
- Budget and balances cannot be negative.
- Credit limits must be positive to participate in utilization calculations.
- Minimum due cannot be negative.
- APR must be within a configured valid range.
- Unknown APR is never replaced with a guessed rate.

### 8.2 Minimum-due reserve guardrail

`minimumDueReserve = sum(minimumDue for accounts whose dueDate falls within the planning horizon and are not marked paid)`

`discretionaryBudget = availableBudget - minimumDueReserve - protectedCashReserve`

If `discretionaryBudget < 0`:
- Return `INSUFFICIENT_BUDGET`.
- Return the shortfall amount.
- Do not run utilization or APR allocation.
- Show that the user should prioritize required dues and contact the issuer if they cannot meet them.

If due dates or minimum dues are missing:
- Mark the guardrail as incomplete.
- Do not imply that all minimum dues have been reserved.
- For the demo, require the user to confirm whether the supplied minimum-due data is complete before showing a “safe to optimize” result.

### 8.3 Water-Filling / Utilization Balancer

**Objective:** Minimize the maximum post-allocation individual-card utilization ratio across eligible accounts, subject to the discretionary budget and account balances.

For card `i`:
- Initial utilization: `u_i = balance_i / limit_i`.
- Payment required to reduce card to utilization level `t`: `p_i(t) = max(0, balance_i - (t * limit_i))`.
- Total required at level `t`: `P(t) = sum(p_i(t))`.

Find the lowest feasible `t` such that `P(t) <= discretionaryBudget`, using binary search over `[0, max(initial utilization)]`. Apply each `p_i(t)` as the card allocation. If budget exceeds all outstanding balances, allocate no more than balances and show leftover cash unallocated.

Implementation notes:
- Use decimal-safe arithmetic or integer paise with deterministic rounding.
- Resolve residual paise deterministically without violating balance limits.
- Exclude accounts without valid limits from utilization balancing and explain the exclusion.
- Return before/after utilization, allocation amount and post-allocation maximum utilization.

Water-filling is not the same as maximizing the number of cards below a target threshold. A separate threshold-crossing planner would require a different objective and algorithm.

### 8.4 Debt Avalanche

**Objective:** Minimize estimated interest cost by allocating discretionary repayment to the highest-APR eligible revolving balance first.

Steps:
1. Filter to accounts with positive balances and valid APR.
2. Sort APR descending.
3. Use a stable tie-breaker (for example, higher balance, then account ID).
4. Allocate until the budget or account balance is exhausted.
5. Show accounts excluded due to missing APR.

Estimated monthly interest reduction may be displayed as:

`estimatedMonthlyInterestReduction = allocatedPrincipal * (APR / 100) / 12`

This is a simplified estimate assuming a stable balance and a nominal annual rate. Actual card interest depends on issuer terms, average daily balance, payment timing, fees and grace-period conditions. Label it as an estimate, not a guaranteed saving.

### 8.5 Hybrid Strategy

**Objective:** Balance high-utilization risk signals with interest cost.

Steps:
1. Reserve minimum dues and protected cash.
2. Identify eligible cards above a configurable `criticalUtilizationThreshold` (demo default: 50%, explicitly a product heuristic).
3. Apply water-filling among those high-utilization cards until they are at/below the configured threshold or the available budget is exhausted.
4. Allocate remaining discretionary budget using debt avalanche.
5. Return each phase and its rationale separately.

The 50% threshold is not an official bureau cutoff. It must be configurable and labelled.

### 8.6 Optional Threshold-Crossing Planner (Post-V1 or stretch)

Objective: maximize the number of cards brought below a configurable target ratio with a limited budget.

This is a different optimization problem from water-filling. For a simple bounded portfolio, compute each card's required payment to cross the target and use a budgeted selection algorithm (such as dynamic programming in coarse currency units) to maximize the number of cards crossing. Tie-break by lowest spend and then by highest utilization. The UI must disclose currency-unit granularity and target-threshold assumptions.

## 9. Reporting Calendar Rules

RBI's 2025 CIC amendment establishes reference dates of the 9th, 16th, 23rd and last day of each month, effective 1 July 2026. Incremental reporting for the three in-month dates is due within four calendar days. The month-end full file is due by the fifth day of the next month. The incremental data categories include borrower-initiated changes such as repayment and outstanding-balance changes, as well as overdue/DPD changes.

Product rules:
- Show reference dates as reporting context, not guaranteed bureau update dates.
- Show the relevant submission window as a regulatory expectation for credit institutions, not a promise of bureau refresh.
- Never advise missing a contractual due date to meet a reporting reference date.
- Payment due date and issuer processing time always take priority.
- User-facing text must say that lender processing and bureau refresh timing can vary.

## 10. Roadmap Rules

- Roadmap actions must map to a finding, user goal or educational need.
- Actions must be phrased as tasks the user can control.
- Do not use “increase score by X points” as a task outcome.
- Long-term actions may include maintaining on-time payment habits and reviewing account information periodically.
- Do not recommend unnecessary new credit.
- A secured card may be presented as an educational option for a thin/no-file user, not as a required action.
- “Settled” status requires explanation and lender confirmation; do not promise conversion to “closed.”

## 11. Dispute Rules

- A dispute draft is not a submitted complaint.
- The timer starts only after the user records the actual submission date and acknowledgement/reference number or other evidence.
- Display the overall 30-calendar-day period.
- Explain the 21-day credit-institution and nine-day CIC allocation as the RBI framework's division of responsibility.
- The ₹100-per-calendar-day framework applies to delay beyond the overall period, subject to the applicable directions and apportionment of responsibility.
- CredUp does not decide whether compensation is owed or which entity is liable.
- Rejected disputes must still be recorded with the stated reason where the user has it.
- Store a dated status history rather than overwriting the only status.

## 12. Analytics Rules

### Allowed example events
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

### Prohibited analytics properties
- PAN/Aadhaar.
- Full account numbers.
- Name, email, phone or address.
- Raw report text or raw JSON.
- Exact account balances or limits unless a reviewed analytics use case explicitly allows aggregation and anonymization.
- Complaint documents or lender correspondence.

Use a pseudonymous user/demo-session identifier and coarse event properties only.

## 13. Regulatory Reference Notes

- RBI Credit Information Companies Amendment Directions, 2025: [official RBI notification](https://www.rbi.org.in/Scripts/NotificationUser.aspx/www.mastercirculars.rbi.org.in/Scripts/Scripts/NotificationUser.aspx?Id=13189).
- RBI Credit Information Companies Directions updated 1 July 2026: [official RBI directions](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12926&Mode=0).
- RBI compensation framework: review the relevant customer-service/compensation paragraphs in the current directions and [RBI notification](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12926&Mode=0).
- CIBIL credit report and score factors: [CIBIL FAQ brochure](https://www.cibil.com/faq-brochure).
- Existing CIBIL simulator: [CIBIL Score Simulator FAQ](https://www.cibil.com/faq/score-simulator).

These rules are product-engineering references, not a substitute for legal/compliance review before production use.
