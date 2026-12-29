# CredUp — 3–5 Minute Demo Script

> **Important reminder:** Clearly state at the start of every demo that **all persona records are synthetic**. CredUp does not compute official CIBIL scores, predict exact score-point changes, execute payments, or transmit disputes.

## Setup
```bash
npm run dev:api   # http://localhost:4000
npm run dev:web   # http://localhost:3000
```

## Walkthrough Sequence (from `Phases.md` §12)

1. **Utilization-Trapped Persona (`Overview`)**
   - Default persona loads Meera (synthetic reported score `692`).
   - Call out the persistent amber banner: *"Demo profile — synthetic data."*
   - Highlight aggregate utilization, peak single-card utilization, and the 50% heuristic line.

2. **Explainable Diagnosis (`Credit X-Ray`)**
   - Show evidence-linked findings with exact rule codes (`HIGH_CARD_UTILIZATION`, `HIGH_AGGREGATE_UTILIZATION`).
   - Click **"Explain in plain language"** on a finding to demonstrate the grounded AI Coach adapter (deterministic fallback when `LLM_API_KEY` is unset, citing exact fields used and limitations).
   - Scroll the responsive accounts table (shrink browser width to demonstrate stacked cards).

3. **What-If Simulation (`Simulator`)**
   - Select IndusCrest Rewards Card and simulate a `₹25,000` paydown.
   - Show exact before/after metrics, baseline immutability, and the required disclaimer.

4. **Repayment Optimization (`Paydown Planner`)**
   - First enter a low budget (e.g., `₹15,000`) to trigger the **`INSUFFICIENT_BUDGET`** blocking guardrail.
   - Raise budget to `₹45,000` with `₹5,000` protected cash reserve and click **Compare Strategies**.
   - Toggle across **Utilization Balancer (Water-Filling)**, **Debt Avalanche**, and **Hybrid Strategy** tabs.
   - Optionally expand the **Threshold-Crossing Planner** panel to show the distinct 0/1 knapsack DP objective (maximizing cards crossing below a target % heuristic).

5. **Report-Error Persona & Dispute Kit (`Dispute Tracker`)**
   - Switch the Demo Persona dropdown to **Report Error** (Ananya).
   - Open `Credit X-Ray` → show `POSSIBLE_DUPLICATE_TRADELINE`, `CLOSED_ACCOUNT_WITH_OPEN_STATUS`, `MISSING_CREDIT_LIMIT`, and `UNKNOWN_REPORT_DATE`.
   - Click **Draft Dispute** → generate an editable draft → show that the 30-day timer stays **paused**.
   - Click **Record Manual Submission**, enter a synthetic acknowledgement ref (e.g. `ACK-DEMO-2026-104`), and confirm the 30-day regulatory timer (21d CI + 9d CIC) starts only after submission.

6. **Privacy-Safe Analytics & Data Import (`Settings / Data`)**
   - Show the pseudonymous event funnel (distinguishing drafts vs. submissions and planned vs. reported/verified actions).
   - Show the validated JSON importer rejecting prohibited keys (`pan`, `aadhaar`, `otp`).
   - Optionally switch to the **Manual Entry** form to add a custom synthetic profile without writing JSON.
