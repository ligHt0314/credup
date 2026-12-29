import { Prisma, PrismaClient } from "@prisma/client";
import type {
  AnalyticsEventName,
  CreditDiagnosis,
  CreditReportRecord,
  DirectionalLabel,
  DisputeRecord,
  DpdEntry,
  PaydownOptimizerResponse,
  PersonaId,
  ReminderRecord,
  RoadmapActionRecord,
  SimulationResult,
} from "@credup/shared-types";
import type { StoredAnalyticsEvent } from "../modules/analytics/analyticsService.js";
import { CreditXRayService } from "../modules/credit-xray/creditXRayService.js";
import { computeDisputeTimeline } from "../modules/roadmap/roadmapAndDisputeService.js";
import type { CredUpRepository } from "./repository.js";
import type { SessionState } from "./store.js";

function toBigIntOrNull(val: number | null | undefined): bigint | null {
  if (val === null || val === undefined) return null;
  return BigInt(Math.round(val));
}

function toDateOrNull(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateOnly(d: Date | null): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Scope account/enquiry IDs by reportId in PostgreSQL so multiple sessions
 * loading the same synthetic persona fixture never collide on primary keys.
 */
function scopeChildId(reportId: string, clientId: string): string {
  const prefix = `${reportId}::`;
  return clientId.startsWith(prefix) ? clientId : `${prefix}${clientId}`;
}

function unscopeChildId(reportId: string, dbId: string): string {
  const prefix = `${reportId}::`;
  return dbId.startsWith(prefix) ? dbId.slice(prefix.length) : dbId;
}

/**
 * PostgreSQL / Prisma repository implementation matching prisma/schema.prisma.
 * Persists demo sessions, normalized reports, accounts, enquiries, findings,
 * simulations, paydown plans, roadmap actions, reminders, disputes, and
 * allowlisted analytics events.
 */
export class PrismaRepository implements CredUpRepository {
  public readonly mode = "prisma" as const;
  private readonly prisma: PrismaClient;
  private readonly xrayService = new CreditXRayService();

  constructor(prisma = new PrismaClient()) {
    this.prisma = prisma;
  }

  public async ping(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }

  private async ensureSessionRow(sessionId: string) {
    await this.prisma.demoSession.upsert({
      where: { id: sessionId },
      create: {
        id: sessionId,
        displayName: `Demo Session (${sessionId.slice(0, 8)})`,
        mode: "DEMO",
      },
      update: {},
    });
  }

  public async getSession(sessionId: string): Promise<SessionState> {
    await this.ensureSessionRow(sessionId);

    const session = await this.prisma.demoSession.findUnique({
      where: { id: sessionId },
      include: {
        reports: {
          orderBy: { importedAt: "desc" },
          take: 1,
          include: {
            accounts: true,
            enquiries: true,
            findings: true,
          },
        },
        simulations: { orderBy: { createdAt: "desc" }, take: 20 },
        plans: { orderBy: { createdAt: "desc" }, take: 10 },
        actions: { orderBy: { createdAt: "asc" } },
        reminders: { orderBy: { createdAt: "desc" } },
        disputes: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!session) {
      return {
        sessionId,
        personaId: null,
        currentReport: null,
        latestDiagnosis: null,
        simulations: [],
        plans: [],
        actions: [],
        reminders: [],
        disputes: [],
      };
    }

    const latestReportRow = session.reports[0];
    const currentReport: CreditReportRecord | null = latestReportRow
      ? {
          id: latestReportRow.id,
          sessionId: latestReportRow.sessionId,
          sourceType: latestReportRow.sourceType,
          personaId: (latestReportRow.personaId as PersonaId | null) ?? null,
          isSynthetic: latestReportRow.isSynthetic,
          reportedScore: latestReportRow.reportedScore,
          scoreProvider: latestReportRow.scoreProvider,
          reportDate: formatDateOnly(latestReportRow.reportDate),
          importedAt: latestReportRow.importedAt.toISOString(),
          schemaVersion: latestReportRow.schemaVersion,
          notes: latestReportRow.notes,
          accounts: latestReportRow.accounts.map((a) => ({
            id: unscopeChildId(latestReportRow.id, a.id),
            accountType: a.accountType,
            lenderLabel: a.lenderLabel,
            maskedAccountReference: a.maskedAccountReference,
            accountStatus: a.accountStatus,
            contradictoryStatus: a.contradictoryStatus,
            openedAt: formatDateOnly(a.openedAt),
            closedAt: formatDateOnly(a.closedAt),
            creditLimitPaise: a.creditLimitPaise !== null ? Number(a.creditLimitPaise) : null,
            currentBalancePaise: Number(a.currentBalancePaise),
            overdueAmountPaise: a.overdueAmountPaise !== null ? Number(a.overdueAmountPaise) : null,
            minimumDuePaise: a.minimumDuePaise !== null ? Number(a.minimumDuePaise) : null,
            dueDate: formatDateOnly(a.dueDate),
            aprPercent: a.aprPercent !== null ? Number(a.aprPercent) : null,
            paymentStatus: a.paymentStatus,
            dpdHistory: Array.isArray(a.dpdHistoryJson)
              ? (a.dpdHistoryJson as unknown as DpdEntry[])
              : [],
          })),
          enquiries: latestReportRow.enquiries.map((e) => ({
            id: unscopeChildId(latestReportRow.id, e.id),
            enquiryDate: formatDateOnly(e.enquiryDate) ?? "",
            enquiryType: e.enquiryType,
            lenderLabel: e.lenderLabel,
          })),
        }
      : null;

    // Reconstruct latestDiagnosis when findings exist in Postgres, preserving persisted dismissed flags
    let latestDiagnosis: CreditDiagnosis | null = null;
    if (currentReport && latestReportRow && latestReportRow.findings.length > 0) {
      const computed = this.xrayService.analyze(currentReport);
      const dismissedById = new Map(
        latestReportRow.findings.map((f) => [f.id, f.dismissed])
      );
      for (const f of computed.findings) {
        if (dismissedById.has(f.id)) {
          f.dismissed = dismissedById.get(f.id)!;
        }
      }
      for (const a of computed.anomalies) {
        if (dismissedById.has(a.id)) {
          a.dismissed = dismissedById.get(a.id)!;
        }
      }
      latestDiagnosis = computed;
    }

    const simulations: SimulationResult[] = session.simulations.map((s) => ({
      id: s.id,
      reportId: s.reportId,
      actions: s.actionPayload as unknown as SimulationResult["actions"],
      beforeMetrics: s.beforeMetrics as unknown as SimulationResult["beforeMetrics"],
      afterMetrics: s.afterMetrics as unknown as SimulationResult["afterMetrics"],
      directionalLabel: (s.directionalLabel as DirectionalLabel) || "NO_MATERIAL_OBSERVABLE_CHANGE",
      summaryExplanation:
        s.summaryExplanation || "Loaded from PostgreSQL simulation history.",
      warnings: Array.isArray(s.warnings) ? (s.warnings as string[]) : [],
      disclaimer:
        "This simulation calculates changes to the information you entered. It does not predict an official credit score or guarantee how a credit bureau or lender will respond.",
      createdAt: s.createdAt.toISOString(),
    }));

    const plans: PaydownOptimizerResponse[] = session.plans.map((p) => {
      const meta = (p.assumptionsJson ?? {}) as Partial<{
        hybridThresholdPct: number;
        minimumDueDataComplete: boolean;
        shortfallPaise: number;
        missingMinimumDueAccounts: string[];
        minimumDueBreakdown: PaydownOptimizerResponse["minimumDueBreakdown"];
        disclaimer: string;
      }>;
      return {
        id: p.id,
        reportId: p.reportId,
        selectedStrategy: p.strategy,
        status: p.status as PaydownOptimizerResponse["status"],
        availableBudgetPaise: Number(p.availableBudgetPaise),
        protectedCashReservePaise: Number(p.protectedReservePaise),
        minimumDueReservePaise: Number(p.minimumDueReservePaise),
        discretionaryBudgetPaise: Number(p.discretionaryBudgetPaise),
        shortfallPaise: meta.shortfallPaise ?? 0,
        minimumDueDataComplete: meta.minimumDueDataComplete ?? true,
        missingMinimumDueAccounts: meta.missingMinimumDueAccounts ?? [],
        minimumDueBreakdown: meta.minimumDueBreakdown ?? [],
        hybridThresholdPct: meta.hybridThresholdPct ?? 50,
        strategies: p.allocationsJson as unknown as PaydownOptimizerResponse["strategies"],
        disclaimer:
          meta.disclaimer ??
          "Pay all required minimum dues by their contractual due dates. Strategy comparisons are deterministic estimates based on entered data and do not execute payments or predict official bureau score points.",
        createdAt: p.createdAt.toISOString(),
      };
    });

    const actions: RoadmapActionRecord[] = session.actions.map((a) => ({
      id: a.id,
      findingId: a.findingId,
      title: a.title,
      description: a.description,
      priority: a.priority,
      window: a.window,
      status: a.status,
      targetDate: formatDateOnly(a.targetDate),
      completedAt: a.completedAt ? a.completedAt.toISOString() : null,
      verifiedAt: a.verifiedAt ? a.verifiedAt.toISOString() : null,
      createdAt: a.createdAt.toISOString(),
    }));

    const reminders: ReminderRecord[] = session.reminders.map((r) => ({
      id: r.id,
      label: r.label,
      reminderDate: formatDateOnly(r.reminderDate) ?? "",
      accountId: r.accountId,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    }));

    const disputes: DisputeRecord[] = session.disputes.map((d) => {
      const submittedAt = formatDateOnly(d.submittedAt);
      return {
        id: d.id,
        reportId: d.reportId,
        findingId: d.findingId,
        issueCategory: d.issueCategory,
        institutionType: d.institutionType,
        userExplanation: d.userExplanation,
        draftText: d.draftText,
        evidenceChecklist: Array.isArray(d.evidenceChecklistJson)
          ? (d.evidenceChecklistJson as string[])
          : [],
        submittedAt,
        acknowledgementReference: d.acknowledgementReference,
        status: d.status,
        statusHistory: Array.isArray(d.statusHistoryJson)
          ? (d.statusHistoryJson as unknown as DisputeRecord["statusHistory"])
          : [],
        timeline: computeDisputeTimeline(submittedAt, d.status),
        notes: d.notes,
        createdAt: d.createdAt.toISOString(),
        lastUpdatedAt: d.lastUpdatedAt.toISOString(),
      };
    });

    return {
      sessionId,
      personaId: (session.personaId as PersonaId | null) ?? null,
      currentReport,
      latestDiagnosis,
      simulations,
      plans,
      actions,
      reminders,
      disputes,
    };
  }

  public async replaceActiveReport(
    sessionId: string,
    report: CreditReportRecord,
    personaId: PersonaId | null
  ): Promise<SessionState> {
    await this.ensureSessionRow(sessionId);

    await this.prisma.$transaction(async (tx) => {
      // Clear prior persona's records so data never leaks across switches
      await tx.dispute.deleteMany({ where: { sessionId } });
      await tx.reminder.deleteMany({ where: { sessionId } });
      await tx.roadmapAction.deleteMany({ where: { sessionId } });
      await tx.paydownPlan.deleteMany({ where: { sessionId } });
      await tx.simulation.deleteMany({ where: { sessionId } });
      await tx.creditReport.deleteMany({ where: { sessionId } });

      await tx.demoSession.update({
        where: { id: sessionId },
        data: { personaId },
      });

      await tx.creditReport.create({
        data: {
          id: report.id,
          sessionId,
          sourceType: report.sourceType,
          personaId,
          isSynthetic: report.isSynthetic,
          reportedScore: report.reportedScore,
          scoreProvider: report.scoreProvider,
          reportDate: toDateOrNull(report.reportDate),
          schemaVersion: report.schemaVersion,
          notes: report.notes,
          accounts: {
            create: report.accounts.map((a) => ({
              id: scopeChildId(report.id, a.id),
              accountType: a.accountType,
              lenderLabel: a.lenderLabel,
              maskedAccountReference: a.maskedAccountReference,
              accountStatus: a.accountStatus,
              contradictoryStatus: a.contradictoryStatus,
              openedAt: toDateOrNull(a.openedAt),
              closedAt: toDateOrNull(a.closedAt),
              creditLimitPaise: toBigIntOrNull(a.creditLimitPaise),
              currentBalancePaise: BigInt(a.currentBalancePaise),
              overdueAmountPaise: toBigIntOrNull(a.overdueAmountPaise),
              minimumDuePaise: toBigIntOrNull(a.minimumDuePaise),
              dueDate: toDateOrNull(a.dueDate),
              aprPercent: a.aprPercent !== null ? new Prisma.Decimal(a.aprPercent) : null,
              paymentStatus: a.paymentStatus,
              dpdHistoryJson: a.dpdHistory as unknown as Prisma.InputJsonValue,
            })),
          },
          enquiries: {
            create: report.enquiries.map((e) => ({
              id: scopeChildId(report.id, e.id),
              enquiryDate: toDateOrNull(e.enquiryDate) ?? new Date(),
              enquiryType: e.enquiryType,
              lenderLabel: e.lenderLabel,
            })),
          },
        },
      });
    });

    return this.getSession(sessionId);
  }

  public async saveDiagnosis(_sessionId: string, diagnosis: CreditDiagnosis): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditFinding.findMany({
        where: { reportId: diagnosis.reportId },
        select: { id: true, dismissed: true },
      });
      const existingDismissed = new Map(existing.map((e) => [e.id, e.dismissed]));
      const nextIds = new Set(diagnosis.findings.map((f) => f.id));

      // Only delete findings that are no longer present (preserves FKs on actions/disputes)
      const staleIds = existing.filter((e) => !nextIds.has(e.id)).map((e) => e.id);
      if (staleIds.length > 0) {
        await tx.creditFinding.deleteMany({ where: { id: { in: staleIds } } });
      }

      for (const f of diagnosis.findings) {
        const dismissed = existingDismissed.has(f.id)
          ? existingDismissed.get(f.id)!
          : f.dismissed;
        await tx.creditFinding.upsert({
          where: { id: f.id },
          create: {
            id: f.id,
            reportId: diagnosis.reportId,
            factor: f.factor,
            severity: f.severity,
            ruleCode: f.ruleCode,
            title: f.title,
            evidenceReference: f.evidenceReference,
            explanation: f.explanation,
            recommendedAction: f.recommendedAction,
            horizon: f.horizon,
            accountId: f.accountId,
            dismissed,
          },
          update: {
            severity: f.severity,
            title: f.title,
            evidenceReference: f.evidenceReference,
            explanation: f.explanation,
            recommendedAction: f.recommendedAction,
            horizon: f.horizon,
          },
        });
      }
    });
  }

  public async updateFindingDismissed(
    sessionId: string,
    findingId: string,
    dismissed: boolean
  ): Promise<void> {
    await this.prisma.creditFinding.updateMany({
      where: {
        id: findingId,
        report: { sessionId },
      },
      data: { dismissed },
    });
  }

  public async saveSimulation(
    sessionId: string,
    simulation: SimulationResult
  ): Promise<void> {
    await this.prisma.simulation.create({
      data: {
        id: simulation.id,
        sessionId,
        reportId: simulation.reportId,
        actionPayload: simulation.actions as unknown as Prisma.InputJsonValue,
        beforeMetrics: simulation.beforeMetrics as unknown as Prisma.InputJsonValue,
        afterMetrics: simulation.afterMetrics as unknown as Prisma.InputJsonValue,
        directionalLabel: simulation.directionalLabel,
        summaryExplanation: simulation.summaryExplanation,
        warnings: simulation.warnings as unknown as Prisma.InputJsonValue,
      },
    });
  }

  public async savePlan(
    sessionId: string,
    plan: PaydownOptimizerResponse
  ): Promise<void> {
    await this.prisma.paydownPlan.create({
      data: {
        id: plan.id,
        sessionId,
        reportId: plan.reportId,
        availableBudgetPaise: BigInt(plan.availableBudgetPaise),
        protectedReservePaise: BigInt(plan.protectedCashReservePaise),
        minimumDueReservePaise: BigInt(plan.minimumDueReservePaise),
        discretionaryBudgetPaise: BigInt(plan.discretionaryBudgetPaise),
        strategy: plan.selectedStrategy ?? "HYBRID",
        status: plan.status,
        allocationsJson: plan.strategies as unknown as Prisma.InputJsonValue,
        assumptionsJson: {
          hybridThresholdPct: plan.hybridThresholdPct,
          minimumDueDataComplete: plan.minimumDueDataComplete,
          shortfallPaise: plan.shortfallPaise,
          missingMinimumDueAccounts: plan.missingMinimumDueAccounts,
          minimumDueBreakdown: plan.minimumDueBreakdown,
          disclaimer: plan.disclaimer,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  public async replaceRoadmapActions(
    sessionId: string,
    actions: RoadmapActionRecord[]
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.roadmapAction.deleteMany({ where: { sessionId } });
      if (actions.length > 0) {
        await tx.roadmapAction.createMany({
          data: actions.map((a) => ({
            id: a.id,
            sessionId,
            findingId: a.findingId,
            title: a.title,
            description: a.description,
            priority: a.priority,
            window: a.window,
            status: a.status,
            targetDate: toDateOrNull(a.targetDate),
            completedAt: toDateOrNull(a.completedAt),
            verifiedAt: toDateOrNull(a.verifiedAt),
          })),
        });
      }
    });
  }

  public async updateRoadmapAction(
    sessionId: string,
    action: RoadmapActionRecord
  ): Promise<void> {
    await this.prisma.roadmapAction.updateMany({
      where: { id: action.id, sessionId },
      data: {
        status: action.status,
        completedAt: toDateOrNull(action.completedAt),
        verifiedAt: toDateOrNull(action.verifiedAt),
      },
    });
  }

  public async saveReminder(
    sessionId: string,
    reminder: ReminderRecord
  ): Promise<void> {
    await this.prisma.reminder.create({
      data: {
        id: reminder.id,
        sessionId,
        label: reminder.label,
        reminderDate: toDateOrNull(reminder.reminderDate) ?? new Date(),
        accountId: reminder.accountId,
        note: reminder.note,
      },
    });
  }

  public async saveDispute(
    sessionId: string,
    dispute: DisputeRecord
  ): Promise<void> {
    await this.prisma.dispute.upsert({
      where: { id: dispute.id },
      create: {
        id: dispute.id,
        sessionId,
        reportId: dispute.reportId,
        findingId: dispute.findingId,
        issueCategory: dispute.issueCategory,
        institutionType: dispute.institutionType,
        userExplanation: dispute.userExplanation,
        draftText: dispute.draftText,
        evidenceChecklistJson: dispute.evidenceChecklist as unknown as Prisma.InputJsonValue,
        submittedAt: toDateOrNull(dispute.submittedAt),
        acknowledgementReference: dispute.acknowledgementReference,
        status: dispute.status,
        statusHistoryJson: dispute.statusHistory as unknown as Prisma.InputJsonValue,
        notes: dispute.notes,
      },
      update: {
        draftText: dispute.draftText,
        institutionType: dispute.institutionType,
        submittedAt: toDateOrNull(dispute.submittedAt),
        acknowledgementReference: dispute.acknowledgementReference,
        status: dispute.status,
        statusHistoryJson: dispute.statusHistory as unknown as Prisma.InputJsonValue,
        notes: dispute.notes,
      },
    });
  }

  public async saveAnalyticsEvent(event: StoredAnalyticsEvent): Promise<void> {
    await this.prisma.analyticsEvent.create({
      data: {
        sessionId: event.sessionId,
        eventName: event.eventName,
        properties: event.properties as unknown as Prisma.InputJsonValue,
      },
    });
  }

  public async listAnalyticsEvents(
    limit = 500,
    sessionId?: string
  ): Promise<StoredAnalyticsEvent[]> {
    const rows = await this.prisma.analyticsEvent.findMany({
      where: sessionId ? { sessionId } : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.reverse().map((r) => ({
      sessionId: r.sessionId,
      eventName: r.eventName as AnalyticsEventName,
      properties: r.properties as Record<string, string | number | boolean | null>,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  public async resetSession(sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.analyticsEvent.deleteMany({ where: { sessionId } });
      await tx.demoSession.deleteMany({ where: { id: sessionId } });
    });
  }

  public async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
