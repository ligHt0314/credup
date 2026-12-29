import type {
  CreditReportRecord,
  ThresholdCrossingCardPlan,
  ThresholdCrossingRequest,
  ThresholdCrossingResponse,
} from "@credup/shared-types";
import {
  calendarDaysBetween,
  computeUtilizationPct,
  sumPaise,
} from "../../shared/money.js";
import { isRevolvingAccount } from "../credit-xray/creditXRayService.js";

/**
 * Optional Threshold-Crossing Planner (Rules.md §8.6).
 *
 * Distinct from Water-Filling!
 * Objective: maximize the number of eligible revolving cards brought at or below
 * `targetUtilizationPct` using a bounded 0/1 knapsack dynamic programming solver
 * quantized in `granularityRupees` units (automatically coarsened for very large budgets).
 *
 * Tie-break: lowest total spend, then highest initial utilization covered.
 */
export class ThresholdCrossingPlanner {
  public plan(
    report: CreditReportRecord,
    request: ThresholdCrossingRequest,
    analysisDateIso?: string
  ): ThresholdCrossingResponse {
    const analysisDate =
      analysisDateIso ?? report.reportDate ?? new Date().toISOString().slice(0, 10);

    // 1. Reserve minimum dues across active accounts within horizon & track per-account reserve
    let minimumDueReservePaise = 0;
    const reservedMinDueByAccount = new Map<string, number>();
    const missingMinDueLabels: string[] = [];

    for (const acc of report.accounts) {
      if (acc.accountStatus === "ACTIVE" && acc.currentBalancePaise > 0) {
        if (acc.minimumDuePaise === null || acc.minimumDuePaise === undefined) {
          missingMinDueLabels.push(`${acc.lenderLabel} (${acc.maskedAccountReference})`);
        } else if (acc.minimumDuePaise > 0) {
          const daysUntilDue = acc.dueDate ? calendarDaysBetween(analysisDate, acc.dueDate) : 0;
          if (!acc.dueDate || daysUntilDue <= request.planningHorizonDays) {
            const reserved = Math.min(acc.minimumDuePaise, acc.currentBalancePaise);
            minimumDueReservePaise = sumPaise([minimumDueReservePaise, reserved]);
            reservedMinDueByAccount.set(acc.id, reserved);
          }
        }
      }
    }

    const rawDiscretionary =
      request.availableBudgetPaise - minimumDueReservePaise - request.protectedCashReservePaise;
    const shortfallPaise = rawDiscretionary < 0 ? Math.abs(rawDiscretionary) : 0;
    const discretionaryBudgetPaise = Math.max(0, rawDiscretionary);

    const missingNote =
      missingMinDueLabels.length > 0
        ? ` Note: minimum due was missing for ${missingMinDueLabels.join(", ")} and not reserved.`
        : "";
    const disclaimer = `Optional threshold-crossing heuristic (not water-filling, not an official bureau rule). Payment amounts are evaluated on post-minimum-due balances and rounded up to coarse rupee units for bounded DP selection.${missingNote}`;

    if (shortfallPaise > 0) {
      return {
        status: "INSUFFICIENT_BUDGET",
        targetUtilizationPct: request.targetUtilizationPct,
        granularityRupees: request.granularityRupees,
        minimumDueReservePaise,
        discretionaryBudgetPaise: 0,
        shortfallPaise,
        cardsCrossedCount: 0,
        totalEligibleAboveTarget: 0,
        totalAllocatedPaise: 0,
        unallocatedRemainderPaise: 0,
        cards: [],
        disclaimer,
      };
    }

    // Dynamically scale granularity for very large budgets so the DP table never silently truncates budget
    const MAX_DP_UNITS = 5000;
    let effectiveGranularityRupees = request.granularityRupees;
    if (discretionaryBudgetPaise / (effectiveGranularityRupees * 100) > MAX_DP_UNITS) {
      effectiveGranularityRupees = Math.ceil(discretionaryBudgetPaise / (MAX_DP_UNITS * 100));
    }
    const unitPaise = effectiveGranularityRupees * 100;
    const targetRatio = request.targetUtilizationPct / 100;

    interface Candidate {
      accountId: string;
      lenderLabel: string;
      maskedAccountReference: string;
      balancePaise: number;
      limitPaise: number;
      beforeUtilPct: number;
      requiredPaise: number;
      costUnits: number;
    }

    const candidates: Candidate[] = [];
    for (const acc of report.accounts) {
      if (
        acc.accountStatus !== "ACTIVE" ||
        !isRevolvingAccount(acc.accountType) ||
        acc.creditLimitPaise === null ||
        acc.creditLimitPaise <= 0 ||
        acc.currentBalancePaise <= 0
      ) {
        continue;
      }

      const postMinDueBal = Math.max(
        0,
        acc.currentBalancePaise - (reservedMinDueByAccount.get(acc.id) ?? 0)
      );
      if (postMinDueBal <= 0) continue;

      const beforeUtilPct = computeUtilizationPct(postMinDueBal, acc.creditLimitPaise) ?? 0;
      if (beforeUtilPct <= request.targetUtilizationPct) continue;

      const targetBalPaise = Math.floor(targetRatio * acc.creditLimitPaise);
      const exactRequired = Math.max(0, postMinDueBal - targetBalPaise);
      // Quantize upward to unitPaise while never exceeding post-min-due balance
      const roundedUnits = Math.ceil(exactRequired / unitPaise);
      const requiredPaise = Math.min(postMinDueBal, roundedUnits * unitPaise);
      const costUnits = Math.ceil(requiredPaise / unitPaise);

      candidates.push({
        accountId: acc.id,
        lenderLabel: acc.lenderLabel,
        maskedAccountReference: acc.maskedAccountReference,
        balancePaise: postMinDueBal,
        limitPaise: acc.creditLimitPaise,
        beforeUtilPct,
        requiredPaise,
        costUnits,
      });
    }

    if (candidates.length === 0) {
      return {
        status: "NO_CARDS_ABOVE_TARGET",
        targetUtilizationPct: request.targetUtilizationPct,
        granularityRupees: effectiveGranularityRupees,
        minimumDueReservePaise,
        discretionaryBudgetPaise,
        shortfallPaise: 0,
        cardsCrossedCount: 0,
        totalEligibleAboveTarget: 0,
        totalAllocatedPaise: 0,
        unallocatedRemainderPaise: discretionaryBudgetPaise,
        cards: [],
        disclaimer,
      };
    }

    const maxUnits = Math.floor(discretionaryBudgetPaise / unitPaise);

    // Deterministic 0/1 knapsack DP maximizing (count, -cost, sumBeforeUtil)
    interface DpState {
      count: number;
      costPaise: number;
      utilScore: number;
      chosen: number[];
    }

    const dp: Array<DpState | null> = Array.from({ length: maxUnits + 1 }, () => null);
    dp[0] = { count: 0, costPaise: 0, utilScore: 0, chosen: [] };

    const isBetter = (a: DpState, b: DpState): boolean => {
      if (a.count !== b.count) return a.count > b.count;
      if (a.costPaise !== b.costPaise) return a.costPaise < b.costPaise;
      return a.utilScore > b.utilScore;
    };

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.costUnits > maxUnits) continue;
      for (let u = maxUnits; u >= c.costUnits; u--) {
        const prev = dp[u - c.costUnits];
        if (!prev) continue;
        const nextCost = prev.costPaise + c.requiredPaise;
        if (nextCost > discretionaryBudgetPaise) continue;
        const candState: DpState = {
          count: prev.count + 1,
          costPaise: nextCost,
          utilScore: prev.utilScore + c.beforeUtilPct,
          chosen: [...prev.chosen, i],
        };
        const existing = dp[u];
        if (!existing || isBetter(candState, existing)) {
          dp[u] = candState;
        }
      }
    }

    let best: DpState = dp[0]!;
    for (const s of dp) {
      if (s && isBetter(s, best)) best = s;
    }

    const chosenSet = new Set(best.chosen);
    const cards: ThresholdCrossingCardPlan[] = candidates.map((c, idx) => {
      const selected = chosenSet.has(idx);
      const afterBal = selected ? Math.max(0, c.balancePaise - c.requiredPaise) : c.balancePaise;
      return {
        accountId: c.accountId,
        lenderLabel: c.lenderLabel,
        maskedAccountReference: c.maskedAccountReference,
        beforeUtilizationPct: c.beforeUtilPct,
        requiredPaymentPaise: c.requiredPaise,
        selectedToCross: selected,
        afterUtilizationPct: computeUtilizationPct(afterBal, c.limitPaise) ?? 0,
      };
    });

    return {
      status: "OK",
      targetUtilizationPct: request.targetUtilizationPct,
      granularityRupees: effectiveGranularityRupees,
      minimumDueReservePaise,
      discretionaryBudgetPaise,
      shortfallPaise: 0,
      cardsCrossedCount: best.count,
      totalEligibleAboveTarget: candidates.length,
      totalAllocatedPaise: best.costPaise,
      unallocatedRemainderPaise: Math.max(0, discretionaryBudgetPaise - best.costPaise),
      cards,
      disclaimer,
    };
  }
}
