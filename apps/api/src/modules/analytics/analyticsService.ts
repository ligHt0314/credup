import type { AnalyticsEventName, AnalyticsSummary } from "@credup/shared-types";
import { logger } from "../../config/logger.js";

/**
 * Privacy-safe analytics allowlist.
 * Prohibited fields (PAN, Aadhaar, account numbers, names, emails, raw balances, etc.)
 * are actively stripped/rejected before recording or forwarding to PostHog.
 */
const ALLOWED_EVENT_PROPERTIES = new Set<string>([
  "personaId",
  "sourceType",
  "strategy",
  "status",
  "actionWindow",
  "actionPriority",
  "factor",
  "ruleCode",
  "institutionType",
  "isSynthetic",
  "findingCount",
  "actionCount",
]);

const PROHIBITED_KEYS = new Set<string>([
  "pan",
  "aadhaar",
  "aadhar",
  "accountnumber",
  "maskedaccountreference",
  "name",
  "displayname",
  "email",
  "phone",
  "address",
  "rawjson",
  "rawpayload",
  "balance",
  "currentbalance",
  "currentbalancepaise",
  "creditlimit",
  "creditlimitpaise",
  "drafttext",
  "userexplanation",
]);

export interface StoredAnalyticsEvent {
  sessionId: string;
  eventName: AnalyticsEventName;
  properties: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export function sanitizeAnalyticsProperties(
  input: Record<string, unknown> = {}
): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(input)) {
    const lower = key.toLowerCase();
    if (PROHIBITED_KEYS.has(lower)) {
      continue;
    }
    if (!ALLOWED_EVENT_PROPERTIES.has(key)) {
      continue;
    }
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      clean[key] = value;
    }
  }
  return clean;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export class AnalyticsService {
  private readonly posthogApiKey?: string;
  private readonly posthogHost: string;

  constructor(options?: { posthogApiKey?: string; posthogHost?: string }) {
    this.posthogApiKey = options?.posthogApiKey;
    this.posthogHost = options?.posthogHost ?? "https://app.posthog.com";
  }

  public track(
    sessionId: string,
    eventName: AnalyticsEventName,
    rawProperties: Record<string, unknown> = {}
  ): StoredAnalyticsEvent {
    const safeProperties = sanitizeAnalyticsProperties(rawProperties);
    const record: StoredAnalyticsEvent = {
      sessionId,
      eventName,
      properties: safeProperties,
      createdAt: new Date().toISOString(),
    };

    if (this.posthogApiKey) {
      void fetch(`${this.posthogHost}/capture/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: this.posthogApiKey,
          event: eventName,
          distinct_id: sessionId,
          properties: safeProperties,
        }),
      }).catch(() => {
        logger.debug({ eventName }, "PostHog capture failed; event retained in repository.");
      });
    } else {
      logger.debug({ eventName, properties: safeProperties }, "analytics.event.local");
    }

    return record;
  }

  public getSummary(events: StoredAnalyticsEvent[] = []): AnalyticsSummary {
    const counts: Record<string, number> = {};
    const activatedSessions30d = new Set<string>();
    const sessionsWithCompletedAction30d = new Set<string>();
    const cutoffMs = Date.now() - THIRTY_DAYS_MS;

    for (const ev of events) {
      counts[ev.eventName] = (counts[ev.eventName] ?? 0) + 1;
      const evTime = Date.parse(ev.createdAt);
      const isWithin30d = Number.isNaN(evTime) || evTime >= cutoffMs;

      if (isWithin30d && ev.eventName === "diagnosis_viewed") {
        activatedSessions30d.add(ev.sessionId);
      }
      if (
        isWithin30d &&
        (ev.eventName === "action_user_reported_completed" ||
          ev.eventName === "action_verified_completed" ||
          ev.eventName === "dispute_submission_recorded")
      ) {
        sessionsWithCompletedAction30d.add(ev.sessionId);
      }
    }

    const activatedCount = activatedSessions30d.size;
    let completedAmongActivated = 0;
    for (const s of activatedSessions30d) {
      if (sessionsWithCompletedAction30d.has(s)) completedAmongActivated += 1;
    }

    const meaningfulActionRate30dPct =
      activatedCount > 0
        ? Math.round((completedAmongActivated / activatedCount) * 1000) / 10
        : null;

    return {
      totalEvents: events.length,
      activatedSessions: activatedCount,
      meaningfulActionRate30dPct,
      funnel: {
        personaSelected: counts.persona_selected ?? 0,
        diagnosisViewed: counts.diagnosis_viewed ?? 0,
        simulationRun: counts.simulation_run ?? 0,
        optimizerRun: counts.optimizer_run ?? 0,
        actionPlanned: counts.action_planned ?? 0,
        actionUserReportedCompleted: counts.action_user_reported_completed ?? 0,
        actionVerifiedCompleted: counts.action_verified_completed ?? 0,
        disputeDraftGenerated: counts.dispute_draft_generated ?? 0,
        disputeSubmissionRecorded: counts.dispute_submission_recorded ?? 0,
      },
      eventCounts: counts,
      recentEvents: events
        .slice(-20)
        .reverse()
        .map((e) => ({
          eventName: e.eventName,
          properties: e.properties,
          createdAt: e.createdAt,
        })),
      privacyNote:
        "Allowlisted pseudonymous events scoped to your active session only. PAN, Aadhaar, names, account references, balances, limits, and raw report payloads are stripped before recording.",
    };
  }
}
