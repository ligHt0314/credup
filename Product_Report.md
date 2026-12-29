# CredUp — Product Report

> **Product:** CredUp  
> **Category:** Credit-health improvement and financial education  
> **Primary market:** India  
> **Document status:** V1 product and implementation blueprint  
> **Backend decision:** Node.js + TypeScript + Express (Java/Spring Boot is not part of this project)  
> **Last reviewed:** 26 December 2026

---

## 1. Executive Summary

CredUp is an action-first credit improvement platform that helps people understand their credit reports, identify behaviours or data issues that may be affecting their credit profile, compare possible actions, and follow a practical plan to improve their credit health over time.

Most credit-checking experiences start and end with a score and a report. CredUp is designed around the next question a user has: **“What should I do next, and how can I do it responsibly?”**

The product turns credit-report information and user-provided financial inputs into:

1. **Explainable diagnosis:** Clear descriptions of credit-health factors and possible report inconsistencies.
2. **What-if simulations:** Exact before-and-after calculations for observable account metrics, without pretending to predict a bureau's proprietary score.
3. **Paydown planning:** Transparent repayment allocation strategies that account for minimum payments, card utilization, APR and the user's available budget.
4. **Personalized roadmaps:** Appropriate next steps for different credit situations.
5. **Progress and dispute tracking:** A way to follow through and see whether actions were completed and whether a refreshed report reflects changes.

CredUp does **not** calculate or reverse-engineer an official CIBIL score. It passes through a reported score when one is supplied by an authorized source and independently calculates observable measures such as balances, limits and utilization. It does not guarantee a score increase, loan approval or a lender's decision to update a record.

The V1 is a working prototype using synthetic personas and validated manual/JSON input. It is designed to demonstrate the product and its engineering logic without requiring live bureau credentials, production credit-data partnerships or real payment execution.

## 2. Product Vision

### Vision statement

Help every user understand their credit profile and take informed, affordable, measurable actions that support healthier credit behaviour.

### Product promise

**Understand your credit. Know your next move. Follow through.**

### Core product loop

`Diagnose → Simulate → Optimize → Track`

- **Diagnose:** Explain what the current report shows.
- **Simulate:** Show how a proposed action changes measurable account information.
- **Optimize:** Compare responsible ways to allocate a limited repayment budget.
- **Track:** Help the user complete actions, resolve report issues and review updated information.

The loop is deliberately action-focused. CredUp should not reward users for taking on unnecessary credit, making unaffordable repayments or checking a score repeatedly without improving their financial habits.

## 3. Problem Statement

People who want to improve their credit score commonly face four gaps:

### 3.1 Cause-and-effect visibility gap

A user may see a score change but not understand which reported account, payment history, balance or enquiry deserves attention. A report contains information, but it can be difficult for a non-expert to interpret.

### 3.2 Action-selection gap

Generic advice such as “pay bills on time” or “keep utilization low” does not tell a user what to do first when they have multiple cards, different due dates, limited cash and competing financial obligations.

### 3.3 Safe-decision gap

Users may consider closing an old card, applying for another credit product, paying down one card, or disputing an entry without understanding the measurable consequences. CredUp should help them inspect observable consequences before taking action.

### 3.4 Follow-through gap

Users may receive advice but fail to act, miss a payment reminder, or forget to follow up on an incorrect report entry. A useful product should support execution and track whether the action was completed.

## 4. Target Users

CredUp serves people who want to establish, understand, repair or strengthen their credit profile. V1 will demonstrate four archetypes.

### Persona A — New-to-Credit Beginner

- Has no usable credit history or no score available from the supplied report.
- Needs to understand how credit history is built responsibly.
- Needs education, not pressure to borrow.
- May learn about secured credit products as one optional route, but CredUp must not recommend opening credit solely to create product engagement.

### Persona B — Utilization-Trapped User

- Has one or more revolving credit cards with high balances relative to limits.
- May have regular payment behaviour but limited available credit.
- Needs to understand per-card and aggregate utilization.
- Needs a budget-aware paydown plan that does not compromise required payments or emergency cash.

### Persona C — Delinquency-Recovery User

- Has reported late payments, overdue balances or a “settled” account status.
- Needs to understand the record and distinguish an accurate negative record from a possible reporting error.
- Needs a realistic repayment and consistency plan.
- Must not be told that a settled account can simply be changed to closed; any correction requires the lender's review and confirmation.

### Persona D — Report-Error User

- Believes a balance, payment status, account ownership, account closure or other report detail is inaccurate.
- Needs help documenting the issue and preparing a dispute.
- Needs to track the actual complaint submission date, acknowledgement and updates.
- Must be told that CredUp cannot independently change a bureau record.

## 5. Product Principles

1. **Explain, do not mystify.** Each insight should point to report evidence or a transparent calculation.
2. **No fabricated score predictions.** Never display invented score-point deductions, projected score ranges or proprietary bureau weights.
3. **Affordability before optimization.** Required minimum payments and essential expenses take precedence over discretionary paydown.
4. **No unnecessary borrowing.** Do not recommend a new loan or card only to improve a score.
5. **User remains in control.** CredUp creates plans and drafts; it does not move money or send disputes without explicit user action and an appropriate integration.
6. **Separate facts from heuristics.** Product thresholds are configurable heuristics, not official bureau cutoffs.
7. **Measure real actions.** A planned action is not the same as a completed or independently verified action.
8. **Privacy by design.** Keep financial data out of analytics payloads and use synthetic data for the public demo.

## 6. Solution Overview

### Module 1 — Credit X-Ray (Explainable Diagnosis)

Credit X-Ray turns a normalized credit report into a plain-language summary.

**Inputs**
- Reported credit score and score date, if supplied.
- Account type, status, limit, outstanding balance and payment history, where available.
- Reported opening and closure dates.
- Recent enquiries, where available.
- Report source and import date.

**Outputs**
- High-level credit-health status.
- Factor-level labels such as `Healthy`, `Review` and `Needs attention`.
- Explanation linked to the relevant report field.
- Fast-action and long-term-action tags.
- Report-quality flags that require user review.

**V1 detection examples**
- High per-card utilization based on product-configured thresholds.
- High aggregate utilization across eligible revolving accounts.
- Reported overdue/DPD information.
- Recent enquiry count in a configurable lookback period.
- Contradictory account status fields in the imported data.
- Possible duplicate tradelines based on cautious matching of lender, masked account identifier, account type and dates.
- A `settled` status that should be explained, not automatically classified as an error.

A zero balance alone is not proof that an account is incorrectly marked active. The system must flag only actual data contradictions or explicitly label an item as “review this account.”

### Module 2 — What-If Simulator

The simulator shows exact changes to metrics that CredUp can calculate.

**Supported V1 actions**
- Pay down a selected credit card by an entered amount.
- Close a selected account in a hypothetical scenario.
- Add a hypothetical new account.
- Add a hypothetical enquiry.
- Compare a period of continued on-time payments as a behavioural plan, without assigning score points.

**Observable outputs**
- Before-and-after balance.
- Before-and-after per-card utilization.
- Before-and-after aggregate utilization.
- Available credit before and after.
- Number of active accounts and enquiries represented in the input.
- Average age of the accounts included in the dataset, clearly labelled as a descriptive metric.
- Directional cautions and explanatory text.

**Not supported**
- Exact CIBIL score prediction.
- Exact point attribution.
- Guaranteed score movement.
- Claims that a particular action will be reflected by a guaranteed bureau date.

Closing an account can reduce available credit and change the descriptive average age of the remaining open accounts. The app must not present that descriptive change as the bureau's official age-of-credit calculation.

### Module 3 — Paydown Optimizer

The optimizer compares transparent allocation strategies for a user's available cash.

**Inputs**
- Credit cards with limits and current balances.
- APR, if supplied and valid.
- Minimum amount due and due date, if supplied.
- Available cash budget for the planning period.
- User-defined cash reserve that must remain untouched.
- Configurable utilization thresholds used by the product's heuristics.

**Mandatory guardrail**

The optimizer reserves minimum dues that fall within the planning horizon before allocating discretionary money. If the available budget cannot cover those minimum dues, it returns an `INSUFFICIENT_BUDGET` result and does not generate a discretionary optimization plan.

**V1 strategies**

1. **Utilization Balancer (water-filling):** Reduce the maximum individual-card utilization ratio as evenly as possible across eligible high-utilization cards.
2. **Debt Avalanche:** Allocate discretionary cash to the highest-APR revolving balance first, subject to available APR data.
3. **Hybrid:** First address cards over a configurable high-utilization threshold using the water-filling method, then send remaining discretionary budget to the highest-APR balance.

A separate threshold-crossing planner (for example, maximizing the number of cards under a selected heuristic target) may be added after the core algorithms are tested. It is not a synonym for water-filling.

**Important distinction**

The optimizer maximizes a transparent objective such as reducing the maximum utilization ratio or estimating interest-cost reduction. It does not maximize “CIBIL points per rupee,” because CredUp does not know the bureau's scoring weights.

### Module 4 — Roadmap and Dispute Kit

The Roadmap maps a user to one or more relevant archetypes and creates an actionable checklist.

**Roadmap periods**
- First 7 days: understand the report, verify data, check due dates and select a safe first action.
- Days 8–30: execute selected actions, monitor due dates and follow up on documented errors.
- Days 31–60: review completion, update balances and check whether the lender/bureau has processed a dispute.
- Days 61–90: import a refreshed report when available, compare observable changes and adjust the next plan.

The roadmap must not promise a score increase within 30, 60 or 90 days.

**Dispute Kit**
- Identify the relevant report entry.
- Capture the user's explanation and supporting evidence checklist.
- Generate an editable lender/bureau dispute draft.
- Record the actual filing date and acknowledgement/reference number.
- Track the applicable 30-calendar-day framework, with the 21-day credit-institution and nine-day CIC split described as regulatory process guidance.
- Flag possible delay and explain the ₹100-per-calendar-day compensation framework, subject to the applicable rules and responsibility for delay.

A draft is not a filed complaint. The countdown must start only when the user records that the complaint was actually submitted and supplies the submission evidence/date. CredUp does not adjudicate entitlement to compensation.

### Module 5 — Progress and Analytics

The product tracks:
- Recommendations shown.
- Actions planned.
- Actions reported completed.
- Actions independently verified, where a reliable source exists.
- Refreshed report imports.
- Changes in balance and utilization.
- Dispute status and elapsed time.

**North Star Metric — Meaningful Credit Action Rate**

Percentage of activated users who complete at least one meaningful credit-health action within 30 days of activation.

A separate “verified action rate” can be reported where independent evidence is available. Do not count a checkbox tap as a verified repayment.

## 7. Product Differentiation

Credit bureaus already provide reports, scores and, in some cases, score simulation capabilities. CredUp should not claim to be the only product that explains scores or simulates credit actions.

The intended differentiation is the integrated execution workflow:

- Use the user's supplied report as the source of diagnosis.
- Translate report fields into understandable issues.
- Compare measurable consequences before a user acts.
- Allocate an affordable repayment budget using explicit, testable algorithms.
- Create a realistic action plan.
- Track whether the user follows through.
- Revisit the plan when an updated report becomes available.

The product competes on **action planning and follow-through**, not on pretending to know a bureau's proprietary score formula.

## 8. V1 Scope

### Included
- Responsive web application.
- Four synthetic personas.
- Manual form input and validated synthetic JSON import.
- Credit X-Ray rule engine.
- What-if calculations for supported actions.
- Minimum-due feasibility check.
- Water-filling, debt avalanche and hybrid repayment strategies.
- Roadmap and action checklist.
- Dispute draft and manually recorded complaint tracking.
- Local event log and optional PostHog instrumentation.
- PostgreSQL persistence.
- Automated unit and API tests.

### Excluded
- Live CIBIL/Experian/Equifax/CRIF data integration.
- Scraping credit bureau portals or collecting bureau passwords/OTPs.
- Real UPI, card or bank payments.
- Automated lender communication.
- Automatic dispute filing.
- Official credit score calculation or score prediction.
- ML scoring models.
- Account Aggregator integration.
- Native mobile applications.

## 9. Technical Plan

### Frontend
- Next.js with React and TypeScript.
- Tailwind CSS for styling.
- Recharts for utilization and progress visualizations.
- Accessible forms, tables, cards and charts.
- API calls to the Node backend.

### Backend
- Node.js with TypeScript.
- Express for HTTP routing and middleware.
- Zod for request and imported JSON validation.
- Prisma ORM for PostgreSQL access.
- Pino for structured server logs.
- Jest for unit and integration tests.

### Database
- PostgreSQL stores users/demo sessions, reports, accounts, simulations, plans, actions and dispute records.
- Prisma migrations manage schema changes.
- Demo persona fixtures are version-controlled and contain no real personal information.

### Analytics
- PostHog events are pseudonymous and must not contain PAN, full account numbers, names, emails, raw report contents, balances or other directly identifying financial data.
- A local event log is available if PostHog is not configured.

### AI
- AI Coach is optional and not part of the deterministic core.
- AI may explain already-computed findings using approved, structured facts.
- AI must not invent score weights, score impacts, report facts, interest rates or regulatory outcomes.
- All action calculations and optimizer allocations are produced by tested application code, not by an LLM.

## 10. High-Level User Journey

1. User opens CredUp and chooses a demo persona or enters their own hypothetical data.
2. User reviews the report date, data source and data-quality notes.
3. Credit X-Ray analyses the normalized profile.
4. User opens an issue and sees the evidence and explanation.
5. User runs a what-if simulation.
6. User enters a repayment budget and sees a comparison of strategies.
7. User chooses a plan and reviews affordability warnings.
8. User adds actions to a roadmap and sets reminders.
9. User records an action as planned or completed.
10. User optionally imports a refreshed synthetic report and reviews measurable changes.

## 11. Success Metrics

### Product metrics
- Activation: percentage of users who complete a first diagnosis.
- Simulation adoption: percentage of activated users who run a simulation.
- Plan creation: percentage who create a repayment plan.
- Meaningful Credit Action Rate: percentage completing at least one meaningful action within 30 days.
- Roadmap adherence: percentage completing due actions on time.
- Report refresh rate: percentage importing a newer report after the first diagnosis.
- Dispute follow-through: percentage of drafted disputes that are recorded as submitted and later updated.

### Guardrails
- Invalid or unsupported recommendation rate.
- Budget plans that fail minimum-due constraints (target: zero).
- Incorrect report-flag rate in labelled test fixtures.
- Sensitive-data leakage to analytics (target: zero).
- Users receiving an unsupported guaranteed-score claim (target: zero).
- User complaints about misleading or unaffordable recommendations.

### Experiment example

**Hypothesis:** A personalized explanation plus a prioritized action checklist increases meaningful action completion compared with generic credit-health tips.

- Group A: generic educational tips.
- Group B: personalized evidence-linked diagnosis and action plan.
- Primary metric: meaningful action completion within the experiment window.
- Guardrails: complaints, unaffordable plan generation, false positives and user drop-off.

## 12. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Users interpret a heuristic as an official bureau rule | Label thresholds as product heuristics and make them configurable. |
| Users expect an exact score prediction | Do not generate one; pass through reported scores only. |
| Optimizer encourages unaffordable repayment | Reserve minimum dues and user cash buffer; block discretionary plan when budget is insufficient. |
| Imported report contains malformed or ambiguous data | Validate schema, show import errors and avoid guessing missing fields. |
| A report flag is incorrectly treated as an error | Use “review” language and require supporting evidence before dispute drafting. |
| User confuses draft with filed complaint | Separate draft, submitted and acknowledged states. |
| RBI reference dates are treated as guaranteed update dates | Show reporting reference date and submission window with a delay disclaimer. |
| Sensitive data enters analytics | Strict event allowlist and automated tests for prohibited properties. |
| AI invents credit advice | Keep AI optional, grounded in structured facts and subordinate to deterministic rules. |

## 13. Assumptions and Open Questions

- The first demonstration uses synthetic Indian credit profiles.
- CredUp is an educational and planning tool, not a lender, credit bureau, debt settlement service or financial adviser.
- Production bureau access would require separate legal, commercial, technical and security review.
- The product's final data-access and consent model must be reviewed against applicable law and partner requirements before production.
- The exact format of live bureau data is not assumed in V1; a normalized internal schema is used.
- The user-facing utilization thresholds are configurable product heuristics, not bureau scoring thresholds.

## 14. Sources and Regulatory References

These references support product assumptions. They should be rechecked before any production release or compliance claim.

1. [RBI — Credit Information Companies Amendment Directions, 2025](https://www.rbi.org.in/Scripts/NotificationUser.aspx/www.mastercirculars.rbi.org.in/Scripts/Scripts/NotificationUser.aspx?Id=13189) — four reference dates effective 1 July 2026 and the incremental reporting requirements.
2. [RBI — Credit Information Companies Directions, 2025, updated 1 July 2026](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12926&Mode=0) — current CIC directions and customer-service framework.
3. [RBI — Compensation for delayed updation/rectification of credit information](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12926&Mode=0) — 30-calendar-day overall timeline and ₹100-per-day framework; review the relevant chapter and current directions before production use.
4. [CIBIL — Understanding CIBIL and credit reports](https://www.cibil.com/faq-brochure) — report contents and consumer explanations of credit factors.
5. [CIBIL — Score Simulator FAQ](https://www.cibil.com/faq/score-simulator) — examples of existing bureau simulation functionality.

---

## 15. Final Product Definition

CredUp is a credit-health improvement companion that converts credit-report data into transparent diagnosis, measurable what-if scenarios, responsible repayment plans and trackable next steps.

Its V1 succeeds when it helps users understand their credit profile and complete meaningful actions—not when it claims to predict a proprietary score or promises a particular score increase.
