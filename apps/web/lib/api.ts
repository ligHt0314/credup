import type {
  AiExplanationResponse,
  AnalyticsSummary,
  ApiSuccessEnvelope,
  CreditDiagnosis,
  CreditReportImport,
  CreditReportRecord,
  DisputeRecord,
  DisputeStatus,
  InstitutionType,
  PaydownOptimizerRequest,
  PaydownOptimizerResponse,
  PersonaId,
  PersonaSummary,
  ReminderRecord,
  ReportRefreshComparison,
  RoadmapActionRecord,
  SavePaydownPlanInput,
  SimulationAction,
  SimulationResult,
  ThresholdCrossingRequest,
  ThresholdCrossingResponse,
  ActionStatus,
} from "@credup/shared-types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sess_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function getSessionId(): string {
  if (typeof window === "undefined") return "demo-ssr";
  const key = "credup_session_id";
  let existing = window.localStorage.getItem(key);
  if (!existing) {
    existing = generateSessionId();
    window.localStorage.setItem(key, existing);
  }
  return existing;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-credup-session": getSessionId(),
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const message = json?.error?.message ?? `Request failed (${res.status})`;
    const fieldErrors = json?.error?.fieldErrors as Record<string, string[]> | undefined;
    const err = new Error(message) as Error & {
      code?: string;
      fieldErrors?: Record<string, string[]>;
    };
    err.code = json?.error?.code;
    err.fieldErrors = fieldErrors;
    throw err;
  }
  return (json as ApiSuccessEnvelope<T>).data;
}

export const credupApi = {
  health: () =>
    apiFetch<{ status: string; service: string; persistenceMode: string }>("/health"),
  listPersonas: () => apiFetch<PersonaSummary[]>("/personas"),
  loadPersona: (personaId: PersonaId) =>
    apiFetch<{
      persona: { id: PersonaId; name: string; shortLabel: string; summary: string; focusTag: string };
      report: CreditReportRecord;
      diagnosis: CreditDiagnosis;
      actions: RoadmapActionRecord[];
    }>(`/demo/personas/${personaId}/load`, { method: "POST" }),
  getCurrentReport: () =>
    apiFetch<{
      personaId: PersonaId | null;
      report: CreditReportRecord;
      diagnosis: CreditDiagnosis;
    }>("/reports/current"),
  importJsonReport: (payload: CreditReportImport) =>
    apiFetch<{
      report: CreditReportRecord;
      diagnosis: CreditDiagnosis;
      actions: RoadmapActionRecord[];
      refreshComparison: ReportRefreshComparison | null;
    }>("/reports/import/json", { method: "POST", body: JSON.stringify(payload) }),
  analyzeReport: (reportId: string) =>
    apiFetch<CreditDiagnosis>(`/reports/${reportId}/analyze`, { method: "POST" }),
  markFindingOpened: (findingId: string) =>
    apiFetch<{ ok: boolean }>(`/findings/${findingId}/opened`, { method: "POST" }),
  dismissFinding: (findingId: string, dismissed: boolean) =>
    apiFetch(`/findings/${findingId}/dismiss`, {
      method: "PATCH",
      body: JSON.stringify({ dismissed }),
    }),
  runSimulation: (actions: SimulationAction[]) =>
    apiFetch<SimulationResult>("/simulations", {
      method: "POST",
      body: JSON.stringify({ actions }),
    }),
  listSimulations: () => apiFetch<SimulationResult[]>("/simulations"),
  runOptimizer: (payload: PaydownOptimizerRequest) =>
    apiFetch<PaydownOptimizerResponse>("/optimizers/paydown", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getRoadmap: () =>
    apiFetch<{ actions: RoadmapActionRecord[]; reminders: ReminderRecord[] }>(
      "/roadmaps/current"
    ),
  updateActionStatus: (actionId: string, status: ActionStatus) =>
    apiFetch<RoadmapActionRecord>(`/actions/${actionId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  createReminder: (payload: { label: string; reminderDate: string; accountId?: string; note?: string }) =>
    apiFetch<ReminderRecord>("/reminders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listDisputes: () => apiFetch<DisputeRecord[]>("/disputes"),
  createDisputeDraft: (payload: {
    findingId?: string | null;
    accountId?: string | null;
    issueCategory: string;
    institutionType: InstitutionType;
    userExplanation: string;
  }) =>
    apiFetch<DisputeRecord>("/disputes/drafts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  recordDisputeSubmission: (payload: {
    draftId?: string;
    issueCategory?: string;
    institutionType: InstitutionType;
    draftText?: string;
    submittedAt: string;
    acknowledgementReference: string;
    notes?: string;
  }) =>
    apiFetch<DisputeRecord>("/disputes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDisputeStatus: (
    disputeId: string,
    payload: { status?: DisputeStatus; note?: string; draftText?: string }
  ) =>
    apiFetch<DisputeRecord>(`/disputes/${disputeId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  updateDisputeDraft: (disputeId: string, draftText: string) =>
    apiFetch<DisputeRecord>(`/disputes/${disputeId}`, {
      method: "PATCH",
      body: JSON.stringify({ draftText }),
    }),
  getAnalyticsSummary: () => apiFetch<AnalyticsSummary>("/analytics/summary"),
  explainFinding: (findingId: string) =>
    apiFetch<AiExplanationResponse>(`/findings/${findingId}/explain`, { method: "POST" }),
  explainDiagnosisSummary: () =>
    apiFetch<AiExplanationResponse>("/coach/explain-summary", { method: "POST" }),
  runThresholdCrossing: (payload: ThresholdCrossingRequest) =>
    apiFetch<ThresholdCrossingResponse>("/optimizers/threshold-crossing", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  savePlanToRoadmap: (payload: SavePaydownPlanInput) =>
    apiFetch<{ savedCount: number; addedActions: RoadmapActionRecord[]; totalActions: number }>(
      "/optimizers/plans/save",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  resetDemo: () => apiFetch<{ reset: boolean }>("/demo/reset", { method: "POST" }),
};

export function formatINR(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "Unknown";
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: Math.abs(paise) % 100 === 0 ? 0 : 2,
  }).format(rupees);
}

export function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined) return "Unknown";
  return `${val.toFixed(1)}%`;
}
