import type {
  AnalyticsEventName,
  CreditDiagnosis,
  CreditReportRecord,
  DisputeRecord,
  PaydownOptimizerResponse,
  PersonaId,
  ReminderRecord,
  RoadmapActionRecord,
  SimulationResult,
} from "@credup/shared-types";
import type { StoredAnalyticsEvent } from "../modules/analytics/analyticsService.js";
import { InMemorySessionStore, type SessionState } from "./store.js";

/**
 * Persistence abstraction allowing seamless switching between
 * PostgreSQL/Prisma and the isolated in-memory store.
 */
export interface CredUpRepository {
  readonly mode: "prisma" | "memory";
  getSession(sessionId: string): Promise<SessionState>;
  replaceActiveReport(
    sessionId: string,
    report: CreditReportRecord,
    personaId: PersonaId | null
  ): Promise<SessionState>;
  saveDiagnosis(sessionId: string, diagnosis: CreditDiagnosis): Promise<void>;
  updateFindingDismissed(
    sessionId: string,
    findingId: string,
    dismissed: boolean
  ): Promise<void>;
  saveSimulation(sessionId: string, simulation: SimulationResult): Promise<void>;
  savePlan(sessionId: string, plan: PaydownOptimizerResponse): Promise<void>;
  replaceRoadmapActions(
    sessionId: string,
    actions: RoadmapActionRecord[]
  ): Promise<void>;
  updateRoadmapAction(
    sessionId: string,
    action: RoadmapActionRecord
  ): Promise<void>;
  saveReminder(sessionId: string, reminder: ReminderRecord): Promise<void>;
  saveDispute(sessionId: string, dispute: DisputeRecord): Promise<void>;
  saveAnalyticsEvent(event: StoredAnalyticsEvent): Promise<void>;
  listAnalyticsEvents(limit?: number, sessionId?: string): Promise<StoredAnalyticsEvent[]>;
  resetSession(sessionId: string): Promise<void>;
  disconnect(): Promise<void>;
}

export class InMemoryRepository implements CredUpRepository {
  public readonly mode = "memory" as const;
  private readonly store: InMemorySessionStore;
  private events: StoredAnalyticsEvent[] = [];

  constructor(store = new InMemorySessionStore()) {
    this.store = store;
  }

  public async getSession(sessionId: string): Promise<SessionState> {
    return this.store.getOrCreateSession(sessionId);
  }

  public async replaceActiveReport(
    sessionId: string,
    report: CreditReportRecord,
    personaId: PersonaId | null
  ): Promise<SessionState> {
    return this.store.replaceActiveReport(sessionId, report, personaId);
  }

  public async saveDiagnosis(
    sessionId: string,
    diagnosis: CreditDiagnosis
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    state.latestDiagnosis = diagnosis;
  }

  public async updateFindingDismissed(
    sessionId: string,
    findingId: string,
    dismissed: boolean
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    if (!state.latestDiagnosis) return;
    const f = state.latestDiagnosis.findings.find((item) => item.id === findingId);
    if (f) f.dismissed = dismissed;
    const a = state.latestDiagnosis.anomalies.find((item) => item.id === findingId);
    if (a) a.dismissed = dismissed;
  }

  public async saveSimulation(
    sessionId: string,
    simulation: SimulationResult
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    state.simulations.unshift(simulation);
    if (state.simulations.length > 20) state.simulations.pop();
  }

  public async savePlan(
    sessionId: string,
    plan: PaydownOptimizerResponse
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    state.plans.unshift(plan);
    if (state.plans.length > 10) state.plans.pop();
  }

  public async replaceRoadmapActions(
    sessionId: string,
    actions: RoadmapActionRecord[]
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    state.actions = actions;
  }

  public async updateRoadmapAction(
    sessionId: string,
    action: RoadmapActionRecord
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    const idx = state.actions.findIndex((a) => a.id === action.id);
    if (idx >= 0) {
      state.actions[idx] = action;
    }
  }

  public async saveReminder(
    sessionId: string,
    reminder: ReminderRecord
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    state.reminders.unshift(reminder);
  }

  public async saveDispute(
    sessionId: string,
    dispute: DisputeRecord
  ): Promise<void> {
    const state = this.store.getOrCreateSession(sessionId);
    const idx = state.disputes.findIndex((d) => d.id === dispute.id);
    if (idx >= 0) {
      state.disputes[idx] = dispute;
    } else {
      state.disputes.unshift(dispute);
    }
  }

  public async saveAnalyticsEvent(event: StoredAnalyticsEvent): Promise<void> {
    this.events.push(event);
    if (this.events.length > 2000) this.events.shift();
  }

  public async listAnalyticsEvents(
    limit = 500,
    sessionId?: string
  ): Promise<StoredAnalyticsEvent[]> {
    const filtered = sessionId
      ? this.events.filter((e) => e.sessionId === sessionId)
      : this.events;
    return filtered.slice(-limit);
  }

  public async resetSession(sessionId: string): Promise<void> {
    this.store.resetSession(sessionId);
    this.events = this.events.filter((e) => e.sessionId !== sessionId);
  }

  public async disconnect(): Promise<void> {
    // No external connection to close for in-memory store
  }
}

export type { AnalyticsEventName };
