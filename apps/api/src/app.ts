import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import {
  CreateDisputeDraftSchema,
  CreateReminderSchema,
  CreditReportImportSchema,
  DismissFindingSchema,
  PaydownOptimizerRequestSchema,
  PersonaIdSchema,
  RecordDisputeSubmissionSchema,
  SavePaydownPlanSchema,
  SimulationRequestSchema,
  ThresholdCrossingRequestSchema,
  UpdateActionStatusSchema,
  UpdateDisputeSchema,
  type ApiSuccessEnvelope,
  type ReportRefreshComparison,
  type RoadmapActionRecord,
} from "@credup/shared-types";
import { loadConfig } from "./config/env.js";
import { logger } from "./config/logger.js";
import { AiCoachService } from "./modules/ai-coach/aiCoachService.js";
import { AnalyticsService } from "./modules/analytics/analyticsService.js";
import { CreditXRayService } from "./modules/credit-xray/creditXRayService.js";
import { PaydownOptimizerService } from "./modules/optimizer/paydownOptimizerService.js";
import { ThresholdCrossingPlanner } from "./modules/optimizer/thresholdCrossingPlanner.js";
import { getPersonaFixture, listPersonaSummaries } from "./modules/personas/personaLoader.js";
import { RoadmapAndDisputeService } from "./modules/roadmap/roadmapAndDisputeService.js";
import { WhatIfSimulationService } from "./modules/simulation/whatIfSimulationService.js";
import { AppError, notFoundError, validationError } from "./shared/errors.js";
import { formatINRFromPaise } from "./shared/money.js";
import { InMemoryRepository, type CredUpRepository } from "./shared/repository.js";
import { materializeReportRecord } from "./shared/store.js";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      sessionId: string;
    }
  }
}

function sendData<T>(
  res: Response,
  data: T,
  requestId: string,
  statusCode = 200,
  persistenceMode: "prisma" | "memory" = "memory"
): void {
  const body: ApiSuccessEnvelope<T> = {
    data,
    meta: { requestId, persistenceMode },
  };
  res.status(statusCode).json(body);
}

function zodFieldErrors(issues: Array<{ path: Array<string | number>; message: string }>) {
  const map: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    if (!map[key]) map[key] = [];
    map[key].push(issue.message);
  }
  return map;
}

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };

export interface AppDependencies {
  repository?: CredUpRepository;
  xrayService?: CreditXRayService;
  simulationService?: WhatIfSimulationService;
  optimizerService?: PaydownOptimizerService;
  thresholdPlanner?: ThresholdCrossingPlanner;
  roadmapService?: RoadmapAndDisputeService;
  analyticsService?: AnalyticsService;
  aiCoachService?: AiCoachService;
}

export function createApp(deps: AppDependencies = {}) {
  const config = loadConfig();
  const repo: CredUpRepository = deps.repository ?? new InMemoryRepository();
  const xrayService = deps.xrayService ?? new CreditXRayService();
  const simulationService = deps.simulationService ?? new WhatIfSimulationService();
  const optimizerService = deps.optimizerService ?? new PaydownOptimizerService();
  const thresholdPlanner = deps.thresholdPlanner ?? new ThresholdCrossingPlanner();
  const roadmapService = deps.roadmapService ?? new RoadmapAndDisputeService();
  const analyticsService =
    deps.analyticsService ??
    new AnalyticsService({
      posthogApiKey: config.posthogApiKey,
      posthogHost: config.posthogHost,
    });
  const aiCoachService =
    deps.aiCoachService ??
    new AiCoachService({
      llmProvider: config.llmProvider,
      llmApiKey: config.llmApiKey,
    });

  const recordAnalytics = async (
    sessionId: string,
    eventName: Parameters<AnalyticsService["track"]>[1],
    properties: Record<string, unknown> = {}
  ) => {
    const ev = analyticsService.track(sessionId, eventName, properties);
    await repo.saveAnalyticsEvent(ev);
    return ev;
  };

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin === "*" ? true : config.corsOrigin.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "512kb" }));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = (req.headers["x-request-id"] as string) || `req_${randomUUID().slice(0, 10)}`;
    const rawSession = req.headers["x-credup-session"] as string | undefined;
    req.sessionId =
      rawSession && /^[a-zA-Z0-9_-]{4,64}$/.test(rawSession) ? rawSession : "demo-default";
    next();
  });

  if (process.env.NODE_ENV !== "test") {
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/api/v1/health" } }));
  }

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const router = express.Router();

  const ensureCurrentReport = async (sessionId: string) => {
    let state = await repo.getSession(sessionId);
    if (!state.currentReport) {
      const fallback = getPersonaFixture("UTILIZATION_TRAPPED");
      if (fallback) {
        const report = materializeReportRecord(sessionId, fallback.report, fallback.id);
        state = await repo.replaceActiveReport(sessionId, report, fallback.id);
        const diagnosis = xrayService.analyze(report);
        const actions = roadmapService.generateRoadmap(diagnosis, report);
        await repo.saveDiagnosis(sessionId, diagnosis);
        await repo.replaceRoadmapActions(sessionId, actions);
        state.latestDiagnosis = diagnosis;
        state.actions = actions;
      }
    } else if (!state.latestDiagnosis) {
      const diagnosis = xrayService.analyze(state.currentReport);
      await repo.saveDiagnosis(sessionId, diagnosis);
      state.latestDiagnosis = diagnosis;
    }
    return state;
  };

  // Health
  router.get("/health", (req, res) => {
    sendData(
      res,
      {
        status: "ok",
        service: "credup-api",
        version: "1.1.0",
        persistenceMode: repo.mode,
        aiCoachMode: aiCoachService.isLlmEnabled() ? "llm_adapter" : "deterministic_template",
        timestamp: new Date().toISOString(),
      },
      req.requestId,
      200,
      repo.mode
    );
  });

  // Personas
  router.get("/personas", (req, res) => {
    sendData(res, listPersonaSummaries(), req.requestId, 200, repo.mode);
  });

  router.post(
    "/demo/personas/:personaId/load",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsedId = PersonaIdSchema.safeParse(req.params.personaId);
      if (!parsedId.success) {
        throw validationError("Unknown personaId. Use one of the four CredUp synthetic personas.");
      }
      const fixture = getPersonaFixture(parsedId.data);
      if (!fixture) {
        throw notFoundError(`Persona "${parsedId.data}" not found.`);
      }

      const report = materializeReportRecord(req.sessionId, fixture.report, fixture.id);
      const state = await repo.replaceActiveReport(req.sessionId, report, fixture.id);
      const diagnosis = xrayService.analyze(report);
      const actions = roadmapService.generateRoadmap(diagnosis, report);
      await repo.saveDiagnosis(req.sessionId, diagnosis);
      await repo.replaceRoadmapActions(req.sessionId, actions);
      state.latestDiagnosis = diagnosis;
      state.actions = actions;

      await recordAnalytics(req.sessionId, "persona_selected", {
        personaId: fixture.id,
        sourceType: "SYNTHETIC",
        isSynthetic: true,
      });
      await recordAnalytics(req.sessionId, "diagnosis_viewed", {
        personaId: fixture.id,
        isSynthetic: true,
        findingCount: diagnosis.findings.length,
      });

      sendData(
        res,
        {
          persona: {
            id: fixture.id,
            name: fixture.name,
            shortLabel: fixture.shortLabel,
            summary: fixture.summary,
            focusTag: fixture.focusTag,
          },
          report: state.currentReport ?? report,
          diagnosis,
          actions,
        },
        req.requestId,
        200,
        repo.mode
      );
    })
  );

  // Reports
  router.get(
    "/reports/current",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      sendData(
        res,
        state.currentReport
          ? {
              personaId: state.personaId,
              report: state.currentReport,
              diagnosis: state.latestDiagnosis,
            }
          : null,
        req.requestId,
        200,
        repo.mode
      );
    })
  );

  router.post(
    "/reports/import/json",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = CreditReportImportSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "The supplied report JSON failed CredUp schema validation.",
          zodFieldErrors(parsed.error.issues)
        );
      }

      const existingState = await repo.getSession(req.sessionId);
      const isRefresh = existingState.currentReport !== null;
      const previousReport = existingState.currentReport;
      const previousDiagnosis = previousReport
        ? existingState.latestDiagnosis ?? xrayService.analyze(previousReport)
        : null;

      const report = materializeReportRecord(req.sessionId, parsed.data, null);
      const state = await repo.replaceActiveReport(req.sessionId, report, null);
      const diagnosis = xrayService.analyze(report);
      const actions = roadmapService.generateRoadmap(diagnosis, report);
      await repo.saveDiagnosis(req.sessionId, diagnosis);
      await repo.replaceRoadmapActions(req.sessionId, actions);

      const refreshComparison: ReportRefreshComparison | null =
        previousReport && previousDiagnosis
          ? {
              previousReportId: previousReport.id,
              newReportId: report.id,
              previousScore: previousReport.reportedScore,
              newScore: report.reportedScore,
              previousAggregateUtilizationPct:
                previousDiagnosis.metrics.aggregateUtilizationPct,
              newAggregateUtilizationPct: diagnosis.metrics.aggregateUtilizationPct,
              previousRevolvingBalancePaise:
                previousDiagnosis.metrics.totalRevolvingBalancePaise,
              newRevolvingBalancePaise: diagnosis.metrics.totalRevolvingBalancePaise,
              note: "Observable metric comparison between your previous snapshot and newly imported report. CredUp does not attribute score-point changes.",
            }
          : null;

      await recordAnalytics(
        req.sessionId,
        isRefresh ? "refreshed_report_imported" : "report_imported",
        {
          sourceType: parsed.data.sourceType,
          isSynthetic: parsed.data.isSynthetic,
        }
      );
      await recordAnalytics(req.sessionId, "diagnosis_viewed", {
        personaId: null,
        isSynthetic: parsed.data.isSynthetic,
        findingCount: diagnosis.findings.length,
      });

      sendData(
        res,
        {
          report: state.currentReport ?? report,
          diagnosis,
          actions,
          refreshComparison,
        },
        req.requestId,
        201,
        repo.mode
      );
    })
  );

  router.post(
    "/reports/:reportId/analyze",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport || state.currentReport.id !== req.params.reportId) {
        throw notFoundError(`Report "${req.params.reportId}" was not found in the active session.`);
      }
      const diagnosis = xrayService.analyze(state.currentReport);
      await repo.saveDiagnosis(req.sessionId, diagnosis);

      await recordAnalytics(req.sessionId, "diagnosis_viewed", {
        personaId: state.personaId,
        isSynthetic: state.currentReport.isSynthetic,
        findingCount: diagnosis.findings.length,
      });

      sendData(res, diagnosis, req.requestId, 200, repo.mode);
    })
  );

  // Findings & Optional AI Coach explanations
  router.post(
    "/findings/:findingId/opened",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      const finding = state.latestDiagnosis?.findings.find((f) => f.id === req.params.findingId);
      if (finding) {
        await recordAnalytics(req.sessionId, "finding_opened", {
          factor: finding.factor,
          ruleCode: finding.ruleCode,
        });
      }
      sendData(res, { ok: true }, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/findings/:findingId/explain",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      const finding = state.latestDiagnosis?.findings.find((f) => f.id === req.params.findingId);
      if (!finding) {
        throw notFoundError(`Finding "${req.params.findingId}" not found.`);
      }
      const explanation = await aiCoachService.explainFinding(finding);
      sendData(res, explanation, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/coach/explain-summary",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.latestDiagnosis) {
        throw notFoundError("No diagnosis available for summary explanation.");
      }
      const explanation = await aiCoachService.explainDiagnosisSummary(state.latestDiagnosis);
      sendData(res, explanation, req.requestId, 200, repo.mode);
    })
  );

  router.patch(
    "/findings/:findingId/dismiss",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = DismissFindingSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw validationError("Invalid finding dismiss payload.", zodFieldErrors(parsed.error.issues));
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.latestDiagnosis) {
        throw notFoundError("No diagnosis available for current session.");
      }
      const finding = state.latestDiagnosis.findings.find((f) => f.id === req.params.findingId);
      if (!finding) {
        throw notFoundError(`Finding "${req.params.findingId}" not found.`);
      }
      const dismissed = parsed.data.dismissed;
      finding.dismissed = dismissed;
      await repo.updateFindingDismissed(req.sessionId, finding.id, dismissed);
      sendData(res, finding, req.requestId, 200, repo.mode);
    })
  );

  // What-If Simulator
  router.post(
    "/simulations",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = SimulationRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "Invalid simulation request payload.",
          zodFieldErrors(parsed.error.issues)
        );
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport) {
        throw notFoundError("Load a persona or import a report before running a simulation.");
      }
      const result = simulationService.simulate(state.currentReport, parsed.data.actions);
      await repo.saveSimulation(req.sessionId, result);

      await recordAnalytics(req.sessionId, "simulation_run", {
        personaId: state.personaId,
        actionCount: parsed.data.actions.length,
        status: result.directionalLabel,
      });

      sendData(res, result, req.requestId, 200, repo.mode);
    })
  );

  router.get(
    "/simulations",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      sendData(res, state.simulations, req.requestId, 200, repo.mode);
    })
  );

  // Paydown Optimizer & Optional Threshold-Crossing Planner
  router.post(
    "/optimizers/paydown",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = PaydownOptimizerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "Invalid paydown optimizer input.",
          zodFieldErrors(parsed.error.issues)
        );
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport) {
        throw notFoundError("Load a persona or import a report before optimizing repayments.");
      }

      const result = optimizerService.optimize(state.currentReport, parsed.data);
      await repo.savePlan(req.sessionId, result);

      await recordAnalytics(req.sessionId, "optimizer_run", {
        personaId: state.personaId,
        strategy: parsed.data.selectedStrategy ?? "ALL",
        status: result.status,
      });

      sendData(res, result, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/optimizers/threshold-crossing",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = ThresholdCrossingRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "Invalid threshold-crossing planner input.",
          zodFieldErrors(parsed.error.issues)
        );
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport) {
        throw notFoundError("No active report loaded.");
      }
      const result = thresholdPlanner.plan(state.currentReport, parsed.data);
      sendData(res, result, req.requestId, 200, repo.mode);
    })
  );

  router.get(
    "/optimizers/plans",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      sendData(res, state.plans, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/optimizers/plans/save",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = SavePaydownPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "Invalid save plan payload.",
          zodFieldErrors(parsed.error.issues)
        );
      }
      const state = await ensureCurrentReport(req.sessionId);
      const now = new Date().toISOString();
      const targetDate = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);

      const newActions: RoadmapActionRecord[] = parsed.data.allocations.map((alloc) => ({
        id: `act_plan_${randomUUID().slice(0, 8)}`,
        findingId: null,
        title: `Planned paydown: ${alloc.lenderLabel} (${formatINRFromPaise(alloc.allocatedPaise)})`,
        description: `From saved ${parsed.data.strategy.replaceAll("_", " ")} plan (${parsed.data.planId}). Execute manually only after paying contractual minimum dues. CredUp does not initiate payments.`,
        priority: "HIGH",
        window: "DAYS_8_30",
        status: "PLANNED",
        targetDate,
        completedAt: null,
        verifiedAt: null,
        createdAt: now,
      }));

      const merged = [...newActions, ...state.actions];
      await repo.replaceRoadmapActions(req.sessionId, merged);

      await recordAnalytics(req.sessionId, "plan_saved", {
        personaId: state.personaId,
        strategy: parsed.data.strategy,
        actionCount: newActions.length,
      });

      sendData(
        res,
        {
          savedCount: newActions.length,
          addedActions: newActions,
          totalActions: merged.length,
        },
        req.requestId,
        201,
        repo.mode
      );
    })
  );

  // Roadmap & Reminders
  router.get(
    "/roadmaps/current",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      if (state.currentReport && state.actions.length === 0) {
        const diagnosis = state.latestDiagnosis ?? xrayService.analyze(state.currentReport);
        const actions = roadmapService.generateRoadmap(diagnosis, state.currentReport);
        await repo.replaceRoadmapActions(req.sessionId, actions);
        state.actions = actions;
      }
      sendData(
        res,
        { actions: state.actions, reminders: state.reminders },
        req.requestId,
        200,
        repo.mode
      );
    })
  );

  router.patch(
    "/actions/:actionId/status",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = UpdateActionStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError("Invalid action status update.", zodFieldErrors(parsed.error.issues));
      }
      const state = await ensureCurrentReport(req.sessionId);
      const action = state.actions.find((a) => a.id === req.params.actionId);
      if (!action) {
        throw notFoundError(`Action "${req.params.actionId}" not found.`);
      }

      const now = new Date().toISOString();
      action.status = parsed.data.status;
      if (parsed.data.status === "USER_REPORTED_COMPLETED") {
        action.completedAt = action.completedAt ?? now;
        await recordAnalytics(req.sessionId, "action_user_reported_completed", {
          actionWindow: action.window,
          actionPriority: action.priority,
        });
      } else if (parsed.data.status === "VERIFIED_COMPLETED") {
        action.completedAt = action.completedAt ?? now;
        action.verifiedAt = now;
        await recordAnalytics(req.sessionId, "action_verified_completed", {
          actionWindow: action.window,
          actionPriority: action.priority,
        });
      } else if (parsed.data.status === "PLANNED") {
        await recordAnalytics(req.sessionId, "action_planned", {
          actionWindow: action.window,
          actionPriority: action.priority,
        });
      }

      await repo.updateRoadmapAction(req.sessionId, action);
      sendData(res, action, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/reminders",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = CreateReminderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError("Invalid reminder input.", zodFieldErrors(parsed.error.issues));
      }
      await ensureCurrentReport(req.sessionId);
      const reminder = {
        id: `rem_${randomUUID().slice(0, 8)}`,
        label: parsed.data.label,
        reminderDate: parsed.data.reminderDate,
        accountId: parsed.data.accountId ?? null,
        note: parsed.data.note ?? null,
        createdAt: new Date().toISOString(),
      };
      await repo.saveReminder(req.sessionId, reminder);
      sendData(res, reminder, req.requestId, 201, repo.mode);
    })
  );

  // Disputes
  router.get(
    "/disputes",
    asyncHandler(async (req, res) => {
      const state = await ensureCurrentReport(req.sessionId);
      sendData(res, state.disputes, req.requestId, 200, repo.mode);
    })
  );

  router.post(
    "/disputes/drafts",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = CreateDisputeDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError("Invalid dispute draft request.", zodFieldErrors(parsed.error.issues));
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport) {
        throw notFoundError("No active report found.");
      }
      const draft = roadmapService.createDisputeDraft(state.currentReport, parsed.data);
      await repo.saveDispute(req.sessionId, draft);

      await recordAnalytics(req.sessionId, "dispute_draft_generated", {
        institutionType: draft.institutionType,
        status: draft.status,
      });

      sendData(res, draft, req.requestId, 201, repo.mode);
    })
  );

  router.post(
    "/disputes",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = RecordDisputeSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError(
          "Actual submission date and acknowledgement reference are required to start tracking.",
          zodFieldErrors(parsed.error.issues)
        );
      }
      const state = await ensureCurrentReport(req.sessionId);
      if (!state.currentReport) {
        throw notFoundError("No active report found.");
      }

      const existingDraft = parsed.data.draftId
        ? state.disputes.find((d) => d.id === parsed.data.draftId)
        : undefined;

      const recorded = roadmapService.recordSubmission(
        state.currentReport,
        parsed.data,
        existingDraft
      );
      await repo.saveDispute(req.sessionId, recorded);

      await recordAnalytics(req.sessionId, "dispute_submission_recorded", {
        institutionType: recorded.institutionType,
        status: recorded.status,
      });

      sendData(res, recorded, req.requestId, existingDraft ? 200 : 201, repo.mode);
    })
  );

  router.patch(
    "/disputes/:disputeId",
    writeLimiter,
    asyncHandler(async (req, res) => {
      const parsed = UpdateDisputeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError("Invalid dispute update.", zodFieldErrors(parsed.error.issues));
      }
      const state = await ensureCurrentReport(req.sessionId);
      const existing = state.disputes.find((d) => d.id === req.params.disputeId);
      if (!existing) {
        throw notFoundError(`Dispute "${req.params.disputeId}" not found.`);
      }
      const updated = roadmapService.updateDisputeStatus(
        existing,
        parsed.data.status,
        parsed.data.note,
        parsed.data.acknowledgementReference,
        parsed.data.draftText
      );
      await repo.saveDispute(req.sessionId, updated);
      sendData(res, updated, req.requestId, 200, repo.mode);
    })
  );

  // Analytics summary
  router.get(
    "/analytics/summary",
    asyncHandler(async (req, res) => {
      const events = await repo.listAnalyticsEvents(500, req.sessionId);
      sendData(res, analyticsService.getSummary(events), req.requestId, 200, repo.mode);
    })
  );

  // Reset demo session
  router.post(
    "/demo/reset",
    writeLimiter,
    asyncHandler(async (req, res) => {
      await repo.resetSession(req.sessionId);
      const state = await ensureCurrentReport(req.sessionId);
      sendData(
        res,
        {
          reset: true,
          personaId: state.personaId,
          reportId: state.currentReport?.id ?? null,
        },
        req.requestId,
        200,
        repo.mode
      );
    })
  );

  app.use("/api/v1", router);

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: `Endpoint ${req.method} ${req.path} does not exist.`,
      },
      meta: { requestId: req.requestId },
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
        },
        meta: { requestId: req.requestId },
      });
      return;
    }

    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Request body contains malformed JSON.",
        },
        meta: { requestId: req.requestId },
      });
      return;
    }

    logger.error({ err, requestId: req.requestId }, "Unhandled server error");
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
      meta: { requestId: req.requestId },
    });
  });

  return app;
}
