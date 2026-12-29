import { randomUUID } from "node:crypto";
import type {
  CreditReportRecord,
  DirectionalLabel,
  NormalizedAccount,
  SimulationAction,
  SimulationResult,
} from "@credup/shared-types";
import { validationError } from "../../shared/errors.js";
import { formatINRFromPaise } from "../../shared/money.js";
import { computeObservableMetrics } from "../credit-xray/creditXRayService.js";

function cloneReport(report: CreditReportRecord): CreditReportRecord {
  return {
    ...report,
    accounts: report.accounts.map((a) => ({
      ...a,
      dpdHistory: a.dpdHistory.map((d) => ({ ...d })),
    })),
    enquiries: report.enquiries.map((e) => ({ ...e })),
  };
}

export class WhatIfSimulationService {
  public simulate(
    baseline: CreditReportRecord,
    actions: SimulationAction[],
    analysisDateIso?: string
  ): SimulationResult {
    const analysisDate = analysisDateIso ?? baseline.reportDate ?? new Date().toISOString().slice(0, 10);
    const beforeMetrics = computeObservableMetrics(baseline, analysisDate);
    const simulated = cloneReport(baseline);
    const warnings: string[] = [];

    for (const action of actions) {
      if (action.type === "PAYDOWN_CARD") {
        const account = simulated.accounts.find((a) => a.id === action.accountId);
        if (!account) {
          throw validationError(`Account "${action.accountId}" was not found in the active report.`);
        }
        if (action.amountPaise > account.currentBalancePaise) {
          throw validationError(
            `Payment of ${formatINRFromPaise(action.amountPaise)} exceeds the current balance of ${formatINRFromPaise(
              account.currentBalancePaise
            )} on ${account.lenderLabel}.`,
            { amountPaise: ["Payment cannot exceed outstanding balance in V1"] }
          );
        }
        account.currentBalancePaise = Math.max(0, account.currentBalancePaise - action.amountPaise);
        warnings.push(
          `Simulated payment of ${formatINRFromPaise(action.amountPaise)} on ${account.lenderLabel}. Bureau reflection depends on lender reporting and bureau processing times.`
        );
      } else if (action.type === "CLOSE_ACCOUNT") {
        const account = simulated.accounts.find((a) => a.id === action.accountId);
        if (!account) {
          throw validationError(`Account "${action.accountId}" was not found in the active report.`);
        }
        if (account.accountStatus === "CLOSED") {
          warnings.push(`${account.lenderLabel} is already marked closed in this report.`);
          continue;
        }
        account.accountStatus = "CLOSED";
        account.closedAt = analysisDate;
        warnings.push(
          account.currentBalancePaise > 0
            ? `Closing ${account.lenderLabel} with an unpaid balance of ${formatINRFromPaise(
                account.currentBalancePaise
              )} does not erase owed debt (remaining balance is preserved in total debt). Reducing available revolving credit can also raise aggregate utilization on remaining cards.`
            : `Closing ${account.lenderLabel} is simulated on a copy only. Reducing available revolving credit can raise aggregate utilization on remaining cards, and average age of open accounts is descriptive only.`
        );
      } else if (action.type === "OPEN_NEW_ACCOUNT") {
        const newAccount: NormalizedAccount = {
          id: `sim_acc_${randomUUID().slice(0, 8)}`,
          accountType: action.accountType,
          lenderLabel: `${action.lenderLabel} (Hypothetical)`,
          maskedAccountReference: "SIM-NEW",
          accountStatus: "ACTIVE",
          contradictoryStatus: null,
          openedAt: action.openedAt,
          closedAt: null,
          creditLimitPaise: action.creditLimitPaise ?? null,
          currentBalancePaise: action.initialBalancePaise,
          overdueAmountPaise: 0,
          minimumDuePaise: null,
          dueDate: null,
          aprPercent: null,
          paymentStatus: "ON_TIME",
          dpdHistory: [],
        };
        simulated.accounts.push(newAccount);
        if (action.addEnquiry) {
          simulated.enquiries.push({
            id: `sim_enq_${randomUUID().slice(0, 8)}`,
            enquiryDate: action.openedAt,
            enquiryType: "HARD_CREDIT_ENQUIRY",
            lenderLabel: newAccount.lenderLabel,
          });
        }
        if (action.creditLimitPaise == null || action.creditLimitPaise <= 0) {
          warnings.push(
            `The hypothetical ${action.accountType} has no positive limit and is excluded from the utilization denominator.`
          );
        }
        warnings.push(
          `Opening a new account adds a hypothetical tradeline${
            action.addEnquiry ? " and enquiry" : ""
          }. CredUp does not calculate a bureau score impact for new credit.`
        );
      } else if (action.type === "ADD_ENQUIRY") {
        simulated.enquiries.push({
          id: `sim_enq_${randomUUID().slice(0, 8)}`,
          enquiryDate: action.enquiryDate,
          enquiryType: action.enquiryType,
          lenderLabel: "Hypothetical Enquiry",
        });
        warnings.push(
          "Added a hypothetical enquiry in the simulation snapshot. Bureau treatment varies by enquiry type and lender."
        );
      }
    }

    const afterMetrics = computeObservableMetrics(simulated, analysisDate);

    // Determine conservative directional label strictly on observable metrics
    let improved = 0;
    let worsened = 0;
    const notes: string[] = [];

    if (
      beforeMetrics.aggregateUtilizationPct !== null &&
      afterMetrics.aggregateUtilizationPct !== null
    ) {
      const diff = afterMetrics.aggregateUtilizationPct - beforeMetrics.aggregateUtilizationPct;
      if (diff <= -0.1) {
        improved += 1;
        notes.push(
          `Aggregate utilization moves from ${beforeMetrics.aggregateUtilizationPct.toFixed(
            1
          )}% to ${afterMetrics.aggregateUtilizationPct.toFixed(1)}%`
        );
      } else if (diff >= 0.1) {
        worsened += 1;
        notes.push(
          `Aggregate utilization rises from ${beforeMetrics.aggregateUtilizationPct.toFixed(
            1
          )}% to ${afterMetrics.aggregateUtilizationPct.toFixed(1)}%`
        );
      }
    }

    if (afterMetrics.totalBalancePaise < beforeMetrics.totalBalancePaise) {
      improved += 1;
      notes.push(
        `Total reported balance decreases from ${formatINRFromPaise(
          beforeMetrics.totalBalancePaise
        )} to ${formatINRFromPaise(afterMetrics.totalBalancePaise)}`
      );
    } else if (afterMetrics.totalBalancePaise > beforeMetrics.totalBalancePaise) {
      worsened += 1;
      notes.push(
        `Total reported balance increases from ${formatINRFromPaise(
          beforeMetrics.totalBalancePaise
        )} to ${formatINRFromPaise(afterMetrics.totalBalancePaise)}`
      );
    }

    if (afterMetrics.totalAvailableCreditPaise < beforeMetrics.totalAvailableCreditPaise) {
      worsened += 1;
      notes.push(
        `Available revolving credit decreases from ${formatINRFromPaise(
          beforeMetrics.totalAvailableCreditPaise
        )} to ${formatINRFromPaise(afterMetrics.totalAvailableCreditPaise)}`
      );
    }

    if (afterMetrics.enquiriesLast90Days > beforeMetrics.enquiriesLast90Days) {
      worsened += 1;
      notes.push(
        `90-day enquiry count increases from ${beforeMetrics.enquiriesLast90Days} to ${afterMetrics.enquiriesLast90Days}`
      );
    }

    let directionalLabel: DirectionalLabel = "NO_MATERIAL_OBSERVABLE_CHANGE";
    if (
      beforeMetrics.aggregateUtilizationPct === null &&
      afterMetrics.aggregateUtilizationPct === null &&
      improved === 0 &&
      worsened === 0
    ) {
      directionalLabel = "INSUFFICIENT_DATA";
    } else if (improved > 0 && worsened > 0) {
      directionalLabel = "MIXED_EFFECT";
    } else if (improved > 0) {
      directionalLabel = "OBSERVABLE_METRIC_IMPROVES";
    } else if (worsened > 0) {
      directionalLabel = "OBSERVABLE_METRIC_WORSENS";
    }

    const summaryExplanation =
      notes.length > 0
        ? `${notes.join(". ")}.`
        : "No material change to observable utilization, balance, or enquiry counts in this scenario.";

    return {
      id: `sim_${randomUUID().slice(0, 10)}`,
      reportId: baseline.id,
      actions,
      beforeMetrics,
      afterMetrics,
      directionalLabel,
      summaryExplanation,
      warnings,
      disclaimer:
        "This simulation calculates changes to the information you entered. It does not predict an official credit score or guarantee how a credit bureau or lender will respond.",
      createdAt: new Date().toISOString(),
    };
  }
}
