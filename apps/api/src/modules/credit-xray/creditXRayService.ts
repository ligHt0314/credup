import {
  DEFAULT_THRESHOLD_CONFIG,
  type AccountMetricSummary,
  type AccountType,
  type CreditDiagnosis,
  type CreditFindingRecord,
  type CreditReportRecord,
  type FactorSummary,
  type FindingSeverity,
  type NormalizedAccount,
  type ObservableProfileMetrics,
  type UtilizationBand,
  type UtilizationThresholdConfig,
} from "@credup/shared-types";
import {
  calendarDaysBetween,
  computeUtilizationPct,
  formatINRFromPaise,
  monthsBetweenDates,
  sumPaise,
} from "../../shared/money.js";

const REVOLVING_ACCOUNT_TYPES = new Set<AccountType>([
  "CREDIT_CARD",
  "SECURED_CARD",
  "OVERDRAFT",
]);

const SECURED_ACCOUNT_TYPES = new Set<AccountType>([
  "HOME_LOAN",
  "AUTO_LOAN",
  "SECURED_CARD",
]);

const SEVERITY_RANK: Record<FindingSeverity, number> = {
  HEALTHY: 0,
  INFO: 1,
  REVIEW: 2,
  NEEDS_ATTENTION: 3,
  CRITICAL: 4,
};

export function isRevolvingAccount(type: AccountType): boolean {
  return REVOLVING_ACCOUNT_TYPES.has(type);
}

export function classifyUtilizationBand(
  pct: number | null,
  cfg: UtilizationThresholdConfig = DEFAULT_THRESHOLD_CONFIG
): UtilizationBand {
  if (pct === null) return "UNKNOWN";
  if (pct > 100) return "OVER_LIMIT";
  if (pct >= cfg.veryHighPct) return "VERY_HIGH_UTILIZATION";
  if (pct >= cfg.highPct) return "HIGH_UTILIZATION";
  if (pct >= cfg.moderatePct) return "MODERATE_UTILIZATION";
  return "LOWER_UTILIZATION";
}

function worstSeverity(list: FindingSeverity[]): FindingSeverity {
  if (list.length === 0) return "HEALTHY";
  return list.reduce((worst, cur) => (SEVERITY_RANK[cur] > SEVERITY_RANK[worst] ? cur : worst));
}

export function computeObservableMetrics(
  report: CreditReportRecord,
  analysisDateIso: string,
  thresholds: UtilizationThresholdConfig = DEFAULT_THRESHOLD_CONFIG
): ObservableProfileMetrics {
  const excludedAccountLabels: string[] = [];
  let revolvingEligibleCount = 0;
  let revolvingExcludedCount = 0;
  let totalRevolvingBalancePaise = 0;
  let totalRevolvingLimitPaise = 0;
  let maxCardUtilizationPct: number | null = null;
  let overdueAccountsCount = 0;
  let securedAccountsCount = 0;
  let unsecuredAccountsCount = 0;
  const openAccountAges: number[] = [];

  const accountMetrics: AccountMetricSummary[] = report.accounts.map((acc) => {
    const isRevolving = isRevolvingAccount(acc.accountType);
    const isOpen = acc.accountStatus === "ACTIVE";
    const ageMonths = acc.openedAt ? monthsBetweenDates(acc.openedAt, analysisDateIso) : null;

    if (isOpen && ageMonths !== null) {
      openAccountAges.push(ageMonths);
    }

    if (SECURED_ACCOUNT_TYPES.has(acc.accountType)) {
      securedAccountsCount += 1;
    } else {
      unsecuredAccountsCount += 1;
    }

    const hasOverdue =
      (acc.overdueAmountPaise !== null && acc.overdueAmountPaise > 0) ||
      acc.paymentStatus === "OVERDUE" ||
      acc.paymentStatus === "DELINQUENT";
    if (hasOverdue) {
      overdueAccountsCount += 1;
    }

    let includedInUtilization = false;
    let exclusionReason: string | null = null;
    let utilizationPct: number | null = null;

    if (isRevolving) {
      if (!isOpen) {
        exclusionReason = `Account status is ${acc.accountStatus}`;
        revolvingExcludedCount += 1;
        excludedAccountLabels.push(`${acc.lenderLabel} (${exclusionReason})`);
      } else if (acc.creditLimitPaise === null || acc.creditLimitPaise <= 0) {
        exclusionReason = "Credit limit is missing or zero";
        revolvingExcludedCount += 1;
        excludedAccountLabels.push(`${acc.lenderLabel} (${exclusionReason})`);
      } else {
        includedInUtilization = true;
        revolvingEligibleCount += 1;
        utilizationPct = computeUtilizationPct(acc.currentBalancePaise, acc.creditLimitPaise);
        totalRevolvingBalancePaise = sumPaise([totalRevolvingBalancePaise, acc.currentBalancePaise]);
        totalRevolvingLimitPaise = sumPaise([totalRevolvingLimitPaise, acc.creditLimitPaise]);
        if (utilizationPct !== null) {
          maxCardUtilizationPct =
            maxCardUtilizationPct === null
              ? utilizationPct
              : Math.max(maxCardUtilizationPct, utilizationPct);
        }
      }
    } else {
      exclusionReason = "Non-revolving installment account";
    }

    const utilizationBand = classifyUtilizationBand(utilizationPct, thresholds);

    return {
      accountId: acc.id,
      lenderLabel: acc.lenderLabel,
      maskedAccountReference: acc.maskedAccountReference,
      accountType: acc.accountType,
      accountStatus: acc.accountStatus,
      isRevolving,
      includedInUtilization,
      exclusionReason,
      currentBalancePaise: acc.currentBalancePaise,
      creditLimitPaise: acc.creditLimitPaise,
      utilizationPct,
      utilizationBand,
      isOverLimit: utilizationPct !== null && utilizationPct > 100,
      minimumDuePaise: acc.minimumDuePaise,
      dueDate: acc.dueDate,
      aprPercent: acc.aprPercent,
      accountAgeMonths: ageMonths,
    };
  });

  const activeAccounts = report.accounts.filter((a) => a.accountStatus === "ACTIVE").length;
  const closedOrSettledAccounts = report.accounts.filter(
    (a) => a.accountStatus === "CLOSED" || a.accountStatus === "SETTLED"
  ).length;
  // Include all positive balances even if an account is marked CLOSED (closing does not erase unpaid debt)
  const totalBalancePaise = sumPaise(
    report.accounts.filter((a) => a.currentBalancePaise > 0).map((a) => a.currentBalancePaise)
  );
  const totalAvailableCreditPaise = Math.max(0, totalRevolvingLimitPaise - totalRevolvingBalancePaise);
  const aggregateUtilizationPct = computeUtilizationPct(
    totalRevolvingBalancePaise,
    totalRevolvingLimitPaise
  );

  const averageOpenAccountAgeMonths =
    openAccountAges.length > 0
      ? Math.round((openAccountAges.reduce((s, n) => s + n, 0) / openAccountAges.length) * 10) / 10
      : null;

  let enquiriesLast90Days = 0;
  let enquiriesLast180Days = 0;
  for (const enq of report.enquiries) {
    const daysAgo = calendarDaysBetween(enq.enquiryDate, analysisDateIso);
    if (daysAgo >= 0 && daysAgo <= thresholds.enquiryLookbackShortDays) {
      enquiriesLast90Days += 1;
    }
    if (daysAgo >= 0 && daysAgo <= thresholds.enquiryLookbackLongDays) {
      enquiriesLast180Days += 1;
    }
  }

  return {
    analysisDate: analysisDateIso,
    totalAccounts: report.accounts.length,
    activeAccounts,
    closedOrSettledAccounts,
    revolvingEligibleCount,
    revolvingExcludedCount,
    excludedAccountLabels,
    totalBalancePaise,
    totalRevolvingBalancePaise,
    totalRevolvingLimitPaise,
    totalAvailableCreditPaise,
    aggregateUtilizationPct,
    aggregateUtilizationBand: classifyUtilizationBand(aggregateUtilizationPct, thresholds),
    maxCardUtilizationPct,
    averageOpenAccountAgeMonths,
    enquiriesLast90Days,
    enquiriesLast180Days,
    overdueAccountsCount,
    securedAccountsCount,
    unsecuredAccountsCount,
    accounts: accountMetrics,
  };
}

function findPossibleDuplicatePairs(
  accounts: NormalizedAccount[]
): Array<[NormalizedAccount, NormalizedAccount]> {
  const pairs: Array<[NormalizedAccount, NormalizedAccount]> = [];
  for (let i = 0; i < accounts.length; i++) {
    for (let j = i + 1; j < accounts.length; j++) {
      const a = accounts[i];
      const b = accounts[j];
      const sameLender = a.lenderLabel.trim().toLowerCase() === b.lenderLabel.trim().toLowerCase();
      const sameMasked =
        a.maskedAccountReference.trim().toLowerCase() ===
        b.maskedAccountReference.trim().toLowerCase();
      const sameType = a.accountType === b.accountType;
      const sameOpenDate = (a.openedAt ?? "") === (b.openedAt ?? "");
      if (sameLender && sameMasked && sameType && sameOpenDate) {
        pairs.push([a, b]);
      }
    }
  }
  return pairs;
}

export class CreditXRayService {
  private readonly thresholds: UtilizationThresholdConfig;

  constructor(thresholds: UtilizationThresholdConfig = DEFAULT_THRESHOLD_CONFIG) {
    this.thresholds = thresholds;
  }

  public analyze(report: CreditReportRecord, analysisDateIso?: string): CreditDiagnosis {
    const analysisDate = analysisDateIso ?? report.reportDate ?? new Date().toISOString().slice(0, 10);
    const metrics = computeObservableMetrics(report, analysisDate, this.thresholds);
    const findings: CreditFindingRecord[] = [];
    const anomalies: CreditFindingRecord[] = [];
    let findingCounter = 0;

    const nextId = (prefix: string) => `${prefix}_${report.id}_${++findingCounter}`;

    // 1. Report freshness / missing date
    if (!report.reportDate) {
      const flag: CreditFindingRecord = {
        id: nextId("anom"),
        factor: "DATA_QUALITY",
        severity: "REVIEW",
        ruleCode: "UNKNOWN_REPORT_DATE",
        title: "Report date is missing",
        evidenceReference: `report:${report.id}.reportDate`,
        explanation:
          "No report date was included in this input, so data freshness and enquiry lookback windows rely on today's analysis date.",
        recommendedAction:
          "Confirm the original report date before drawing conclusions about recent enquiries or account balances.",
        horizon: "DATA_REVIEW",
        accountId: null,
        dismissed: false,
      };
      findings.push(flag);
      anomalies.push(flag);
    }

    // 2. No-score / thin-file handling
    if (report.reportedScore === null) {
      findings.push({
        id: nextId("info"),
        factor: "CREDIT_AGE",
        severity: "INFO",
        ruleCode: "NO_SCORE_AVAILABLE",
        title: "No bureau score available in this report",
        evidenceReference: `report:${report.id}.reportedScore`,
        explanation:
          "This report does not contain a numeric bureau score. A thin or new credit file is not a poor score and is never displayed as zero.",
        recommendedAction:
          "Continue making on-time payments on any existing account and avoid unnecessary applications while building history.",
        horizon: "LONGER_TERM",
        accountId: null,
        dismissed: false,
      });
    }

    // 3. Account-level diagnostics
    for (const acc of report.accounts) {
      const m = metrics.accounts.find((item) => item.accountId === acc.id)!;

      // Missing credit limit on active revolving account
      if (m.isRevolving && acc.accountStatus === "ACTIVE" && (acc.creditLimitPaise === null || acc.creditLimitPaise <= 0)) {
        const flag: CreditFindingRecord = {
          id: nextId("anom"),
          factor: "DATA_QUALITY",
          severity: "REVIEW",
          ruleCode: "MISSING_CREDIT_LIMIT",
          title: `Missing credit limit for ${acc.lenderLabel}`,
          evidenceReference: `account:${acc.maskedAccountReference}.creditLimit`,
          explanation:
            "This revolving account has no positive credit limit reported, so CredUp excluded it from utilization ratios rather than assuming zero.",
          recommendedAction:
            "Verify the sanctioned credit limit on your latest issuer statement before optimizing repayment across cards.",
          horizon: "DATA_REVIEW",
          accountId: acc.id,
          dismissed: false,
        };
        findings.push(flag);
        anomalies.push(flag);
      }

      // Contradictory account status
      if (acc.contradictoryStatus && acc.contradictoryStatus !== acc.accountStatus) {
        const isClosedVsOpen =
          (acc.accountStatus === "ACTIVE" && acc.contradictoryStatus === "CLOSED") ||
          (acc.accountStatus === "CLOSED" && acc.contradictoryStatus === "ACTIVE");
        const flag: CreditFindingRecord = {
          id: nextId("anom"),
          factor: "DATA_QUALITY",
          severity: "REVIEW",
          ruleCode: isClosedVsOpen ? "CLOSED_ACCOUNT_WITH_OPEN_STATUS" : "CONTRADICTORY_ACCOUNT_STATUS",
          title: `Conflicting status fields on ${acc.lenderLabel}`,
          evidenceReference: `account:${acc.maskedAccountReference}.accountStatus (${acc.accountStatus} vs ${acc.contradictoryStatus})`,
          explanation: `The normalized report contains conflicting status values (${acc.accountStatus} and ${acc.contradictoryStatus})${
            acc.closedAt ? ` along with a closure date of ${acc.closedAt}` : ""
          }. Review the source statement and closure letter before drafting a dispute.`,
          recommendedAction:
            "Gather your no-dues or closure confirmation letter and consider preparing a dispute draft if the lender still reports it active.",
          horizon: "DATA_REVIEW",
          accountId: acc.id,
          dismissed: false,
        };
        findings.push(flag);
        anomalies.push(flag);
      }

      // Overdue / DPD findings
      const recentLate = acc.dpdHistory.filter((d) => d.daysPastDue > 0);
      if (
        (acc.overdueAmountPaise !== null && acc.overdueAmountPaise > 0) ||
        acc.paymentStatus === "OVERDUE" ||
        acc.paymentStatus === "DELINQUENT"
      ) {
        findings.push({
          id: nextId("pay"),
          factor: "PAYMENT_HISTORY",
          severity: "CRITICAL",
          ruleCode: "OVERDUE_REPORTED",
          title: `Overdue payment reported on ${acc.lenderLabel}`,
          evidenceReference: `account:${acc.maskedAccountReference} (overdue ${formatINRFromPaise(
            acc.overdueAmountPaise ?? 0
          )}, ${recentLate.length} DPD period(s))`,
          explanation:
            "This report records an overdue balance or late payment status. First confirm whether the record matches your bank statements; accurate overdue balances should be prioritized before discretionary card paydown.",
          recommendedAction:
            "Verify the overdue amount with the lender. If accurate, clear the minimum/overdue amount first; if inaccurate, gather payment proofs and prepare a dispute draft.",
          horizon: "FAST_ACTION",
          accountId: acc.id,
          dismissed: false,
        });
      } else if (recentLate.length > 0) {
        findings.push({
          id: nextId("pay"),
          factor: "PAYMENT_HISTORY",
          severity: "NEEDS_ATTENTION",
          ruleCode: "HISTORICAL_DPD_PRESENT",
          title: `Historical DPD entries on ${acc.lenderLabel}`,
          evidenceReference: `account:${acc.maskedAccountReference}.dpdHistory (${recentLate
            .map((r) => `${r.period}: ${r.daysPastDue} DPD`)
            .join(", ")})`,
          explanation:
            "No current overdue balance is reported, but prior months show days-past-due markers. Historical entries remain part of the record unless the lender confirms an error.",
          recommendedAction:
            "Maintain consistent on-time payments going forward and review whether any past DPD marker contradicts your payment receipts.",
          horizon: "LONGER_TERM",
          accountId: acc.id,
          dismissed: false,
        });
      }

      // Settled status (educational, NOT automatically labelled an error)
      if (acc.accountStatus === "SETTLED") {
        const flag: CreditFindingRecord = {
          id: nextId("set"),
          factor: "PAYMENT_HISTORY",
          severity: "REVIEW",
          ruleCode: "SETTLED_STATUS_PRESENT",
          title: `Settled status recorded on ${acc.lenderLabel}`,
          evidenceReference: `account:${acc.maskedAccountReference}.accountStatus = SETTLED`,
          explanation:
            "A settled status generally indicates the account was resolved for less than the full scheduled amount. It is not automatically a reporting error and cannot simply be switched to closed without lender review and confirmation.",
          recommendedAction:
            "Review your settlement agreement. Only raise a dispute if the account was paid in full and should reflect closure per lender confirmation.",
          horizon: "LONGER_TERM",
          accountId: acc.id,
          dismissed: false,
        };
        findings.push(flag);
      }

      // Per-card utilization findings (heuristic thresholds)
      if (m.includedInUtilization && m.utilizationPct !== null) {
        if (m.utilizationPct > 100) {
          findings.push({
            id: nextId("util"),
            factor: "UTILIZATION",
            severity: "CRITICAL",
            ruleCode: "OVER_LIMIT_UTILIZATION",
            title: `${acc.lenderLabel} is over its reported limit (${m.utilizationPct.toFixed(1)}%)`,
            evidenceReference: `account:${acc.maskedAccountReference} (${formatINRFromPaise(
              acc.currentBalancePaise
            )} / ${formatINRFromPaise(acc.creditLimitPaise!)})`,
            explanation: `Reported balance exceeds the reported credit limit. Exact utilization is preserved without clamping.`,
            recommendedAction:
              "Confirm charges and fees on your statement and test bringing this card down in the Paydown Planner after reserving minimum dues.",
            horizon: "FAST_ACTION",
            accountId: acc.id,
            dismissed: false,
          });
        } else if (m.utilizationPct >= this.thresholds.veryHighPct) {
          findings.push({
            id: nextId("util"),
            factor: "UTILIZATION",
            severity: "NEEDS_ATTENTION",
            ruleCode: "HIGH_CARD_UTILIZATION",
            title: `Very high utilization on ${acc.lenderLabel} (${m.utilizationPct.toFixed(1)}%)`,
            evidenceReference: `account:${acc.maskedAccountReference} (${formatINRFromPaise(
              acc.currentBalancePaise
            )} / ${formatINRFromPaise(acc.creditLimitPaise!)})`,
            explanation: `This card is above the ${this.thresholds.veryHighPct}% CredUp heuristic threshold (not an official bureau cutoff). High revolving balances reduce available credit.`,
            recommendedAction:
              "Use the What-If Simulator or Paydown Optimizer to compare how an affordable repayment reduces this card's utilization.",
            horizon: "FAST_ACTION",
            accountId: acc.id,
            dismissed: false,
          });
        } else if (m.utilizationPct >= this.thresholds.highPct) {
          findings.push({
            id: nextId("util"),
            factor: "UTILIZATION",
            severity: "REVIEW",
            ruleCode: "HIGH_CARD_UTILIZATION",
            title: `Elevated utilization on ${acc.lenderLabel} (${m.utilizationPct.toFixed(1)}%)`,
            evidenceReference: `account:${acc.maskedAccountReference} (${formatINRFromPaise(
              acc.currentBalancePaise
            )} / ${formatINRFromPaise(acc.creditLimitPaise!)})`,
            explanation: `This card is above the ${this.thresholds.highPct}% CredUp heuristic threshold. Note that this is a product heuristic, not an official CIBIL cutoff.`,
            recommendedAction:
              "Consider prioritizing this balance in the Paydown Planner if your minimum dues and cash reserve are covered.",
            horizon: "FAST_ACTION",
            accountId: acc.id,
            dismissed: false,
          });
        }
      }
    }

    // 4. Duplicate tradeline check (cautious wording)
    for (const [a, b] of findPossibleDuplicatePairs(report.accounts)) {
      const flag: CreditFindingRecord = {
        id: nextId("dup"),
        factor: "DATA_QUALITY",
        severity: "REVIEW",
        ruleCode: "POSSIBLE_DUPLICATE_TRADELINE",
        title: `Possible duplicate tradeline: ${a.lenderLabel} (${a.maskedAccountReference})`,
        evidenceReference: `accounts:${a.id} & ${b.id} (${a.lenderLabel}, ${a.maskedAccountReference}, opened ${
          a.openedAt ?? "unknown"
        })`,
        explanation:
          "Two entries share the same lender label, masked reference, account type, and opening date. CredUp labels this a possible duplicate pending user confirmation and never deletes entries automatically.",
        recommendedAction:
          "Compare against your bank statement or full bureau report. If confirmed as duplicated, prepare an evidence-backed dispute draft.",
        horizon: "DATA_REVIEW",
        accountId: a.id,
        dismissed: false,
      };
      findings.push(flag);
      anomalies.push(flag);
    }

    // 5. Aggregate utilization summary finding
    if (metrics.aggregateUtilizationPct !== null && metrics.aggregateUtilizationPct >= this.thresholds.highPct) {
      findings.push({
        id: nextId("agg"),
        factor: "UTILIZATION",
        severity:
          metrics.aggregateUtilizationPct >= this.thresholds.veryHighPct
            ? "NEEDS_ATTENTION"
            : "REVIEW",
        ruleCode: "HIGH_AGGREGATE_UTILIZATION",
        title: `Aggregate utilization is ${metrics.aggregateUtilizationPct.toFixed(1)}% across ${metrics.revolvingEligibleCount} eligible card(s)`,
        evidenceReference: `aggregate:${formatINRFromPaise(
          metrics.totalRevolvingBalancePaise
        )} / ${formatINRFromPaise(metrics.totalRevolvingLimitPaise)}`,
        explanation: `Calculated across ${metrics.revolvingEligibleCount} open revolving account(s) with valid positive limits. This threshold is a CredUp heuristic, not an official bureau formula.`,
        recommendedAction:
          "Compare Water-Filling, Debt Avalanche, and Hybrid allocations in the Paydown Planner.",
        horizon: "FAST_ACTION",
        accountId: null,
        dismissed: false,
      });
    }

    // 6. Recent enquiries finding
    if (metrics.enquiriesLast90Days >= 3) {
      findings.push({
        id: nextId("enq"),
        factor: "ENQUIRIES",
        severity: "REVIEW",
        ruleCode: "RECENT_ENQUIRIES_CLUSTER",
        title: `${metrics.enquiriesLast90Days} enquiries recorded in the last ${this.thresholds.enquiryLookbackShortDays} days`,
        evidenceReference: `enquiries:${metrics.enquiriesLast90Days} within ${this.thresholds.enquiryLookbackShortDays}d (${metrics.enquiriesLast180Days} within ${this.thresholds.enquiryLookbackLongDays}d)`,
        explanation:
          "Multiple recent applications are recorded in the lookback window. CredUp does not assert this matches a bureau's scoring window, and unknown enquiry types are not assumed to be hard pulls.",
        recommendedAction:
          "Review whether each enquiry was authorized by you and consider spacing out optional credit applications.",
        horizon: "LONGER_TERM",
        accountId: null,
        dismissed: false,
      });
    }

    // Build factor summaries
    const factors: FactorSummary[] = [
      this.buildPaymentFactor(metrics, findings),
      this.buildUtilizationFactor(metrics, findings),
      this.buildAgeFactor(metrics, findings),
      this.buildEnquiriesFactor(metrics, findings),
      this.buildMixFactor(metrics),
    ];

    if (anomalies.length > 0) {
      factors.push({
        factor: "DATA_QUALITY",
        label: "Report Quality & Anomalies",
        status: worstSeverity(anomalies.map((a) => a.severity)),
        headline: `${anomalies.length} item(s) flagged for review`,
        detail:
          "Includes potential duplicates, conflicting status fields, or missing values that require user verification before any dispute.",
        evidenceCount: anomalies.length,
      });
    }

    const overallStatus = worstSeverity(findings.map((f) => f.severity));

    return {
      reportId: report.id,
      personaId: report.personaId,
      isSynthetic: report.isSynthetic,
      reportedScore: report.reportedScore,
      scoreProvider: report.scoreProvider,
      reportDate: report.reportDate,
      thresholdConfig: this.thresholds,
      disclaimer:
        "CredUp passes through reported scores only and calculates observable account metrics using transparent heuristics. It does not compute an official bureau score or predict score-point changes.",
      overallStatus,
      metrics,
      factors,
      findings,
      anomalies,
    };
  }

  private buildPaymentFactor(
    metrics: ObservableProfileMetrics,
    findings: CreditFindingRecord[]
  ): FactorSummary {
    const related = findings.filter((f) => f.factor === "PAYMENT_HISTORY");
    if (metrics.totalAccounts === 0) {
      return {
        factor: "PAYMENT_HISTORY",
        label: "Payment History",
        status: "INFO",
        headline: "Insufficient data",
        detail: "No accounts are included in this report.",
        evidenceCount: 0,
      };
    }
    if (metrics.overdueAccountsCount > 0) {
      return {
        factor: "PAYMENT_HISTORY",
        label: "Payment History",
        status: "CRITICAL",
        headline: `${metrics.overdueAccountsCount} overdue account(s) reported`,
        detail: "Review overdue entries against statements and prioritize required dues before discretionary repayment.",
        evidenceCount: related.length,
      };
    }
    if (related.length > 0) {
      return {
        factor: "PAYMENT_HISTORY",
        label: "Payment History",
        status: worstSeverity(related.map((r) => r.severity)),
        headline: "Historical entries to review",
        detail: "No current overdue balance is reported, though historical DPD or settled status entries are present.",
        evidenceCount: related.length,
      };
    }
    return {
      factor: "PAYMENT_HISTORY",
      label: "Payment History",
      status: "HEALTHY",
      headline: "No overdue entries reported",
      detail: "All reported accounts show on-time or clean current payment status in this snapshot.",
      evidenceCount: 0,
    };
  }

  private buildUtilizationFactor(
    metrics: ObservableProfileMetrics,
    findings: CreditFindingRecord[]
  ): FactorSummary {
    const related = findings.filter((f) => f.factor === "UTILIZATION");
    if (metrics.aggregateUtilizationPct === null) {
      return {
        factor: "UTILIZATION",
        label: "Credit Utilization",
        status: "INFO",
        headline: "No eligible revolving limits",
        detail:
          "Utilization cannot be computed because no active revolving account has a known positive credit limit.",
        evidenceCount: related.length,
      };
    }
    const maxPart =
      metrics.maxCardUtilizationPct !== null
        ? ` Highest single card: ${metrics.maxCardUtilizationPct.toFixed(1)}%.`
        : "";
    return {
      factor: "UTILIZATION",
      label: "Credit Utilization",
      status: worstSeverity(related.map((r) => r.severity)),
      headline: `${metrics.aggregateUtilizationPct.toFixed(1)}% aggregate`,
      detail: `Across ${metrics.revolvingEligibleCount} eligible revolving account(s).${maxPart}${
        metrics.revolvingExcludedCount > 0
          ? ` ${metrics.revolvingExcludedCount} excluded due to missing limit or inactive status.`
          : ""
      }`,
      evidenceCount: related.length,
    };
  }

  private buildAgeFactor(
    metrics: ObservableProfileMetrics,
    findings: CreditFindingRecord[]
  ): FactorSummary {
    const related = findings.filter((f) => f.factor === "CREDIT_AGE");
    if (metrics.averageOpenAccountAgeMonths === null) {
      return {
        factor: "CREDIT_AGE",
        label: "Account Age (Descriptive)",
        status: "INFO",
        headline: "Unknown",
        detail: "No open accounts with known opening dates were found.",
        evidenceCount: related.length,
      };
    }
    const yrs = (metrics.averageOpenAccountAgeMonths / 12).toFixed(1);
    return {
      factor: "CREDIT_AGE",
      label: "Account Age (Descriptive)",
      status: metrics.averageOpenAccountAgeMonths < 12 ? "INFO" : "HEALTHY",
      headline: `${metrics.averageOpenAccountAgeMonths} mo avg (~${yrs} yr)`,
      detail:
        "Average age of open accounts in this dataset. This is a descriptive statistic and does not reproduce a bureau's proprietary age calculation.",
      evidenceCount: related.length,
    };
  }

  private buildEnquiriesFactor(
    metrics: ObservableProfileMetrics,
    findings: CreditFindingRecord[]
  ): FactorSummary {
    const related = findings.filter((f) => f.factor === "ENQUIRIES");
    return {
      factor: "ENQUIRIES",
      label: "Recent Enquiries",
      status: metrics.enquiriesLast90Days >= 3 ? "REVIEW" : "HEALTHY",
      headline: `${metrics.enquiriesLast90Days} in 90d · ${metrics.enquiriesLast180Days} in 180d`,
      detail:
        "Product-configured lookback windows (not official bureau cutoffs). Unknown enquiry types are shown separately rather than assumed to be hard pulls.",
      evidenceCount: related.length,
    };
  }

  private buildMixFactor(metrics: ObservableProfileMetrics): FactorSummary {
    return {
      factor: "CREDIT_MIX",
      label: "Account Mix (Descriptive)",
      status: "INFO",
      headline: `${metrics.securedAccountsCount} secured · ${metrics.unsecuredAccountsCount} unsecured`,
      detail:
        "Descriptive mix of reported account types. CredUp never recommends opening a new loan solely to diversify credit mix.",
      evidenceCount: 0,
    };
  }
}
