import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums & Constants
// ---------------------------------------------------------------------------

export const SchemaVersion = "1.0" as const;

export const PersonaIdSchema = z.enum([
  "NTC_BEGINNER",
  "UTILIZATION_TRAPPED",
  "DELINQUENCY_RECOVERY",
  "REPORT_ERROR",
]);
export type PersonaId = z.infer<typeof PersonaIdSchema>;

export const ReportSourceTypeSchema = z.enum([
  "SYNTHETIC",
  "MANUAL",
  "AUTHORIZED_IMPORT",
]);
export type ReportSourceType = z.infer<typeof ReportSourceTypeSchema>;

export const AccountTypeSchema = z.enum([
  "CREDIT_CARD",
  "PERSONAL_LOAN",
  "HOME_LOAN",
  "AUTO_LOAN",
  "EDUCATION_LOAN",
  "SECURED_CARD",
  "BNPL",
  "OVERDRAFT",
  "OTHER",
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const AccountStatusSchema = z.enum([
  "ACTIVE",
  "CLOSED",
  "SETTLED",
  "WRITTEN_OFF",
  "UNKNOWN",
]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const PaymentStatusSchema = z.enum([
  "ON_TIME",
  "OVERDUE",
  "DELINQUENT",
  "UNKNOWN",
]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const FactorTypeSchema = z.enum([
  "PAYMENT_HISTORY",
  "UTILIZATION",
  "CREDIT_AGE",
  "ENQUIRIES",
  "CREDIT_MIX",
  "DATA_QUALITY",
]);
export type FactorType = z.infer<typeof FactorTypeSchema>;

export const FindingSeveritySchema = z.enum([
  "HEALTHY",
  "INFO",
  "REVIEW",
  "NEEDS_ATTENTION",
  "CRITICAL",
]);
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;

export const UtilizationBandSchema = z.enum([
  "LOWER_UTILIZATION",
  "MODERATE_UTILIZATION",
  "HIGH_UTILIZATION",
  "VERY_HIGH_UTILIZATION",
  "OVER_LIMIT",
  "UNKNOWN",
]);
export type UtilizationBand = z.infer<typeof UtilizationBandSchema>;

export const ActionPrioritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);
export type ActionPriority = z.infer<typeof ActionPrioritySchema>;

export const ActionStatusSchema = z.enum([
  "RECOMMENDED",
  "PLANNED",
  "USER_REPORTED_COMPLETED",
  "VERIFIED_COMPLETED",
]);
export type ActionStatus = z.infer<typeof ActionStatusSchema>;

export const ActionWindowSchema = z.enum([
  "FIRST_7_DAYS",
  "DAYS_8_30",
  "DAYS_31_60",
  "DAYS_61_90",
]);
export type ActionWindow = z.infer<typeof ActionWindowSchema>;

export const OptimizerStrategySchema = z.enum([
  "WATER_FILLING",
  "DEBT_AVALANCHE",
  "HYBRID",
]);
export type OptimizerStrategy = z.infer<typeof OptimizerStrategySchema>;

export const InstitutionTypeSchema = z.enum(["CI", "CIC", "UNKNOWN"]);
export type InstitutionType = z.infer<typeof InstitutionTypeSchema>;

export const DisputeStatusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "ACKNOWLEDGED",
  "IN_REVIEW",
  "RESOLVED",
  "REJECTED",
]);
export type DisputeStatus = z.infer<typeof DisputeStatusSchema>;

export const DirectionalLabelSchema = z.enum([
  "OBSERVABLE_METRIC_IMPROVES",
  "OBSERVABLE_METRIC_WORSENS",
  "MIXED_EFFECT",
  "NO_MATERIAL_OBSERVABLE_CHANGE",
  "INSUFFICIENT_DATA",
]);
export type DirectionalLabel = z.infer<typeof DirectionalLabelSchema>;

export const AnalyticsEventNameSchema = z.enum([
  "persona_selected",
  "report_imported",
  "diagnosis_viewed",
  "finding_opened",
  "simulation_run",
  "optimizer_run",
  "plan_saved",
  "action_planned",
  "action_user_reported_completed",
  "action_verified_completed",
  "dispute_draft_generated",
  "dispute_submission_recorded",
  "refreshed_report_imported",
]);
export type AnalyticsEventName = z.infer<typeof AnalyticsEventNameSchema>;

// ---------------------------------------------------------------------------
// Money helpers note: all amounts in API/domain are integer paise (1 INR = 100 paise)
// ---------------------------------------------------------------------------

const IsoDateRegex = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/;
export const IsoDateStringSchema = z
  .string()
  .regex(IsoDateRegex, "Must be a valid ISO 8601 date string (e.g. 2026-12-01)");

export const DpdEntrySchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/, "Expected YYYY-MM format"),
  daysPastDue: z.number().int().min(0).max(999),
});
export type DpdEntry = z.infer<typeof DpdEntrySchema>;

// Strictly reject sensitive identity fields (PAN, Aadhaar, credentials, OTP)
const FORBIDDEN_IMPORT_KEYS = new Set([
  "pan",
  "aadhaar",
  "aadhar",
  "password",
  "otp",
  "bureaupassword",
  "cvv",
  "pin",
]);

function validateAllowedAndNoForbiddenKeys(
  raw: Record<string, unknown>,
  allowedKeys: Set<string>,
  ctx: z.RefinementCtx
) {
  for (const key of Object.keys(raw)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_IMPORT_KEYS.has(lower)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Prohibited sensitive field "${key}" is not accepted by CredUp.`,
        path: [key],
      });
    } else if (!allowedKeys.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unrecognized field "${key}" is not allowed in CredUp v1.0 schema.`,
        path: [key],
      });
    }
  }
}

const ALLOWED_ACCOUNT_KEYS = new Set([
  "id",
  "accountType",
  "lenderLabel",
  "maskedAccountReference",
  "accountStatus",
  "contradictoryStatus",
  "openedAt",
  "closedAt",
  "creditLimitPaise",
  "currentBalancePaise",
  "overdueAmountPaise",
  "minimumDuePaise",
  "dueDate",
  "aprPercent",
  "paymentStatus",
  "dpdHistory",
]);

const ALLOWED_ENQUIRY_KEYS = new Set([
  "id",
  "enquiryDate",
  "enquiryType",
  "lenderLabel",
]);

const ALLOWED_REPORT_KEYS = new Set([
  "schemaVersion",
  "sourceType",
  "isSynthetic",
  "reportedScore",
  "scoreProvider",
  "reportDate",
  "notes",
  "accounts",
  "enquiries",
]);

export const NormalizedAccountInputSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    accountType: AccountTypeSchema,
    lenderLabel: z.string().min(1).max(120),
    maskedAccountReference: z.string().min(1).max(40),
    accountStatus: AccountStatusSchema,
    contradictoryStatus: z.string().max(60).nullable().optional(),
    openedAt: IsoDateStringSchema.nullable().optional(),
    closedAt: IsoDateStringSchema.nullable().optional(),
    creditLimitPaise: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
    currentBalancePaise: z.number().int().min(0).max(100_000_000_000),
    overdueAmountPaise: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
    minimumDuePaise: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
    dueDate: IsoDateStringSchema.nullable().optional(),
    aprPercent: z.number().min(0).max(100).nullable().optional(),
    paymentStatus: PaymentStatusSchema.default("UNKNOWN"),
    dpdHistory: z.array(DpdEntrySchema).max(120).optional(),
  })
  .passthrough()
  .superRefine((val, ctx) => {
    validateAllowedAndNoForbiddenKeys(val as Record<string, unknown>, ALLOWED_ACCOUNT_KEYS, ctx);
  });
export type NormalizedAccountInput = z.infer<typeof NormalizedAccountInputSchema>;

export const NormalizedEnquiryInputSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    enquiryDate: IsoDateStringSchema,
    enquiryType: z.string().max(40).nullable().optional(),
    lenderLabel: z.string().max(120).nullable().optional(),
  })
  .passthrough()
  .superRefine((val, ctx) => {
    validateAllowedAndNoForbiddenKeys(val as Record<string, unknown>, ALLOWED_ENQUIRY_KEYS, ctx);
  });
export type NormalizedEnquiryInput = z.infer<typeof NormalizedEnquiryInputSchema>;

export const CreditReportImportSchema = z
  .object({
    schemaVersion: z.literal("1.0").default("1.0"),
    sourceType: ReportSourceTypeSchema.default("SYNTHETIC"),
    isSynthetic: z.boolean().default(true),
    reportedScore: z.number().int().min(300).max(900).nullable().optional(),
    scoreProvider: z.string().max(40).nullable().optional(),
    reportDate: IsoDateStringSchema.nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    accounts: z.array(NormalizedAccountInputSchema).max(100),
    enquiries: z.array(NormalizedEnquiryInputSchema).max(200).default([]),
  })
  .passthrough()
  .superRefine((val, ctx) => {
    validateAllowedAndNoForbiddenKeys(val as Record<string, unknown>, ALLOWED_REPORT_KEYS, ctx);
  });
export type CreditReportImport = z.infer<typeof CreditReportImportSchema>;

export interface NormalizedAccount {
  id: string;
  accountType: AccountType;
  lenderLabel: string;
  maskedAccountReference: string;
  accountStatus: AccountStatus;
  contradictoryStatus: string | null;
  openedAt: string | null;
  closedAt: string | null;
  creditLimitPaise: number | null;
  currentBalancePaise: number;
  overdueAmountPaise: number | null;
  minimumDuePaise: number | null;
  dueDate: string | null;
  aprPercent: number | null;
  paymentStatus: PaymentStatus;
  dpdHistory: DpdEntry[];
}

export interface NormalizedEnquiry {
  id: string;
  enquiryDate: string;
  enquiryType: string | null;
  lenderLabel: string | null;
}

export interface CreditReportRecord {
  id: string;
  sessionId: string;
  sourceType: ReportSourceType;
  personaId: PersonaId | null;
  isSynthetic: boolean;
  reportedScore: number | null;
  scoreProvider: string | null;
  reportDate: string | null;
  importedAt: string;
  schemaVersion: string;
  notes: string | null;
  accounts: NormalizedAccount[];
  enquiries: NormalizedEnquiry[];
}

export interface PersonaSummary {
  id: PersonaId;
  name: string;
  shortLabel: string;
  summary: string;
  reportedScore: number | null;
  accountCount: number;
  focusTag: string;
}

// ---------------------------------------------------------------------------
// Credit X-Ray Diagnosis Contracts
// ---------------------------------------------------------------------------

export interface UtilizationThresholdConfig {
  version: string;
  moderatePct: number; // default 30
  highPct: number; // default 50
  veryHighPct: number; // default 70
  enquiryLookbackShortDays: number; // default 90
  enquiryLookbackLongDays: number; // default 180
}

export const DEFAULT_THRESHOLD_CONFIG: UtilizationThresholdConfig = {
  version: "credup-heuristics-v1.0",
  moderatePct: 30,
  highPct: 50,
  veryHighPct: 70,
  enquiryLookbackShortDays: 90,
  enquiryLookbackLongDays: 180,
};

export interface AccountMetricSummary {
  accountId: string;
  lenderLabel: string;
  maskedAccountReference: string;
  accountType: AccountType;
  accountStatus: AccountStatus;
  isRevolving: boolean;
  includedInUtilization: boolean;
  exclusionReason: string | null;
  currentBalancePaise: number;
  creditLimitPaise: number | null;
  utilizationPct: number | null;
  utilizationBand: UtilizationBand;
  isOverLimit: boolean;
  minimumDuePaise: number | null;
  dueDate: string | null;
  aprPercent: number | null;
  accountAgeMonths: number | null;
}

export interface FactorSummary {
  factor: FactorType;
  label: string;
  status: FindingSeverity;
  headline: string;
  detail: string;
  evidenceCount: number;
}

export interface CreditFindingRecord {
  id: string;
  factor: FactorType;
  severity: FindingSeverity;
  ruleCode: string;
  title: string;
  evidenceReference: string;
  explanation: string;
  recommendedAction: string;
  horizon: "FAST_ACTION" | "LONGER_TERM" | "DATA_REVIEW";
  accountId: string | null;
  dismissed: boolean;
}

export interface ObservableProfileMetrics {
  analysisDate: string;
  totalAccounts: number;
  activeAccounts: number;
  closedOrSettledAccounts: number;
  revolvingEligibleCount: number;
  revolvingExcludedCount: number;
  excludedAccountLabels: string[];
  totalBalancePaise: number;
  totalRevolvingBalancePaise: number;
  totalRevolvingLimitPaise: number;
  totalAvailableCreditPaise: number;
  aggregateUtilizationPct: number | null;
  aggregateUtilizationBand: UtilizationBand;
  maxCardUtilizationPct: number | null;
  averageOpenAccountAgeMonths: number | null;
  enquiriesLast90Days: number;
  enquiriesLast180Days: number;
  overdueAccountsCount: number;
  securedAccountsCount: number;
  unsecuredAccountsCount: number;
  accounts: AccountMetricSummary[];
}

export interface CreditDiagnosis {
  reportId: string;
  personaId: PersonaId | null;
  isSynthetic: boolean;
  reportedScore: number | null;
  scoreProvider: string | null;
  reportDate: string | null;
  thresholdConfig: UtilizationThresholdConfig;
  disclaimer: string;
  overallStatus: FindingSeverity;
  metrics: ObservableProfileMetrics;
  factors: FactorSummary[];
  findings: CreditFindingRecord[];
  anomalies: CreditFindingRecord[];
}

// ---------------------------------------------------------------------------
// What-If Simulation Contracts
// ---------------------------------------------------------------------------

export const SimulationActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("PAYDOWN_CARD"),
    accountId: z.string().min(1),
    amountPaise: z.number().int().min(0),
  }),
  z.object({
    type: z.literal("CLOSE_ACCOUNT"),
    accountId: z.string().min(1),
  }),
  z.object({
    type: z.literal("OPEN_NEW_ACCOUNT"),
    accountType: AccountTypeSchema,
    lenderLabel: z.string().min(1).max(80).default("Hypothetical Lender"),
    creditLimitPaise: z.number().int().min(0).nullable().optional(),
    initialBalancePaise: z.number().int().min(0).default(0),
    openedAt: IsoDateStringSchema,
    addEnquiry: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("ADD_ENQUIRY"),
    enquiryDate: IsoDateStringSchema,
    enquiryType: z.string().max(40).default("HARD_CREDIT_ENQUIRY"),
  }),
]);
export type SimulationAction = z.infer<typeof SimulationActionSchema>;

export const SimulationRequestSchema = z.object({
  reportId: z.string().min(1).optional(),
  actions: z.array(SimulationActionSchema).min(1).max(20),
});
export type SimulationRequest = z.infer<typeof SimulationRequestSchema>;

export interface SimulationResult {
  id: string;
  reportId: string;
  actions: SimulationAction[];
  beforeMetrics: ObservableProfileMetrics;
  afterMetrics: ObservableProfileMetrics;
  directionalLabel: DirectionalLabel;
  summaryExplanation: string;
  warnings: string[];
  disclaimer: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Paydown Optimizer Contracts
// ---------------------------------------------------------------------------

export const PaydownOptimizerRequestSchema = z.object({
  reportId: z.string().min(1).optional(),
  availableBudgetPaise: z.number().int().min(0).max(100_000_000_000),
  protectedCashReservePaise: z.number().int().min(0).max(100_000_000_000).default(0),
  planningHorizonDays: z.number().int().min(1).max(90).default(30),
  hybridHighUtilThresholdPct: z.number().min(1).max(100).default(50),
  minimumDueDataConfirmed: z.boolean().default(false),
  selectedStrategy: OptimizerStrategySchema.optional(),
  accountOverrides: z
    .array(
      z.object({
        accountId: z.string().min(1),
        minimumDuePaise: z.number().int().min(0).nullable().optional(),
        aprPercent: z.number().min(0).max(100).nullable().optional(),
        dueDate: IsoDateStringSchema.nullable().optional(),
      })
    )
    .optional(),
});
export type PaydownOptimizerRequest = z.infer<typeof PaydownOptimizerRequestSchema>;

export interface OptimizerAllocationRow {
  accountId: string;
  lenderLabel: string;
  maskedAccountReference: string;
  currentBalancePaise: number;
  creditLimitPaise: number | null;
  aprPercent: number | null;
  beforeUtilizationPct: number | null;
  allocatedPaise: number;
  afterBalancePaise: number;
  afterUtilizationPct: number | null;
  estimatedMonthlyInterestReductionPaise: number | null;
  phase: "UTILIZATION_BALANCING" | "DEBT_AVALANCHE" | "NONE";
  rationale: string;
}

export interface StrategyPlanResult {
  strategy: OptimizerStrategy;
  label: string;
  description: string;
  status: "OK" | "INSUFFICIENT_BUDGET" | "INCOMPLETE_MINIMUM_DUE_DATA" | "NO_ELIGIBLE_CARDS";
  totalAllocatedPaise: number;
  unallocatedRemainderPaise: number;
  beforeMaxUtilizationPct: number | null;
  afterMaxUtilizationPct: number | null;
  beforeAggregateUtilizationPct: number | null;
  afterAggregateUtilizationPct: number | null;
  totalEstimatedMonthlyInterestReductionPaise: number | null;
  aprDataComplete: boolean;
  allocations: OptimizerAllocationRow[];
  excludedAccounts: Array<{ accountId: string; label: string; reason: string }>;
  reasoningSteps: string[];
  assumptions: string[];
}

export interface PaydownOptimizerResponse {
  id: string;
  reportId: string;
  selectedStrategy?: OptimizerStrategy;
  status: "OK" | "INSUFFICIENT_BUDGET" | "INCOMPLETE_MINIMUM_DUE_DATA";
  availableBudgetPaise: number;
  protectedCashReservePaise: number;
  minimumDueReservePaise: number;
  discretionaryBudgetPaise: number;
  shortfallPaise: number;
  minimumDueDataComplete: boolean;
  missingMinimumDueAccounts: string[];
  minimumDueBreakdown: Array<{
    accountId: string;
    label: string;
    minimumDuePaise: number;
    dueDate: string | null;
  }>;
  hybridThresholdPct: number;
  strategies: {
    WATER_FILLING: StrategyPlanResult;
    DEBT_AVALANCHE: StrategyPlanResult;
    HYBRID: StrategyPlanResult;
  };
  disclaimer: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Roadmap, Reminders & Disputes Contracts
// ---------------------------------------------------------------------------

export interface RoadmapActionRecord {
  id: string;
  findingId: string | null;
  title: string;
  description: string;
  priority: ActionPriority;
  window: ActionWindow;
  status: ActionStatus;
  targetDate: string | null;
  completedAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export const UpdateActionStatusSchema = z.object({
  status: ActionStatusSchema,
  verificationNote: z.string().max(240).optional(),
});
export type UpdateActionStatusInput = z.infer<typeof UpdateActionStatusSchema>;

export const CreateReminderSchema = z.object({
  label: z.string().min(2).max(120),
  reminderDate: IsoDateStringSchema,
  accountId: z.string().nullable().optional(),
  note: z.string().max(240).optional(),
});
export type CreateReminderInput = z.infer<typeof CreateReminderSchema>;

export interface ReminderRecord {
  id: string;
  label: string;
  reminderDate: string;
  accountId: string | null;
  note: string | null;
  createdAt: string;
}

export const CreateDisputeDraftSchema = z.object({
  findingId: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  issueCategory: z.string().min(2).max(80),
  institutionType: InstitutionTypeSchema.default("CI"),
  userExplanation: z.string().min(10).max(2000),
});
export type CreateDisputeDraftInput = z.infer<typeof CreateDisputeDraftSchema>;

export const RecordDisputeSubmissionSchema = z.object({
  draftId: z.string().optional(),
  findingId: z.string().nullable().optional(),
  issueCategory: z.string().min(2).max(80).optional(),
  institutionType: InstitutionTypeSchema.default("CI"),
  userExplanation: z.string().max(2000).optional(),
  draftText: z.string().min(20).max(6000).optional(),
  submittedAt: IsoDateStringSchema,
  acknowledgementReference: z.string().min(3).max(80),
  notes: z.string().max(500).optional(),
});
export type RecordDisputeSubmissionInput = z.infer<typeof RecordDisputeSubmissionSchema>;

export const DismissFindingSchema = z.object({
  dismissed: z.boolean().default(true),
});
export type DismissFindingInput = z.infer<typeof DismissFindingSchema>;

export const UpdateDisputeSchema = z
  .object({
    status: DisputeStatusSchema.optional(),
    note: z.string().max(500).optional(),
    acknowledgementReference: z.string().max(80).optional(),
    draftText: z.string().min(20).max(6000).optional(),
  })
  .refine((v) => v.status !== undefined || v.draftText !== undefined, {
    message: "Provide either status or draftText to update a dispute.",
  });
export type UpdateDisputeInput = z.infer<typeof UpdateDisputeSchema>;

export interface DisputeStatusHistoryEntry {
  status: DisputeStatus;
  timestamp: string;
  note: string;
}

export interface DisputeTimelineInfo {
  timerStarted: boolean;
  elapsedCalendarDays: number | null;
  overallWindowDays: 30;
  ciWindowDays: 21;
  cicWindowDays: 9;
  daysRemaining: number | null;
  isPotentiallyDelayed: boolean;
  guidanceNote: string;
}

export interface DisputeRecord {
  id: string;
  reportId: string;
  findingId: string | null;
  issueCategory: string;
  institutionType: InstitutionType;
  userExplanation: string;
  draftText: string;
  evidenceChecklist: string[];
  submittedAt: string | null;
  acknowledgementReference: string | null;
  status: DisputeStatus;
  statusHistory: DisputeStatusHistoryEntry[];
  timeline: DisputeTimelineInfo;
  notes: string | null;
  createdAt: string;
  lastUpdatedAt: string;
}

// ---------------------------------------------------------------------------
// Analytics Contracts
// ---------------------------------------------------------------------------

export interface AnalyticsSummary {
  totalEvents: number;
  activatedSessions: number;
  meaningfulActionRate30dPct: number | null;
  funnel: {
    personaSelected: number;
    diagnosisViewed: number;
    simulationRun: number;
    optimizerRun: number;
    actionPlanned: number;
    actionUserReportedCompleted: number;
    actionVerifiedCompleted: number;
    disputeDraftGenerated: number;
    disputeSubmissionRecorded: number;
  };
  eventCounts: Record<string, number>;
  recentEvents: Array<{
    eventName: string;
    properties: Record<string, string | number | boolean | null>;
    createdAt: string;
  }>;
  privacyNote: string;
}

// ---------------------------------------------------------------------------
// Optional AI Coach & Threshold-Crossing Contracts
// ---------------------------------------------------------------------------

export interface AiExplanationResponse {
  findingId: string | null;
  ruleCode: string | null;
  source: "DETERMINISTIC_TEMPLATE" | "LLM_ADAPTER";
  plainLanguageSummary: string;
  whyItMatters: string;
  suggestedNextStep: string;
  limitations: string[];
  groundedFieldsUsed: string[];
}

export const ThresholdCrossingRequestSchema = z.object({
  availableBudgetPaise: z.number().int().min(0).max(100_000_000_000),
  protectedCashReservePaise: z.number().int().min(0).max(100_000_000_000).default(0),
  targetUtilizationPct: z.number().min(5).max(95).default(30),
  planningHorizonDays: z.number().int().min(1).max(90).default(30),
  granularityRupees: z.number().int().min(100).max(5000).default(100),
});
export type ThresholdCrossingRequest = z.infer<typeof ThresholdCrossingRequestSchema>;

export interface ThresholdCrossingCardPlan {
  accountId: string;
  lenderLabel: string;
  maskedAccountReference: string;
  beforeUtilizationPct: number;
  requiredPaymentPaise: number;
  selectedToCross: boolean;
  afterUtilizationPct: number;
}

export interface ThresholdCrossingResponse {
  status: "OK" | "INSUFFICIENT_BUDGET" | "NO_CARDS_ABOVE_TARGET";
  targetUtilizationPct: number;
  granularityRupees: number;
  minimumDueReservePaise: number;
  discretionaryBudgetPaise: number;
  shortfallPaise: number;
  cardsCrossedCount: number;
  totalEligibleAboveTarget: number;
  totalAllocatedPaise: number;
  unallocatedRemainderPaise: number;
  cards: ThresholdCrossingCardPlan[];
  disclaimer: string;
}

// ---------------------------------------------------------------------------
// Save Plan to Roadmap & Report Refresh Diff Contracts
// ---------------------------------------------------------------------------

export const SavePaydownPlanSchema = z.object({
  strategy: OptimizerStrategySchema,
  planId: z.string().min(1),
  allocations: z.array(
    z.object({
      accountId: z.string().min(1),
      lenderLabel: z.string().min(1),
      allocatedPaise: z.number().int().min(1),
    })
  ).min(1),
});
export type SavePaydownPlanInput = z.infer<typeof SavePaydownPlanSchema>;

export interface ReportRefreshComparison {
  previousReportId: string;
  newReportId: string;
  previousScore: number | null;
  newScore: number | null;
  previousAggregateUtilizationPct: number | null;
  newAggregateUtilizationPct: number | null;
  previousRevolvingBalancePaise: number;
  newRevolvingBalancePaise: number;
  note: string;
}

// ---------------------------------------------------------------------------
// API Envelope Contracts
// ---------------------------------------------------------------------------

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
    persistenceMode?: "prisma" | "memory";
  };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
  meta: {
    requestId: string;
  };
}
