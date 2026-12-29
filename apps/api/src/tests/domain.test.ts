import { CreditReportImportSchema } from "@credup/shared-types";
import { CreditXRayService } from "../modules/credit-xray/creditXRayService.js";
import { WhatIfSimulationService } from "../modules/simulation/whatIfSimulationService.js";
import { PaydownOptimizerService } from "../modules/optimizer/paydownOptimizerService.js";
import {
  RoadmapAndDisputeService,
  computeDisputeTimeline,
} from "../modules/roadmap/roadmapAndDisputeService.js";
import { AnalyticsService, sanitizeAnalyticsProperties } from "../modules/analytics/analyticsService.js";
import { AiCoachService } from "../modules/ai-coach/aiCoachService.js";
import { ThresholdCrossingPlanner } from "../modules/optimizer/thresholdCrossingPlanner.js";
import { getPersonaFixture } from "../modules/personas/personaLoader.js";
import { materializeReportRecord } from "../shared/store.js";

describe("CreditXRayService", () => {
  const xray = new CreditXRayService();

  it("handles NTC Beginner without representing missing score as zero", () => {
    const fixture = getPersonaFixture("NTC_BEGINNER")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const diag = xray.analyze(report, "2026-12-20");

    expect(diag.reportedScore).toBeNull();
    expect(diag.findings.some((f) => f.ruleCode === "NO_SCORE_AVAILABLE")).toBe(true);
    expect(diag.anomalies.length).toBe(0);
    expect(diag.metrics.aggregateUtilizationPct).toBeCloseTo(11.2, 1);
  });

  it("flags high utilization and overdue/settled records accurately without false positives", () => {
    const delFixture = getPersonaFixture("DELINQUENCY_RECOVERY")!;
    const delReport = materializeReportRecord("s2", delFixture.report, delFixture.id);
    const delDiag = xray.analyze(delReport, "2026-12-20");

    expect(delDiag.findings.some((f) => f.ruleCode === "OVERDUE_REPORTED")).toBe(true);
    expect(delDiag.findings.some((f) => f.ruleCode === "SETTLED_STATUS_PRESENT")).toBe(true);
    expect(delDiag.anomalies.some((f) => f.ruleCode === "SETTLED_STATUS_PRESENT")).toBe(false);
    expect(delDiag.anomalies.some((f) => f.accountId === "del_acc_3")).toBe(false);
  });

  it("detects possible duplicates, contradictory status, missing limit, and missing report date", () => {
    const errFixture = getPersonaFixture("REPORT_ERROR")!;
    const errReport = materializeReportRecord("s3", errFixture.report, errFixture.id);
    const diag = xray.analyze(errReport, "2026-12-20");

    const codes = diag.anomalies.map((a) => a.ruleCode);
    expect(codes).toContain("POSSIBLE_DUPLICATE_TRADELINE");
    expect(codes).toContain("CLOSED_ACCOUNT_WITH_OPEN_STATUS");
    expect(codes).toContain("MISSING_CREDIT_LIMIT");
    expect(codes).toContain("UNKNOWN_REPORT_DATE");
  });

  it("preserves over-limit utilization (>100%) without clamping", () => {
    const fixture = getPersonaFixture("NTC_BEGINNER")!;
    const report = materializeReportRecord("s4", fixture.report, fixture.id);
    report.accounts[0].creditLimitPaise = 1000000;
    report.accounts[0].currentBalancePaise = 1250000;

    const diag = xray.analyze(report, "2026-12-20");
    expect(diag.metrics.accounts[0].utilizationPct).toBe(125);
    expect(diag.metrics.accounts[0].isOverLimit).toBe(true);
    expect(diag.findings.some((f) => f.ruleCode === "OVER_LIMIT_UTILIZATION")).toBe(true);
  });
});

describe("CreditReportImportSchema PII validation", () => {
  it("explicitly rejects prohibited sensitive fields at root and nested inside accounts", () => {
    const rootRes = CreditReportImportSchema.safeParse({
      schemaVersion: "1.0",
      sourceType: "SYNTHETIC",
      isSynthetic: true,
      pan: "ABCDE1234F",
      accounts: [],
    });
    expect(rootRes.success).toBe(false);
    if (!rootRes.success) {
      expect(rootRes.error.issues[0].message).toContain('Prohibited sensitive field "pan"');
    }

    const nestedRes = CreditReportImportSchema.safeParse({
      schemaVersion: "1.0",
      sourceType: "SYNTHETIC",
      isSynthetic: true,
      accounts: [
        {
          accountType: "CREDIT_CARD",
          lenderLabel: "Test Bank",
          maskedAccountReference: "XXXX-1234",
          accountStatus: "ACTIVE",
          currentBalancePaise: 10000,
          aadhaar: "123456789012",
        },
      ],
    });
    expect(nestedRes.success).toBe(false);
    if (!nestedRes.success) {
      expect(nestedRes.error.issues[0].message).toContain('Prohibited sensitive field "aadhaar"');
    }
  });
});

describe("WhatIfSimulationService", () => {
  const sim = new WhatIfSimulationService();

  it("computes exact before/after paydown metrics without mutating baseline", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const origBalance = report.accounts[0].currentBalancePaise;

    const result = sim.simulate(
      report,
      [{ type: "PAYDOWN_CARD", accountId: "util_acc_1", amountPaise: 2500000 }],
      "2026-12-23"
    );

    expect(report.accounts[0].currentBalancePaise).toBe(origBalance);
    expect(result.afterMetrics.totalRevolvingBalancePaise).toBe(
      result.beforeMetrics.totalRevolvingBalancePaise - 2500000
    );
    expect(result.afterMetrics.aggregateUtilizationPct!).toBeLessThan(
      result.beforeMetrics.aggregateUtilizationPct!
    );
    expect(result.directionalLabel).toBe("OBSERVABLE_METRIC_IMPROVES");
  });

  it("rejects paydown exceeding outstanding balance", () => {
    const fixture = getPersonaFixture("NTC_BEGINNER")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);

    expect(() =>
      sim.simulate(report, [{ type: "PAYDOWN_CARD", accountId: "ntc_acc_1", amountPaise: 99999999 }])
    ).toThrow(/exceeds the current balance/);
  });

  it("preserves unpaid balance and flags worsening when closing a card with balance", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const result = sim.simulate(
      report,
      [{ type: "CLOSE_ACCOUNT", accountId: "util_acc_2" }],
      "2026-12-23"
    );

    // Closing a card with ₹42,000 unpaid balance must NOT erase debt from totalBalancePaise
    expect(result.afterMetrics.totalBalancePaise).toBe(result.beforeMetrics.totalBalancePaise);
    expect(result.afterMetrics.totalAvailableCreditPaise).toBeLessThan(
      result.beforeMetrics.totalAvailableCreditPaise
    );
    expect(result.directionalLabel).toBe("OBSERVABLE_METRIC_WORSENS");
  });
});

describe("PaydownOptimizerService", () => {
  const opt = new PaydownOptimizerService();

  it("blocks discretionary allocation with INSUFFICIENT_BUDGET when budget cannot cover minimum dues + reserve", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const res = opt.optimize(
      report,
      {
        availableBudgetPaise: 1500000,
        protectedCashReservePaise: 0,
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: 50,
        minimumDueDataConfirmed: true,
      },
      "2026-12-23"
    );

    expect(res.status).toBe("INSUFFICIENT_BUDGET");
    expect(res.shortfallPaise).toBe(415000);
    expect(res.discretionaryBudgetPaise).toBe(0);
    expect(res.strategies.WATER_FILLING.totalAllocatedPaise).toBe(0);
    expect(res.strategies.DEBT_AVALANCHE.totalAllocatedPaise).toBe(0);
    expect(res.strategies.HYBRID.totalAllocatedPaise).toBe(0);
  });

  it("blocks discretionary allocation with INCOMPLETE_MINIMUM_DUE_DATA when unconfirmed", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    report.accounts[0].minimumDuePaise = null;

    const res = opt.optimize(
      report,
      {
        availableBudgetPaise: 5000000,
        protectedCashReservePaise: 0,
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: 50,
        minimumDueDataConfirmed: false,
      },
      "2026-12-23"
    );

    expect(res.status).toBe("INCOMPLETE_MINIMUM_DUE_DATA");
    expect(res.discretionaryBudgetPaise).toBe(0);
    expect(res.strategies.WATER_FILLING.totalAllocatedPaise).toBe(0);
    expect(res.missingMinimumDueAccounts.length).toBe(1);
  });

  it("runs water-filling and avalanche on post-minimum-due balances without double-paying", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    // Total min dues = 1,915,000 paise. Give 4,915,000 paise -> 3,000,000 discretionary (₹30,000)
    const res = opt.optimize(
      report,
      {
        availableBudgetPaise: 4915000,
        protectedCashReservePaise: 0,
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: 50,
        minimumDueDataConfirmed: true,
        selectedStrategy: "WATER_FILLING",
      },
      "2026-12-23"
    );

    expect(res.status).toBe("OK");
    expect(res.selectedStrategy).toBe("WATER_FILLING");
    expect(res.discretionaryBudgetPaise).toBe(3000000);

    const wf = res.strategies.WATER_FILLING;
    expect(wf.totalAllocatedPaise).toBe(3000000);
    expect(wf.unallocatedRemainderPaise).toBe(0);
    expect(wf.afterMaxUtilizationPct!).toBeLessThan(wf.beforeMaxUtilizationPct!);

    for (const row of wf.allocations) {
      expect(row.allocatedPaise).toBeLessThanOrEqual(row.currentBalancePaise);
      expect(row.afterBalancePaise).toBe(row.currentBalancePaise - row.allocatedPaise);
    }

    // util_acc_3 balance is ₹29,000 minus ₹1,450 min due = ₹27,550 (2,755,000 paise)
    // Remaining ₹2,450 (245,000 paise) flows to util_acc_1 (42.0% APR)
    const av = res.strategies.DEBT_AVALANCHE;
    const acc3Alloc = av.allocations.find((a) => a.accountId === "util_acc_3")!.allocatedPaise;
    const acc1Alloc = av.allocations.find((a) => a.accountId === "util_acc_1")!.allocatedPaise;
    expect(acc3Alloc).toBe(2755000);
    expect(acc1Alloc).toBe(245000);

    const hyb = res.strategies.HYBRID;
    expect(hyb.totalAllocatedPaise + hyb.unallocatedRemainderPaise).toBe(3000000);
  });

  it("never double-pays a card balance when budget exceeds total debt", () => {
    const fixture = getPersonaFixture("NTC_BEGINNER")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    // Card balance is ₹2,800 (280,000 paise), min due ₹500 (50,000 paise) -> post-min-due = ₹2,300 (230,000 paise)
    const res = opt.optimize(
      report,
      {
        availableBudgetPaise: 2000000,
        protectedCashReservePaise: 0,
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: 50,
        minimumDueDataConfirmed: true,
      },
      "2026-12-16"
    );

    expect(res.strategies.WATER_FILLING.totalAllocatedPaise).toBe(230000);
    expect(res.strategies.WATER_FILLING.unallocatedRemainderPaise).toBe(
      res.discretionaryBudgetPaise - 230000
    );
  });

  it("excludes cards with missing APR from avalanche instead of guessing", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    report.accounts[2].aprPercent = null;

    const res = opt.optimize(
      report,
      {
        availableBudgetPaise: 4915000,
        protectedCashReservePaise: 0,
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: 50,
        minimumDueDataConfirmed: true,
      },
      "2026-12-23"
    );

    const av = res.strategies.DEBT_AVALANCHE;
    expect(av.aprDataComplete).toBe(false);
    expect(av.allocations.find((a) => a.accountId === "util_acc_3")!.allocatedPaise).toBe(0);
    expect(av.excludedAccounts.some((e) => e.accountId === "util_acc_3")).toBe(true);
  });
});

describe("RoadmapAndDisputeService", () => {
  const svc = new RoadmapAndDisputeService();

  it("does not start the 30-day timer on draft disputes", () => {
    const timeline = computeDisputeTimeline(null, "DRAFT", "2026-12-27");
    expect(timeline.timerStarted).toBe(false);
    expect(timeline.elapsedCalendarDays).toBeNull();
    expect(timeline.isPotentiallyDelayed).toBe(false);
  });

  it("starts the timer only after submission and flags possible delay past 30 days", () => {
    const onTrack = computeDisputeTimeline("2026-12-10", "SUBMITTED", "2026-12-27");
    expect(onTrack.timerStarted).toBe(true);
    expect(onTrack.elapsedCalendarDays).toBe(17);
    expect(onTrack.daysRemaining).toBe(13);
    expect(onTrack.isPotentiallyDelayed).toBe(false);

    const delayed = computeDisputeTimeline("2026-11-20", "IN_REVIEW", "2026-12-27");
    expect(delayed.elapsedCalendarDays).toBe(37);
    expect(delayed.daysRemaining).toBe(0);
    expect(delayed.isPotentiallyDelayed).toBe(true);
  });

  it("generates editable drafts, allows saving draftText edits, and transitions to submitted", () => {
    const fixture = getPersonaFixture("REPORT_ERROR")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const draft = svc.createDisputeDraft(report, {
      accountId: "err_acc_3",
      issueCategory: "Contradictory Closed/Active Status",
      institutionType: "CI",
      userExplanation: "Personal loan closed in March 2024 with no-dues certificate.",
    });

    expect(draft.status).toBe("DRAFT");
    expect(draft.timeline.timerStarted).toBe(false);
    expect(draft.draftText).toContain("XXXX-7740");

    const edited = svc.updateDisputeStatus(
      draft,
      undefined,
      undefined,
      undefined,
      "Edited draft letter with verified closure certificate details attached."
    );
    expect(edited.status).toBe("DRAFT");
    expect(edited.draftText).toContain("Edited draft letter");

    const submitted = svc.recordSubmission(
      report,
      {
        draftId: edited.id,
        institutionType: "CI",
        submittedAt: "2026-12-15",
        acknowledgementReference: "ACK-DEMO-2026-0091",
      },
      edited
    );

    expect(submitted.status).toBe("SUBMITTED");
    expect(submitted.timeline.timerStarted).toBe(true);
    expect(submitted.statusHistory.length).toBe(3);
  });
});

describe("Analytics privacy sanitizer & 30-day window", () => {
  it("strips prohibited PII and financial fields while keeping allowlisted keys", () => {
    const clean = sanitizeAnalyticsProperties({
      personaId: "UTILIZATION_TRAPPED",
      strategy: "WATER_FILLING",
      pan: "ABCDE1234F",
      aadhaar: "1234-5678-9012",
      email: "user@example.com",
      currentBalancePaise: 8200000,
      rawPayload: { secret: true },
      unknownExtra: "should-drop",
    });

    expect(clean).toEqual({
      personaId: "UTILIZATION_TRAPPED",
      strategy: "WATER_FILLING",
    });
  });

  it("excludes events older than 30 days from meaningfulActionRate30dPct", () => {
    const analytics = new AnalyticsService();
    const oldDate = new Date(Date.now() - 45 * 86400_000).toISOString();
    const summary = analytics.getSummary([
      {
        sessionId: "old_sess",
        eventName: "diagnosis_viewed",
        properties: {},
        createdAt: oldDate,
      },
      {
        sessionId: "recent_sess",
        eventName: "diagnosis_viewed",
        properties: {},
        createdAt: new Date().toISOString(),
      },
      {
        sessionId: "recent_sess",
        eventName: "action_user_reported_completed",
        properties: {},
        createdAt: new Date().toISOString(),
      },
    ]);
    expect(summary.activatedSessions).toBe(1);
    expect(summary.meaningfulActionRate30dPct).toBe(100);
  });
});

describe("AiCoachService (grounded explanations)", () => {
  it("returns deterministic template explanation citing grounded fields and limitations", async () => {
    const coach = new AiCoachService();
    const xray = new CreditXRayService();
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const diag = xray.analyze(report, "2026-12-23");
    const targetFinding = diag.findings[0];

    const explanation = await coach.explainFinding(targetFinding);
    expect(explanation.source).toBe("DETERMINISTIC_TEMPLATE");
    expect(explanation.findingId).toBe(targetFinding.id);
    expect(explanation.groundedFieldsUsed).toContain("ruleCode");
    expect(explanation.limitations.length).toBeGreaterThanOrEqual(2);
  });
});

describe("ThresholdCrossingPlanner (Rules.md §8.6)", () => {
  const planner = new ThresholdCrossingPlanner();

  it("blocks with INSUFFICIENT_BUDGET when budget cannot cover minimum dues", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    const res = planner.plan(
      report,
      {
        availableBudgetPaise: 1000000,
        protectedCashReservePaise: 0,
        targetUtilizationPct: 50,
        planningHorizonDays: 30,
        granularityRupees: 100,
      },
      "2026-12-23"
    );
    expect(res.status).toBe("INSUFFICIENT_BUDGET");
    expect(res.cardsCrossedCount).toBe(0);
    expect(res.shortfallPaise).toBe(915000);
  });

  it("maximizes count of cards crossing below target threshold using post-min-due balances", () => {
    const fixture = getPersonaFixture("UTILIZATION_TRAPPED")!;
    const report = materializeReportRecord("s1", fixture.report, fixture.id);
    // Min dues = ₹19,150. Give ₹40,000 -> ₹20,850 discretionary.
    // Post-min-due balances:
    // - util_acc_2: ₹42,000 - ₹2,100 = ₹39,900 -> needs ₹9,900 (99 units) to reach ₹30,000 (50%)
    // - util_acc_3: ₹29,000 - ₹1,450 = ₹27,550 -> needs ₹2,550 -> ₹2,600 (26 units) to reach <= ₹25,000 (50%)
    // Total = ₹12,500 (1,250,000 paise) for 2 cards crossed!
    const res = planner.plan(
      report,
      {
        availableBudgetPaise: 4000000,
        protectedCashReservePaise: 0,
        targetUtilizationPct: 50,
        planningHorizonDays: 30,
        granularityRupees: 100,
      },
      "2026-12-23"
    );

    expect(res.status).toBe("OK");
    expect(res.cardsCrossedCount).toBe(2);
    expect(res.totalAllocatedPaise).toBe(1250000);
    expect(res.unallocatedRemainderPaise).toBe(835000);
  });
});
