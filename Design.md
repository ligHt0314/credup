# CredUp — Product and UI Design Specification

> **Version:** 1.0  
> **Design direction:** Calm, trustworthy, clear, action-oriented fintech  
> **Frontend:** Next.js + React + Tailwind CSS

## 1. Design Objectives

CredUp should make credit information understandable without making users feel judged or pressured. The interface should guide the user from evidence to a practical next step.

Design priorities:
- Trust and clarity over gamification.
- Financial facts separated from product heuristics.
- Actionable explanations instead of unexplained warning badges.
- Clear affordability and minimum-due safeguards.
- Accessible colours, text and keyboard interactions.
- Responsive layout for desktop and mobile.

## 2. Information Architecture

Primary navigation:
1. Overview
2. Credit X-Ray
3. Simulator
4. Paydown Planner
5. Action Roadmap
6. Dispute Tracker
7. Settings / Data

For the interview demo, a persona switcher should be visible in the header or demo toolbar.

## 3. Core Screen Specifications

### 3.1 Overview Dashboard

Purpose: show the user's current reported profile and next recommended action.

Components:
- Reported score card (only if score is present in source data).
- Report source and report date.
- Overall credit-health summary.
- Per-card and aggregate utilization summary.
- Top two or three findings.
- Next recommended action.
- Roadmap progress.

Important copy:
- Use “Reported score” rather than “CredUp score.”
- If no score exists, show “No score available in this report,” not zero.
- Show a freshness note when report date is missing or old.

### 3.2 Credit X-Ray

Purpose: explain what the report contains and what deserves review.

Layout:
- Summary row with report metadata.
- Factor cards: payment history, utilization, credit age, enquiries, credit mix.
- Account-level findings table.
- Report anomalies section.
- Fast-action vs. longer-term actions.

Each finding card should contain:
- Severity/status.
- Short title.
- What the report shows.
- Why the user may want to review it.
- Recommended next step.
- Data source/evidence reference.

Avoid:
- “You lost 35 points.”
- “This will increase your score by 50 points.”
- Red warning for every normal financial behaviour.

### 3.3 What-If Simulator

Purpose: let users inspect observable changes before they act.

Controls:
- Action type selector.
- Account selector.
- Amount input or slider for paydown.
- Before/after comparison.
- Reset scenario.

Results:
- Current balance vs. simulated balance.
- Current per-card utilization vs. simulated utilization.
- Current aggregate utilization vs. simulated aggregate.
- Available credit change.
- Descriptive account-age change where relevant.
- Qualitative caution or positive metric label.

Required disclaimer:

> This simulation calculates changes to the information you entered. It does not predict an official credit score or guarantee how a credit bureau or lender will respond.

### 3.4 Paydown Planner

Purpose: compare responsible allocation strategies.

Inputs:
- Total available budget.
- Protected cash reserve.
- Minimum due and due date for each relevant account.
- APR, where known.
- Strategy selector.

Strategy tabs:
- Utilization Balancer.
- Debt Avalanche.
- Hybrid.

Comparison cards should show:
- Minimum-due reserve.
- Discretionary budget.
- Amount allocated per card.
- Post-payment balance.
- Post-payment utilization.
- Estimated monthly interest reduction where APR data permits.
- Assumptions and exclusions.
- Amount left unallocated.

If budget is insufficient, show a blocking state with the shortfall and no discretionary allocation.

Required copy:

> Pay all required amounts by their due dates. The strategy comparison is an estimate based on the information entered and does not execute payments.

### 3.5 Action Roadmap

Purpose: support follow-through.

Timeline sections:
- First 7 days.
- Days 8–30.
- Days 31–60.
- Days 61–90.

Action states:
- Recommended.
- Planned.
- User reported complete.
- Verified complete.

Do not use a single checkbox to imply verified repayment. A user-reported completion should be distinct from a verified event.

### 3.6 Dispute Tracker

Purpose: help users prepare and track report correction requests.

Screen sections:
- Report entry in question.
- Issue category.
- Evidence checklist.
- Editable draft.
- Submission date.
- Acknowledgement/reference number.
- Current status and status history.
- Regulatory timeline explanation.

Draft state must not display an active countdown. The timer begins only after actual submission details are recorded.

### 3.7 Persona Switcher

Provide four clearly named synthetic personas:
- NTC Beginner.
- Utilization-Trapped.
- Delinquency Recovery.
- Report Error Case.

A persistent banner must state “Demo profile — synthetic data.” Switching personas should reset the current report context and avoid mixing roadmap actions between personas.

## 4. Visual Design System

### Suggested visual language
- Primary: deep navy or charcoal for trust and readable text.
- Accent: teal for positive actions and progress.
- Neutral: light grey surfaces and subtle borders.
- Warning: amber for review-required findings.
- Danger: muted red for overdue/critical issues.
- Success: green for completed actions, not for guaranteed financial outcomes.

Do not rely on colour alone. Every status must include a label and/or icon.

### Typography
- Use a clean sans-serif family.
- Large text only for key values such as reported score and main headings.
- Keep explanatory copy readable and concise.
- Use tabular numerals for currency, balances and percentages.

### Components
- Summary metric card.
- Credit factor card.
- Account table.
- Severity badge.
- Before/after comparison row.
- Budget input with currency formatting.
- Strategy comparison card.
- Timeline/action item.
- Dispute status stepper.
- Evidence tooltip/details panel.
- Empty/loading/error states.

## 5. Interaction Rules

- Every input must show units (₹, %, months or date).
- Sliders must have an equivalent numeric input.
- Any result must show the assumptions used.
- Provide a visible reset action for simulations.
- Confirm destructive-looking actions such as removing a sample account from a scenario.
- Do not auto-submit or auto-execute payments.
- Do not auto-send dispute drafts.
- Preserve the baseline report when simulations are run.
- Provide a clear path back to the finding that generated a recommendation.

## 6. Content and Microcopy Rules

Prefer:
- “Your card is using 72% of its reported limit.”
- “This is a CredUp heuristic, not an official bureau threshold.”
- “Consider reviewing this account with the lender.”
- “Estimated interest reduction based on the APR you entered.”
- “The lender's reporting and bureau processing time may vary.”

Avoid:
- “Your score will rise by 40 points.”
- “Guaranteed credit score boost.”
- “Pay before this date to guarantee a score update.”
- “This account is wrong” unless the source data has a definitive contradiction.
- “You are entitled to compensation” without an appropriate determination.

## 7. Accessibility

- Use semantic headings and form labels.
- Ensure keyboard navigation and visible focus.
- Provide text alternatives for chart information.
- Do not encode severity by colour alone.
- Use accessible contrast.
- Support zoom and narrow mobile viewports.
- Announce validation errors clearly.

## 8. Responsive Behaviour

Desktop:
- Left navigation.
- Main content area.
- Optional contextual panel for evidence or recommendations.

Mobile:
- Collapsible navigation.
- Single-column metric cards.
- Horizontally scrollable or stacked strategy comparisons.
- Full-width primary action buttons.
- Tables converted to readable cards where needed.

## 9. Charts

Recommended charts:
- Per-card utilization bars.
- Aggregate utilization before/after.
- Paydown allocation by account.
- Roadmap completion progress.
- Reported score history only when multiple actual bureau-reported observations exist.

Do not generate a projected score trajectory from a heuristic formula.

## 10. Prototype Content Requirements

- Use fictional names and masked account identifiers.
- Use synthetic dates, limits, balances and credit histories.
- Add “Synthetic demo data” labels to all personas and screenshots.
- Include a clear note that the app does not connect to a live bureau in V1.
- Do not use real user reports in portfolio screenshots or public demos.
