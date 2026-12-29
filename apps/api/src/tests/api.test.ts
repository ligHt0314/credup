import request from "supertest";
import { createApp } from "../app.js";

describe("CredUp API integration", () => {
  const app = createApp();
  const sessionHeader = { "x-credup-session": "test-session-01" };

  it("returns health metadata", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.data.service).toBe("credup-api");
    expect(res.body.meta.requestId).toBeDefined();
  });

  it("lists all four synthetic personas and loads one cleanly", async () => {
    const listRes = await request(app).get("/api/v1/personas");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(4);

    const loadRes = await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);
    expect(loadRes.status).toBe(200);
    expect(loadRes.body.data.report.isSynthetic).toBe(true);
    expect(loadRes.body.data.diagnosis.reportedScore).toBe(692);
    expect(loadRes.body.data.actions.length).toBeGreaterThan(0);
  });

  it("runs simulation and paydown optimizer via API", async () => {
    await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);

    const simRes = await request(app)
      .post("/api/v1/simulations")
      .set(sessionHeader)
      .send({
        actions: [{ type: "PAYDOWN_CARD", accountId: "util_acc_1", amountPaise: 2000000 }],
      });
    expect(simRes.status).toBe(200);
    expect(simRes.body.data.directionalLabel).toBe("OBSERVABLE_METRIC_IMPROVES");

    const optRes = await request(app)
      .post("/api/v1/optimizers/paydown")
      .set(sessionHeader)
      .send({
        availableBudgetPaise: 4500000,
        protectedCashReservePaise: 500000,
        planningHorizonDays: 30,
        minimumDueDataConfirmed: true,
      });
    expect(optRes.status).toBe(200);
    expect(optRes.body.data.status).toBe("OK");
    expect(optRes.body.data.discretionaryBudgetPaise).toBe(2085000);
  });

  it("rejects prohibited sensitive fields in JSON import", async () => {
    const res = await request(app)
      .post("/api/v1/reports/import/json")
      .set(sessionHeader)
      .send({
        schemaVersion: "1.0",
        sourceType: "SYNTHETIC",
        isSynthetic: true,
        pan: "ABCDE1234F",
        accounts: [],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("prevents data leakage when switching persona", async () => {
    await request(app)
      .post("/api/v1/demo/personas/REPORT_ERROR/load")
      .set(sessionHeader);
    await request(app)
      .post("/api/v1/disputes/drafts")
      .set(sessionHeader)
      .send({
        issueCategory: "Duplicate Tradeline",
        institutionType: "CIC",
        userExplanation: "Same masked reference appears twice in synthetic demo report.",
      });

    const beforeSwitch = await request(app).get("/api/v1/disputes").set(sessionHeader);
    expect(beforeSwitch.body.data.length).toBe(1);

    await request(app)
      .post("/api/v1/demo/personas/NTC_BEGINNER/load")
      .set(sessionHeader);

    const afterSwitch = await request(app).get("/api/v1/disputes").set(sessionHeader);
    expect(afterSwitch.body.data.length).toBe(0);
  });
});

describe("Phase 6 endpoints (AI Coach & Threshold-Crossing Planner)", () => {
  const app = createApp();
  const sessionHeader = { "x-credup-session": "phase6-session-01" };

  it("returns grounded plain-language explanation for a finding", async () => {
    const loadRes = await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);
    const findingId = loadRes.body.data.diagnosis.findings[0].id;

    const expRes = await request(app)
      .post(`/api/v1/findings/${findingId}/explain`)
      .set(sessionHeader);
    expect(expRes.status).toBe(200);
    expect(expRes.body.data.findingId).toBe(findingId);
    expect(expRes.body.data.source).toBe("DETERMINISTIC_TEMPLATE");
  });

  it("computes threshold-crossing DP plan via API", async () => {
    await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);

    const res = await request(app)
      .post("/api/v1/optimizers/threshold-crossing")
      .set(sessionHeader)
      .send({
        availableBudgetPaise: 4000000,
        protectedCashReservePaise: 0,
        targetUtilizationPct: 50,
        granularityRupees: 100,
      });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("OK");
    expect(res.body.data.cardsCrossedCount).toBe(2);
  });
});

describe("End-to-end plan saving, refresh diff, and AI summary", () => {
  const app = createApp();
  const sessionHeader = { "x-credup-session": "e2e-flow-session-01" };

  it("saves chosen optimizer allocations to the roadmap and tracks plan_saved", async () => {
    await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);

    const optRes = await request(app)
      .post("/api/v1/optimizers/paydown")
      .set(sessionHeader)
      .send({
        availableBudgetPaise: 4500000,
        protectedCashReservePaise: 500000,
        planningHorizonDays: 30,
        minimumDueDataConfirmed: true,
      });
    const wf = optRes.body.data.strategies.WATER_FILLING;
    const positive = wf.allocations
      .filter((a: { allocatedPaise: number }) => a.allocatedPaise > 0)
      .map((a: { accountId: string; lenderLabel: string; allocatedPaise: number }) => ({
        accountId: a.accountId,
        lenderLabel: a.lenderLabel,
        allocatedPaise: a.allocatedPaise,
      }));

    const saveRes = await request(app)
      .post("/api/v1/optimizers/plans/save")
      .set(sessionHeader)
      .send({
        planId: optRes.body.data.id,
        strategy: "WATER_FILLING",
        allocations: positive,
      });

    expect(saveRes.status).toBe(201);
    expect(saveRes.body.data.savedCount).toBe(positive.length);
    expect(saveRes.body.data.addedActions[0].status).toBe("PLANNED");

    const analyticsRes = await request(app).get("/api/v1/analytics/summary").set(sessionHeader);
    expect(analyticsRes.body.data.eventCounts.plan_saved).toBe(1);
  });

  it("returns observable refreshComparison diff when importing a refreshed report", async () => {
    await request(app)
      .post("/api/v1/demo/personas/UTILIZATION_TRAPPED/load")
      .set(sessionHeader);

    const refreshRes = await request(app)
      .post("/api/v1/reports/import/json")
      .set(sessionHeader)
      .send({
        schemaVersion: "1.0",
        sourceType: "MANUAL",
        isSynthetic: true,
        reportedScore: 715,
        reportDate: "2027-01-16",
        accounts: [
          {
            accountType: "CREDIT_CARD",
            lenderLabel: "Card A",
            maskedAccountReference: "XXXX-1001",
            accountStatus: "ACTIVE",
            creditLimitPaise: 10000000,
            currentBalancePaise: 2500000,
            paymentStatus: "ON_TIME",
          },
          {
            accountType: "CREDIT_CARD",
            lenderLabel: "Card B",
            maskedAccountReference: "XXXX-1002",
            accountStatus: "ACTIVE",
            creditLimitPaise: 5000000,
            currentBalancePaise: 1000000,
            paymentStatus: "ON_TIME",
          },
        ],
      });

    expect(refreshRes.status).toBe(201);
    expect(refreshRes.body.data.refreshComparison).not.toBeNull();
    expect(refreshRes.body.data.refreshComparison.previousScore).toBe(692);
    expect(refreshRes.body.data.refreshComparison.newScore).toBe(715);
    expect(refreshRes.body.data.refreshComparison.newAggregateUtilizationPct).toBeCloseTo(23.3, 1);
  });

  it("returns grounded AI summary explanation", async () => {
    await request(app)
      .post("/api/v1/demo/personas/NTC_BEGINNER/load")
      .set(sessionHeader);

    const res = await request(app)
      .post("/api/v1/coach/explain-summary")
      .set(sessionHeader);
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("DETERMINISTIC_TEMPLATE");
    expect(res.body.data.limitations.length).toBeGreaterThanOrEqual(2);
  });
});
