import { randomUUID } from "node:crypto";
import type {
  CreditReportRecord,
  OptimizerAllocationRow,
  PaydownOptimizerRequest,
  PaydownOptimizerResponse,
  StrategyPlanResult,
} from "@credup/shared-types";
import {
  calendarDaysBetween,
  computeUtilizationPct,
  estimateMonthlyInterestReductionPaise,
  formatINRFromPaise,
  sumPaise,
} from "../../shared/money.js";
import { isRevolvingAccount } from "../credit-xray/creditXRayService.js";

interface WorkingCard {
  accountId: string;
  lenderLabel: string;
  maskedAccountReference: string;
  balancePaise: number;
  limitPaise: number;
  aprPercent: number | null;
  minimumDuePaise: number | null;
  dueDate: string | null;
}

/**
 * Water-filling allocation to minimize the maximum individual card utilization
 * across `cards`, subject to `budgetPaise` and each card's `remainingBalance`.
 *
 * Uses exact binary search over target utilization ratio `t` in [0, maxInitialUtil],
 * then distributes residual paise deterministically without exceeding balances.
 */
function runWaterFilling(
  cards: WorkingCard[],
  budgetPaise: number,
  currentBalances: Map<string, number>,
  floorUtilizationRatio = 0
): { allocatedByCard: Map<string, number>; spentPaise: number; targetRatio: number } {
  const allocatedByCard = new Map<string, number>();
  for (const c of cards) allocatedByCard.set(c.accountId, 0);

  const eligible = cards.filter((c) => {
    const bal = currentBalances.get(c.accountId) ?? 0;
    return bal > 0 && c.limitPaise > 0 && bal / c.limitPaise > floorUtilizationRatio;
  });

  if (eligible.length === 0 || budgetPaise <= 0) {
    return { allocatedByCard, spentPaise: 0, targetRatio: floorUtilizationRatio };
  }

  // Max payment allowed to bring every eligible card down to floorUtilizationRatio
  const maxUsefulByCard = new Map<string, number>();
  let totalMaxUseful = 0;
  for (const c of eligible) {
    const bal = currentBalances.get(c.accountId) ?? 0;
    const targetFloorBal = Math.ceil(floorUtilizationRatio * c.limitPaise);
    const maxPay = Math.max(0, Math.min(bal, bal - targetFloorBal));
    maxUsefulByCard.set(c.accountId, maxPay);
    totalMaxUseful += maxPay;
  }

  // If budget covers bringing every card all the way to the floor, pay exact maxUseful
  if (budgetPaise >= totalMaxUseful) {
    for (const c of eligible) {
      allocatedByCard.set(c.accountId, maxUsefulByCard.get(c.accountId) ?? 0);
    }
    return { allocatedByCard, spentPaise: totalMaxUseful, targetRatio: floorUtilizationRatio };
  }

  // Binary search for lowest feasible utilization level t in [floorUtilizationRatio, maxInitRatio]
  const maxInitRatio = Math.max(
    ...eligible.map((c) => (currentBalances.get(c.accountId) ?? 0) / c.limitPaise)
  );
  let low = floorUtilizationRatio;
  let high = maxInitRatio;

  const totalRequiredAt = (t: number): number => {
    let sum = 0;
    for (const c of eligible) {
      const bal = currentBalances.get(c.accountId) ?? 0;
      const desired = bal - t * c.limitPaise;
      if (desired > 0) {
        sum += desired;
      }
    }
    return sum;
  };

  for (let iter = 0; iter < 80; iter++) {
    const mid = (low + high) / 2;
    if (totalRequiredAt(mid) <= budgetPaise) {
      high = mid;
    } else {
      low = mid;
    }
  }

  const targetRatio = high;
  let spent = 0;

  for (const c of eligible) {
    const bal = currentBalances.get(c.accountId) ?? 0;
    const maxPay = maxUsefulByCard.get(c.accountId) ?? 0;
    const raw = Math.max(0, bal - targetRatio * c.limitPaise);
    const floored = Math.min(maxPay, Math.floor(raw));
    allocatedByCard.set(c.accountId, floored);
    spent += floored;
  }

  // Deterministically distribute residual paise to the highest-utilization card first
  let remainder = budgetPaise - spent;
  let safety = 0;
  while (remainder > 0 && safety < 50000) {
    safety += 1;
    let bestCard: WorkingCard | null = null;
    let bestUtil = -1;
    for (const c of eligible) {
      const curAlloc = allocatedByCard.get(c.accountId) ?? 0;
      const maxPay = maxUsefulByCard.get(c.accountId) ?? 0;
      if (curAlloc >= maxPay) continue;
      const bal = currentBalances.get(c.accountId) ?? 0;
      const curUtil = (bal - curAlloc) / c.limitPaise;
      if (
        curUtil > bestUtil ||
        (curUtil === bestUtil && bestCard && c.accountId < bestCard.accountId)
      ) {
        bestUtil = curUtil;
        bestCard = c;
      }
    }
    if (!bestCard) break;
    const curAlloc = allocatedByCard.get(bestCard.accountId) ?? 0;
    allocatedByCard.set(bestCard.accountId, curAlloc + 1);
    spent += 1;
    remainder -= 1;
  }

  return { allocatedByCard, spentPaise: spent, targetRatio };
}

/**
 * Debt Avalanche: allocate to highest valid APR first.
 * Stable tie-breaker: higher remaining balance, then lexicographical accountId.
 */
function runDebtAvalanche(
  cards: WorkingCard[],
  budgetPaise: number,
  currentBalances: Map<string, number>
): { allocatedByCard: Map<string, number>; spentPaise: number; missingAprIds: string[] } {
  const allocatedByCard = new Map<string, number>();
  for (const c of cards) allocatedByCard.set(c.accountId, 0);

  const missingAprIds = cards
    .filter((c) => (currentBalances.get(c.accountId) ?? 0) > 0 && c.aprPercent === null)
    .map((c) => c.accountId);

  const eligible = cards
    .filter((c) => (currentBalances.get(c.accountId) ?? 0) > 0 && c.aprPercent !== null)
    .sort((a, b) => {
      if ((b.aprPercent ?? 0) !== (a.aprPercent ?? 0)) {
        return (b.aprPercent ?? 0) - (a.aprPercent ?? 0);
      }
      const balDiff = (currentBalances.get(b.accountId) ?? 0) - (currentBalances.get(a.accountId) ?? 0);
      if (balDiff !== 0) return balDiff;
      return a.accountId.localeCompare(b.accountId);
    });

  let remaining = budgetPaise;
  let spent = 0;

  for (const card of eligible) {
    if (remaining <= 0) break;
    const bal = currentBalances.get(card.accountId) ?? 0;
    const pay = Math.min(remaining, bal);
    if (pay > 0) {
      allocatedByCard.set(card.accountId, pay);
      remaining -= pay;
      spent += pay;
    }
  }

  return { allocatedByCard, spentPaise: spent, missingAprIds };
}

function summarizeStrategyMetrics(
  cards: WorkingCard[],
  allocations: Map<string, number>
): {
  beforeMax: number | null;
  afterMax: number | null;
  beforeAgg: number | null;
  afterAgg: number | null;
} {
  if (cards.length === 0) {
    return { beforeMax: null, afterMax: null, beforeAgg: null, afterAgg: null };
  }
  const totalLimit = sumPaise(cards.map((c) => c.limitPaise));
  const totalBefore = sumPaise(cards.map((c) => c.balancePaise));
  const totalAfter = sumPaise(
    cards.map((c) => Math.max(0, c.balancePaise - (allocations.get(c.accountId) ?? 0)))
  );
  const beforeUtils = cards.map((c) => computeUtilizationPct(c.balancePaise, c.limitPaise) ?? 0);
  const afterUtils = cards.map(
    (c) =>
      computeUtilizationPct(
        Math.max(0, c.balancePaise - (allocations.get(c.accountId) ?? 0)),
        c.limitPaise
      ) ?? 0
  );
  return {
    beforeMax: beforeUtils.length ? Math.max(...beforeUtils) : null,
    afterMax: afterUtils.length ? Math.max(...afterUtils) : null,
    beforeAgg: computeUtilizationPct(totalBefore, totalLimit),
    afterAgg: computeUtilizationPct(totalAfter, totalLimit),
  };
}

function emptyStrategyPlan(
  strategy: StrategyPlanResult["strategy"],
  label: string,
  description: string,
  status: StrategyPlanResult["status"],
  reason: string,
  excludedAccounts: StrategyPlanResult["excludedAccounts"]
): StrategyPlanResult {
  return {
    strategy,
    label,
    description,
    status,
    totalAllocatedPaise: 0,
    unallocatedRemainderPaise: 0,
    beforeMaxUtilizationPct: null,
    afterMaxUtilizationPct: null,
    beforeAggregateUtilizationPct: null,
    afterAggregateUtilizationPct: null,
    totalEstimatedMonthlyInterestReductionPaise: null,
    aprDataComplete: true,
    allocations: [],
    excludedAccounts,
    reasoningSteps: [reason],
    assumptions: ["No discretionary allocation was executed."],
  };
}

export class PaydownOptimizerService {
  public optimize(
    report: CreditReportRecord,
    request: PaydownOptimizerRequest,
    analysisDateIso?: string
  ): PaydownOptimizerResponse {
    const analysisDate = analysisDateIso ?? report.reportDate ?? new Date().toISOString().slice(0, 10);
    const overrides = new Map(
      (request.accountOverrides ?? []).map((o) => [o.accountId, o])
    );

    const eligibleCards: WorkingCard[] = [];
    const excludedAccounts: Array<{ accountId: string; label: string; reason: string }> = [];
    const missingMinimumDueAccounts: string[] = [];
    const minimumDueBreakdown: PaydownOptimizerResponse["minimumDueBreakdown"] = [];

    let minimumDueReservePaise = 0;

    for (const acc of report.accounts) {
      if (acc.accountStatus !== "ACTIVE") {
        if (isRevolvingAccount(acc.accountType)) {
          excludedAccounts.push({
            accountId: acc.id,
            label: `${acc.lenderLabel} (${acc.maskedAccountReference})`,
            reason: `Account status is ${acc.accountStatus}`,
          });
        }
        continue;
      }

      const ov = overrides.get(acc.id);
      const minDue = ov?.minimumDuePaise !== undefined ? ov.minimumDuePaise : acc.minimumDuePaise;
      const dueDate = ov?.dueDate !== undefined ? ov.dueDate : acc.dueDate;
      const apr = ov?.aprPercent !== undefined ? ov.aprPercent : acc.aprPercent;

      // Minimum-due feasibility check covers all active accounts with balance > 0
      let reservedMinDueForAccount = 0;
      if (acc.currentBalancePaise > 0) {
        if (minDue === null || minDue === undefined) {
          missingMinimumDueAccounts.push(`${acc.lenderLabel} (${acc.maskedAccountReference})`);
        } else if (minDue > 0) {
          const daysUntilDue = dueDate ? calendarDaysBetween(analysisDate, dueDate) : 0;
          const withinHorizon = !dueDate || daysUntilDue <= request.planningHorizonDays;
          if (withinHorizon) {
            reservedMinDueForAccount = Math.min(minDue, acc.currentBalancePaise);
            minimumDueReservePaise = sumPaise([minimumDueReservePaise, reservedMinDueForAccount]);
            minimumDueBreakdown.push({
              accountId: acc.id,
              label: `${acc.lenderLabel} (${acc.maskedAccountReference})`,
              minimumDuePaise: reservedMinDueForAccount,
              dueDate: dueDate ?? null,
            });
          }
        }
      }

      if (!isRevolvingAccount(acc.accountType)) {
        continue;
      }

      if (acc.creditLimitPaise === null || acc.creditLimitPaise <= 0) {
        excludedAccounts.push({
          accountId: acc.id,
          label: `${acc.lenderLabel} (${acc.maskedAccountReference})`,
          reason: "Missing or zero credit limit — excluded from utilization optimizer.",
        });
        continue;
      }

      // Deduct reserved minimum due so discretionary allocation never double-pays the same balance
      const postMinDueBalancePaise = Math.max(0, acc.currentBalancePaise - reservedMinDueForAccount);

      eligibleCards.push({
        accountId: acc.id,
        lenderLabel: acc.lenderLabel,
        maskedAccountReference: acc.maskedAccountReference,
        balancePaise: postMinDueBalancePaise,
        limitPaise: acc.creditLimitPaise,
        aprPercent: apr ?? null,
        minimumDuePaise: minDue ?? null,
        dueDate: dueDate ?? null,
      });
    }

    const minimumDueDataComplete = missingMinimumDueAccounts.length === 0;
    const rawDiscretionary =
      request.availableBudgetPaise - minimumDueReservePaise - request.protectedCashReservePaise;
    const shortfallPaise = rawDiscretionary < 0 ? Math.abs(rawDiscretionary) : 0;
    const discretionaryBudgetPaise = Math.max(0, rawDiscretionary);

    const disclaimer =
      "Pay all required minimum dues by their contractual due dates. Strategy comparisons are deterministic estimates on post-minimum-due balances and do not execute payments or predict official bureau score points.";

    // Guardrail 1: insufficient budget blocks all discretionary strategies
    if (shortfallPaise > 0) {
      const msg = `Budget is short by ${formatINRFromPaise(
        shortfallPaise
      )} after reserving minimum dues (${formatINRFromPaise(
        minimumDueReservePaise
      )}) and protected cash (${formatINRFromPaise(
        request.protectedCashReservePaise
      )}). No discretionary optimizer plan is generated.`;

      return {
        id: `plan_${randomUUID().slice(0, 10)}`,
        reportId: report.id,
        selectedStrategy: request.selectedStrategy ?? "HYBRID",
        status: "INSUFFICIENT_BUDGET",
        availableBudgetPaise: request.availableBudgetPaise,
        protectedCashReservePaise: request.protectedCashReservePaise,
        minimumDueReservePaise,
        discretionaryBudgetPaise: 0,
        shortfallPaise,
        minimumDueDataComplete,
        missingMinimumDueAccounts,
        minimumDueBreakdown,
        hybridThresholdPct: request.hybridHighUtilThresholdPct,
        strategies: {
          WATER_FILLING: emptyStrategyPlan(
            "WATER_FILLING",
            "Utilization Balancer (Water-Filling)",
            "Minimizes the highest individual-card utilization ratio within your discretionary budget.",
            "INSUFFICIENT_BUDGET",
            msg,
            excludedAccounts
          ),
          DEBT_AVALANCHE: emptyStrategyPlan(
            "DEBT_AVALANCHE",
            "Debt Avalanche (Highest APR First)",
            "Targets the highest known APR revolving balance first to reduce estimated interest cost.",
            "INSUFFICIENT_BUDGET",
            msg,
            excludedAccounts
          ),
          HYBRID: emptyStrategyPlan(
            "HYBRID",
            "Hybrid (High Utilization → Avalanche)",
            `Brings eligible cards down toward ${request.hybridHighUtilThresholdPct}% (heuristic), then routes remaining cash by APR.`,
            "INSUFFICIENT_BUDGET",
            msg,
            excludedAccounts
          ),
        },
        disclaimer,
        createdAt: new Date().toISOString(),
      };
    }

    // Guardrail 2: incomplete minimum-due data blocks discretionary allocations unless explicitly confirmed
    if (!minimumDueDataComplete && !request.minimumDueDataConfirmed) {
      const msg = `Minimum-due amounts are missing for ${missingMinimumDueAccounts.join(
        ", "
      )}. Confirm or supply minimum dues before generating discretionary allocations.`;

      return {
        id: `plan_${randomUUID().slice(0, 10)}`,
        reportId: report.id,
        selectedStrategy: request.selectedStrategy ?? "HYBRID",
        status: "INCOMPLETE_MINIMUM_DUE_DATA",
        availableBudgetPaise: request.availableBudgetPaise,
        protectedCashReservePaise: request.protectedCashReservePaise,
        minimumDueReservePaise,
        discretionaryBudgetPaise: 0,
        shortfallPaise: 0,
        minimumDueDataComplete: false,
        missingMinimumDueAccounts,
        minimumDueBreakdown,
        hybridThresholdPct: request.hybridHighUtilThresholdPct,
        strategies: {
          WATER_FILLING: emptyStrategyPlan(
            "WATER_FILLING",
            "Utilization Balancer (Water-Filling)",
            "Minimizes the highest individual-card utilization ratio within your discretionary budget.",
            "INCOMPLETE_MINIMUM_DUE_DATA",
            msg,
            excludedAccounts
          ),
          DEBT_AVALANCHE: emptyStrategyPlan(
            "DEBT_AVALANCHE",
            "Debt Avalanche (Highest APR First)",
            "Targets the highest known APR revolving balance first to reduce estimated interest cost.",
            "INCOMPLETE_MINIMUM_DUE_DATA",
            msg,
            excludedAccounts
          ),
          HYBRID: emptyStrategyPlan(
            "HYBRID",
            "Hybrid (High Utilization → Avalanche)",
            `Brings eligible cards down toward ${request.hybridHighUtilThresholdPct}% (heuristic), then routes remaining cash by APR.`,
            "INCOMPLETE_MINIMUM_DUE_DATA",
            msg,
            excludedAccounts
          ),
        },
        disclaimer,
        createdAt: new Date().toISOString(),
      };
    }

    // Build all three strategies deterministically
    const baseBalances = new Map(eligibleCards.map((c) => [c.accountId, c.balancePaise]));
    const aprDataComplete = eligibleCards
      .filter((c) => c.balancePaise > 0)
      .every((c) => c.aprPercent !== null);

    // 1. Water-Filling
    const wf = runWaterFilling(eligibleCards, discretionaryBudgetPaise, baseBalances, 0);
    const wfMetrics = summarizeStrategyMetrics(eligibleCards, wf.allocatedByCard);
    const wfRows: OptimizerAllocationRow[] = eligibleCards.map((c) => {
      const alloc = wf.allocatedByCard.get(c.accountId) ?? 0;
      const afterBal = Math.max(0, c.balancePaise - alloc);
      const beforeUtil = computeUtilizationPct(c.balancePaise, c.limitPaise);
      const afterUtil = computeUtilizationPct(afterBal, c.limitPaise);
      return {
        accountId: c.accountId,
        lenderLabel: c.lenderLabel,
        maskedAccountReference: c.maskedAccountReference,
        currentBalancePaise: c.balancePaise,
        creditLimitPaise: c.limitPaise,
        aprPercent: c.aprPercent,
        beforeUtilizationPct: beforeUtil,
        allocatedPaise: alloc,
        afterBalancePaise: afterBal,
        afterUtilizationPct: afterUtil,
        estimatedMonthlyInterestReductionPaise: estimateMonthlyInterestReductionPaise(
          alloc,
          c.aprPercent
        ),
        phase: alloc > 0 ? "UTILIZATION_BALANCING" : "NONE",
        rationale:
          alloc > 0
            ? `Equalizes peak utilization down toward ${(wf.targetRatio * 100).toFixed(1)}% across eligible cards.`
            : "Below the post-plan peak utilization or zero balance; no discretionary allocation needed.",
      };
    });
    const wfInterestTotal = wfRows.every((r) => r.estimatedMonthlyInterestReductionPaise === null)
      ? null
      : sumPaise(wfRows.map((r) => r.estimatedMonthlyInterestReductionPaise));

    const waterFillingStrategy: StrategyPlanResult = {
      strategy: "WATER_FILLING",
      label: "Utilization Balancer (Water-Filling)",
      description:
        "Minimizes the maximum post-payment utilization ratio across eligible cards using binary search water-filling.",
      status: eligibleCards.length === 0 ? "NO_ELIGIBLE_CARDS" : "OK",
      totalAllocatedPaise: wf.spentPaise,
      unallocatedRemainderPaise: Math.max(0, discretionaryBudgetPaise - wf.spentPaise),
      beforeMaxUtilizationPct: wfMetrics.beforeMax,
      afterMaxUtilizationPct: wfMetrics.afterMax,
      beforeAggregateUtilizationPct: wfMetrics.beforeAgg,
      afterAggregateUtilizationPct: wfMetrics.afterAgg,
      totalEstimatedMonthlyInterestReductionPaise: wfInterestTotal,
      aprDataComplete,
      allocations: wfRows,
      excludedAccounts,
      reasoningSteps: [
        `Reserved ${formatINRFromPaise(minimumDueReservePaise)} for minimum dues and ${formatINRFromPaise(
          request.protectedCashReservePaise
        )} as protected cash.`,
        `Discretionary pool available: ${formatINRFromPaise(discretionaryBudgetPaise)}.`,
        `Solved lowest feasible peak utilization ceiling: ${(wf.targetRatio * 100).toFixed(1)}%.`,
        `Allocated ${formatINRFromPaise(wf.spentPaise)}; unallocated remainder: ${formatINRFromPaise(
          Math.max(0, discretionaryBudgetPaise - wf.spentPaise)
        )}.`,
      ],
      assumptions: [
        "Balances are treated as post-minimum-due planning figures; no interest accrual is added during the snapshot.",
        "Monthly interest reduction uses the simplified estimate: allocated × (APR / 100) / 12.",
        "Does not maximize the count of cards crossing a threshold (that is a separate objective).",
      ],
    };

    // 2. Debt Avalanche
    const av = runDebtAvalanche(eligibleCards, discretionaryBudgetPaise, baseBalances);
    const avMetrics = summarizeStrategyMetrics(eligibleCards, av.allocatedByCard);
    const avRows: OptimizerAllocationRow[] = eligibleCards.map((c) => {
      const alloc = av.allocatedByCard.get(c.accountId) ?? 0;
      const afterBal = Math.max(0, c.balancePaise - alloc);
      return {
        accountId: c.accountId,
        lenderLabel: c.lenderLabel,
        maskedAccountReference: c.maskedAccountReference,
        currentBalancePaise: c.balancePaise,
        creditLimitPaise: c.limitPaise,
        aprPercent: c.aprPercent,
        beforeUtilizationPct: computeUtilizationPct(c.balancePaise, c.limitPaise),
        allocatedPaise: alloc,
        afterBalancePaise: afterBal,
        afterUtilizationPct: computeUtilizationPct(afterBal, c.limitPaise),
        estimatedMonthlyInterestReductionPaise: estimateMonthlyInterestReductionPaise(
          alloc,
          c.aprPercent
        ),
        phase: alloc > 0 ? "DEBT_AVALANCHE" : "NONE",
        rationale:
          c.aprPercent === null
            ? "Excluded from APR ranking because APR is missing (never guessed)."
            : alloc > 0
            ? `Prioritized by known APR (${c.aprPercent}% p.a., descending).`
            : "Lower APR priority or budget exhausted by higher-APR balances.",
      };
    });
    const avInterestTotal = avRows.every((r) => r.estimatedMonthlyInterestReductionPaise === null)
      ? null
      : sumPaise(avRows.map((r) => r.estimatedMonthlyInterestReductionPaise));

    const debtAvalancheStrategy: StrategyPlanResult = {
      strategy: "DEBT_AVALANCHE",
      label: "Debt Avalanche (Highest APR First)",
      description:
        "Prioritizes revolving balances with the highest known annual percentage rate (APR) to reduce estimated interest cost.",
      status: eligibleCards.length === 0 ? "NO_ELIGIBLE_CARDS" : "OK",
      totalAllocatedPaise: av.spentPaise,
      unallocatedRemainderPaise: Math.max(0, discretionaryBudgetPaise - av.spentPaise),
      beforeMaxUtilizationPct: avMetrics.beforeMax,
      afterMaxUtilizationPct: avMetrics.afterMax,
      beforeAggregateUtilizationPct: avMetrics.beforeAgg,
      afterAggregateUtilizationPct: avMetrics.afterAgg,
      totalEstimatedMonthlyInterestReductionPaise: avInterestTotal,
      aprDataComplete,
      allocations: avRows,
      excludedAccounts: [
        ...excludedAccounts,
        ...av.missingAprIds.map((id) => {
          const c = eligibleCards.find((x) => x.accountId === id)!;
          return {
            accountId: id,
            label: `${c.lenderLabel} (${c.maskedAccountReference})`,
            reason: "Missing APR — excluded from avalanche ranking rather than guessing.",
          };
        }),
      ],
      reasoningSteps: [
        `Sorted eligible cards with valid APR descending (tie-breaker: higher balance, then account ID).`,
        `Allocated ${formatINRFromPaise(av.spentPaise)}; unallocated remainder: ${formatINRFromPaise(
          Math.max(0, discretionaryBudgetPaise - av.spentPaise)
        )}.`,
        ...(aprDataComplete
          ? []
          : [
              `Warning: APR is missing for ${av.missingAprIds.length} card(s), so this comparison is partial.`,
            ]),
      ],
      assumptions: [
        "Missing APR values are never fabricated.",
        "Estimated monthly interest reduction is illustrative only and may differ from issuer average-daily-balance billing.",
      ],
    };

    // 3. Hybrid: Water-Filling down to configurable heuristic threshold, then Debt Avalanche
    const floorRatio = request.hybridHighUtilThresholdPct / 100;
    const hPhase1 = runWaterFilling(eligibleCards, discretionaryBudgetPaise, baseBalances, floorRatio);
    const remainingAfterPhase1 = Math.max(0, discretionaryBudgetPaise - hPhase1.spentPaise);

    const postPhase1Balances = new Map<string, number>();
    for (const c of eligibleCards) {
      postPhase1Balances.set(
        c.accountId,
        Math.max(0, c.balancePaise - (hPhase1.allocatedByCard.get(c.accountId) ?? 0))
      );
    }

    const hPhase2 = runDebtAvalanche(eligibleCards, remainingAfterPhase1, postPhase1Balances);
    const hybridTotals = new Map<string, number>();
    for (const c of eligibleCards) {
      hybridTotals.set(
        c.accountId,
        (hPhase1.allocatedByCard.get(c.accountId) ?? 0) +
          (hPhase2.allocatedByCard.get(c.accountId) ?? 0)
      );
    }

    const hybTotalSpent = hPhase1.spentPaise + hPhase2.spentPaise;
    const hybMetrics = summarizeStrategyMetrics(eligibleCards, hybridTotals);
    const hybRows: OptimizerAllocationRow[] = eligibleCards.map((c) => {
      const p1 = hPhase1.allocatedByCard.get(c.accountId) ?? 0;
      const p2 = hPhase2.allocatedByCard.get(c.accountId) ?? 0;
      const total = p1 + p2;
      const afterBal = Math.max(0, c.balancePaise - total);
      let phase: OptimizerAllocationRow["phase"] = "NONE";
      let rationale = "No allocation assigned in either phase.";
      if (p1 > 0 && p2 > 0) {
        phase = "UTILIZATION_BALANCING";
        rationale = `Phase 1 (water-fill toward ${request.hybridHighUtilThresholdPct}%): ${formatINRFromPaise(
          p1
        )} + Phase 2 (APR ${c.aprPercent}%): ${formatINRFromPaise(p2)}.`;
      } else if (p1 > 0) {
        phase = "UTILIZATION_BALANCING";
        rationale = `Phase 1 water-fill reduced utilization above the ${request.hybridHighUtilThresholdPct}% heuristic threshold.`;
      } else if (p2 > 0) {
        phase = "DEBT_AVALANCHE";
        rationale = `Phase 2 avalanche routed surplus to ${c.aprPercent}% APR balance.`;
      }
      return {
        accountId: c.accountId,
        lenderLabel: c.lenderLabel,
        maskedAccountReference: c.maskedAccountReference,
        currentBalancePaise: c.balancePaise,
        creditLimitPaise: c.limitPaise,
        aprPercent: c.aprPercent,
        beforeUtilizationPct: computeUtilizationPct(c.balancePaise, c.limitPaise),
        allocatedPaise: total,
        afterBalancePaise: afterBal,
        afterUtilizationPct: computeUtilizationPct(afterBal, c.limitPaise),
        estimatedMonthlyInterestReductionPaise: estimateMonthlyInterestReductionPaise(
          total,
          c.aprPercent
        ),
        phase,
        rationale,
      };
    });
    const hybInterestTotal = hybRows.every((r) => r.estimatedMonthlyInterestReductionPaise === null)
      ? null
      : sumPaise(hybRows.map((r) => r.estimatedMonthlyInterestReductionPaise));

    const hybridStrategy: StrategyPlanResult = {
      strategy: "HYBRID",
      label: "Hybrid (High Utilization → Avalanche)",
      description: `First brings eligible cards above the ${request.hybridHighUtilThresholdPct}% CredUp heuristic threshold down via water-filling, then applies remaining cash using debt avalanche.`,
      status: eligibleCards.length === 0 ? "NO_ELIGIBLE_CARDS" : "OK",
      totalAllocatedPaise: hybTotalSpent,
      unallocatedRemainderPaise: Math.max(0, discretionaryBudgetPaise - hybTotalSpent),
      beforeMaxUtilizationPct: hybMetrics.beforeMax,
      afterMaxUtilizationPct: hybMetrics.afterMax,
      beforeAggregateUtilizationPct: hybMetrics.beforeAgg,
      afterAggregateUtilizationPct: hybMetrics.afterAgg,
      totalEstimatedMonthlyInterestReductionPaise: hybInterestTotal,
      aprDataComplete,
      allocations: hybRows,
      excludedAccounts,
      reasoningSteps: [
        `Phase 1 (Utilization Heuristic at ${request.hybridHighUtilThresholdPct}%): allocated ${formatINRFromPaise(
          hPhase1.spentPaise
        )}.`,
        `Phase 2 (Debt Avalanche with remaining ${formatINRFromPaise(
          remainingAfterPhase1
        )}): allocated ${formatINRFromPaise(hPhase2.spentPaise)}.`,
        `Unallocated remainder: ${formatINRFromPaise(
          Math.max(0, discretionaryBudgetPaise - hybTotalSpent)
        )}.`,
      ],
      assumptions: [
        `The ${request.hybridHighUtilThresholdPct}% threshold is a configurable CredUp heuristic, not an official bureau cutoff.`,
        "Missing APR balances do not participate in Phase 2 avalanche.",
      ],
    };

    return {
      id: `plan_${randomUUID().slice(0, 10)}`,
      reportId: report.id,
      selectedStrategy: request.selectedStrategy ?? "HYBRID",
      status: "OK",
      availableBudgetPaise: request.availableBudgetPaise,
      protectedCashReservePaise: request.protectedCashReservePaise,
      minimumDueReservePaise,
      discretionaryBudgetPaise,
      shortfallPaise: 0,
      minimumDueDataComplete,
      missingMinimumDueAccounts,
      minimumDueBreakdown,
      hybridThresholdPct: request.hybridHighUtilThresholdPct,
      strategies: {
        WATER_FILLING: waterFillingStrategy,
        DEBT_AVALANCHE: debtAvalancheStrategy,
        HYBRID: hybridStrategy,
      },
      disclaimer,
      createdAt: new Date().toISOString(),
    };
  }
}
