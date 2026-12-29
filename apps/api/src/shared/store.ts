import { randomUUID } from "node:crypto";
import type {
  CreditDiagnosis,
  CreditReportImport,
  CreditReportRecord,
  DisputeRecord,
  PersonaId,
  PaydownOptimizerResponse,
  ReminderRecord,
  RoadmapActionRecord,
  SimulationResult,
} from "@credup/shared-types";

export interface SessionState {
  sessionId: string;
  personaId: PersonaId | null;
  currentReport: CreditReportRecord | null;
  latestDiagnosis: CreditDiagnosis | null;
  simulations: SimulationResult[];
  plans: PaydownOptimizerResponse[];
  actions: RoadmapActionRecord[];
  reminders: ReminderRecord[];
  disputes: DisputeRecord[];
}

export function materializeReportRecord(
  sessionId: string,
  input: CreditReportImport,
  personaId: PersonaId | null = null
): CreditReportRecord {
  const reportId = `rpt_${randomUUID().slice(0, 10)}`;
  return {
    id: reportId,
    sessionId,
    sourceType: input.sourceType,
    personaId,
    isSynthetic: input.isSynthetic,
    reportedScore: input.reportedScore ?? null,
    scoreProvider: input.scoreProvider ?? null,
    reportDate: input.reportDate ?? null,
    importedAt: new Date().toISOString(),
    schemaVersion: input.schemaVersion,
    notes: input.notes ?? null,
    accounts: input.accounts.map((a, idx) => ({
      id: a.id ?? `acc_${idx + 1}_${randomUUID().slice(0, 6)}`,
      accountType: a.accountType,
      lenderLabel: a.lenderLabel,
      maskedAccountReference: a.maskedAccountReference,
      accountStatus: a.accountStatus,
      contradictoryStatus: a.contradictoryStatus ?? null,
      openedAt: a.openedAt ?? null,
      closedAt: a.closedAt ?? null,
      creditLimitPaise: a.creditLimitPaise ?? null,
      currentBalancePaise: a.currentBalancePaise,
      overdueAmountPaise: a.overdueAmountPaise ?? null,
      minimumDuePaise: a.minimumDuePaise ?? null,
      dueDate: a.dueDate ?? null,
      aprPercent: a.aprPercent ?? null,
      paymentStatus: a.paymentStatus ?? "UNKNOWN",
      dpdHistory: a.dpdHistory ?? [],
    })),
    enquiries: input.enquiries.map((e, idx) => ({
      id: e.id ?? `enq_${idx + 1}_${randomUUID().slice(0, 6)}`,
      enquiryDate: e.enquiryDate,
      enquiryType: e.enquiryType ?? null,
      lenderLabel: e.lenderLabel ?? null,
    })),
  };
}

/**
 * In-memory session store implementing clean isolation between demo sessions
 * and persona switches, with bounded LRU-style eviction to prevent unbounded
 * memory growth in long-running local servers.
 */
export class InMemorySessionStore {
  public readonly mode: "memory" = "memory";
  private readonly maxSessions: number;
  private readonly sessions = new Map<string, SessionState>();

  constructor(maxSessions = 500) {
    this.maxSessions = maxSessions;
  }

  private evictIfNeeded(): void {
    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }
  }

  public getOrCreateSession(sessionId: string): SessionState {
    const existing = this.sessions.get(sessionId);
    if (existing) {
      // Refresh recency order
      this.sessions.delete(sessionId);
      this.sessions.set(sessionId, existing);
      return existing;
    }

    this.evictIfNeeded();
    const state: SessionState = {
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
    this.sessions.set(sessionId, state);
    return state;
  }

  /**
   * Switching persona or importing a replacement report clears prior persona's
   * roadmap/simulations/disputes so records never leak across profiles.
   */
  public replaceActiveReport(
    sessionId: string,
    report: CreditReportRecord,
    personaId: PersonaId | null
  ): SessionState {
    if (!this.sessions.has(sessionId)) {
      this.evictIfNeeded();
    } else {
      this.sessions.delete(sessionId);
    }
    const fresh: SessionState = {
      sessionId,
      personaId,
      currentReport: report,
      latestDiagnosis: null,
      simulations: [],
      plans: [],
      actions: [],
      reminders: [],
      disputes: [],
    };
    this.sessions.set(sessionId, fresh);
    return fresh;
  }

  public resetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
