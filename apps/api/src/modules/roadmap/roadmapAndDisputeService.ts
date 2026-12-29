import { randomUUID } from "node:crypto";
import type {
  ActionPriority,
  ActionWindow,
  CreateDisputeDraftInput,
  CreditDiagnosis,
  CreditReportRecord,
  DisputeRecord,
  DisputeStatus,
  DisputeStatusHistoryEntry,
  DisputeTimelineInfo,
  RecordDisputeSubmissionInput,
  RoadmapActionRecord,
} from "@credup/shared-types";
import { calendarDaysBetween } from "../../shared/money.js";

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function computeDisputeTimeline(
  submittedAt: string | null,
  status: DisputeStatus,
  todayIso: string = new Date().toISOString().slice(0, 10)
): DisputeTimelineInfo {
  if (!submittedAt || status === "DRAFT") {
    return {
      timerStarted: false,
      elapsedCalendarDays: null,
      overallWindowDays: 30,
      ciWindowDays: 21,
      cicWindowDays: 9,
      daysRemaining: null,
      isPotentiallyDelayed: false,
      guidanceNote:
        "Draft only — the 30-calendar-day regulatory timer does NOT start until you record an actual submission date and acknowledgement reference.",
    };
  }

  const elapsed = Math.max(0, calendarDaysBetween(submittedAt, todayIso));
  const daysRemaining = Math.max(0, 30 - elapsed);
  const isClosed = status === "RESOLVED" || status === "REJECTED";
  const isPotentiallyDelayed = !isClosed && elapsed > 30;

  return {
    timerStarted: true,
    elapsedCalendarDays: elapsed,
    overallWindowDays: 30,
    ciWindowDays: 21,
    cicWindowDays: 9,
    daysRemaining,
    isPotentiallyDelayed,
    guidanceNote: isPotentiallyDelayed
      ? "Elapsed time exceeds 30 calendar days. Under the RBI framework, review whether delay may qualify for ₹100/calendar-day compensation depending on responsibility. CredUp does not determine legal entitlement."
      : "RBI process guidance describes a 30-calendar-day overall window (21 days for the Credit Institution and 9 days for the CIC). CredUp does not determine liability or compensation entitlement.",
  };
}

export class RoadmapAndDisputeService {
  public generateRoadmap(
    diagnosis: CreditDiagnosis,
    report: CreditReportRecord
  ): RoadmapActionRecord[] {
    const baseDate = report.reportDate ?? new Date().toISOString().slice(0, 10);
    const actions: RoadmapActionRecord[] = [];
    const seenKeys = new Set<string>();

    const pushAction = (
      key: string,
      title: string,
      description: string,
      priority: ActionPriority,
      window: ActionWindow,
      offsetDays: number,
      findingId: string | null = null
    ) => {
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      actions.push({
        id: `act_${randomUUID().slice(0, 8)}`,
        findingId,
        title,
        description,
        priority,
        window,
        status: "RECOMMENDED",
        targetDate: addDaysIso(baseDate, offsetDays),
        completedAt: null,
        verifiedAt: null,
        createdAt: new Date().toISOString(),
      });
    };

    // Always start with verifying baseline report details
    pushAction(
      "verify_report",
      "Verify report accounts and due dates",
      "Check that every lender label, masked reference, limit, and payment due date matches your latest statements.",
      "HIGH",
      "FIRST_7_DAYS",
      5
    );

    for (const f of diagnosis.findings) {
      if (f.ruleCode === "OVERDUE_REPORTED") {
        pushAction(
          `overdue_${f.accountId}`,
          `Confirm & resolve overdue status (${f.title})`,
          "Cross-check the reported overdue amount with your issuer statement before making any discretionary repayment.",
          "HIGH",
          "FIRST_7_DAYS",
          3,
          f.id
        );
      } else if (f.ruleCode === "POSSIBLE_DUPLICATE_TRADELINE") {
        pushAction(
          `dup_${f.accountId}`,
          "Check possible duplicate entry against bank statements",
          "Confirm whether the two matching entries represent separate facilities or one duplicated tradeline before drafting a dispute.",
          "HIGH",
          "FIRST_7_DAYS",
          6,
          f.id
        );
      } else if (
        f.ruleCode === "CLOSED_ACCOUNT_WITH_OPEN_STATUS" ||
        f.ruleCode === "CONTRADICTORY_ACCOUNT_STATUS"
      ) {
        pushAction(
          `status_${f.accountId}`,
          "Gather closure/no-dues confirmation letter",
          "Collect written proof of account status from the lender so you can prepare an evidence-backed dispute draft if needed.",
          "HIGH",
          "FIRST_7_DAYS",
          7,
          f.id
        );
      } else if (f.ruleCode === "HIGH_CARD_UTILIZATION" || f.ruleCode === "OVER_LIMIT_UTILIZATION") {
        pushAction(
          "run_optimizer",
          "Compare affordable repayment plans in Paydown Planner",
          "Set your available cash budget and protected reserve, then compare Water-Filling, Debt Avalanche, and Hybrid strategies.",
          "HIGH",
          "DAYS_8_30",
          14,
          f.id
        );
      } else if (f.ruleCode === "SETTLED_STATUS_PRESENT") {
        pushAction(
          `settled_${f.accountId}`,
          "Review settled loan agreement & lender terms",
          "A settled status is not automatically an error and cannot simply be converted to closed without lender confirmation.",
          "MEDIUM",
          "DAYS_31_60",
          40,
          f.id
        );
      } else if (f.ruleCode === "MISSING_CREDIT_LIMIT") {
        pushAction(
          `limit_${f.accountId}`,
          "Check sanctioned credit limit on latest statement",
          "Supplying the confirmed limit allows accurate utilization calculations for this card.",
          "MEDIUM",
          "DAYS_8_30",
          12,
          f.id
        );
      } else if (f.ruleCode === "NO_SCORE_AVAILABLE") {
        pushAction(
          "ntc_education",
          "Maintain consistent low-balance statement habits",
          "With no bureau score yet, steady on-time payments build history over time. Opening unnecessary credit is never required.",
          "MEDIUM",
          "DAYS_31_60",
          35,
          f.id
        );
      } else if (f.ruleCode === "RECENT_ENQUIRIES_CLUSTER") {
        pushAction(
          "enquiry_review",
          "Audit recent credit enquiries for authorization",
          "Confirm every listed enquiry matches an application you initiated, and consider spacing out optional applications.",
          "MEDIUM",
          "DAYS_8_30",
          20,
          f.id
        );
      }
    }

    pushAction(
      "set_due_reminder",
      "Set contractual payment due-date reminders",
      "Create reminders ahead of lender due dates. Payment due dates always take priority over reporting reference dates (9th, 16th, 23rd, month-end).",
      "MEDIUM",
      "DAYS_8_30",
      15
    );

    pushAction(
      "review_progress_60",
      "Review updated balances and pending disputes",
      "Record any actions you completed and check whether open disputes have received a lender or CIC update.",
      "LOW",
      "DAYS_31_60",
      45
    );

    pushAction(
      "reimport_90",
      "Import a refreshed report to compare observable metrics",
      "Compare balances, utilization, and statuses against your baseline snapshot. Bureau refresh timings vary by lender.",
      "LOW",
      "DAYS_61_90",
      75
    );

    return actions;
  }

  public createDisputeDraft(
    report: CreditReportRecord,
    input: CreateDisputeDraftInput
  ): DisputeRecord {
    const account = input.accountId
      ? report.accounts.find((a) => a.id === input.accountId)
      : undefined;
    const maskedRef = account ? account.maskedAccountReference : "[MASKED_ACCOUNT_REFERENCE]";
    const lender = account ? account.lenderLabel : "[LENDER_NAME]";
    const now = new Date().toISOString();

    const evidenceChecklist = [
      "Latest credit-report excerpt showing the entry in question (redacted of unnecessary PII)",
      "Monthly statement or ledger confirming balance/payment status",
      "Payment receipts, NEFT/IMPS/UPI reference numbers (if disputing an overdue marker)",
      "Closure letter or no-dues certificate (if disputing an account status)",
      "Prior lender support ticket / email reference (if already raised with the issuer)",
    ];

    const draftText = [
      `Subject: Request for Review and Rectification — ${input.issueCategory} (${maskedRef})`,
      ``,
      `To: Grievance Redressal / Credit Information Team (${
        input.institutionType === "CIC" ? "Credit Information Company" : "Credit Institution / Lender"
      })`,
      ``,
      `Dear Team,`,
      ``,
      `I am writing to request a review of the following entry appearing in my credit report (report date: ${
        report.reportDate ?? "[REPORT_DATE]"
      }):`,
      `- Lender: ${lender}`,
      `- Account Reference: ${maskedRef}`,
      `- Issue Category: ${input.issueCategory}`,
      ``,
      `Details of the discrepancy:`,
      input.userExplanation,
      ``,
      `Supporting documents to attach before sending:`,
      ...evidenceChecklist.slice(0, 3).map((item) => `- ${item}`),
      ``,
      `Kindly review the underlying records and provide a written update and acknowledgement reference number. Under the applicable RBI Credit Information Companies framework, the overall resolution period is 30 calendar days (21 days for the credit institution and 9 days for the CIC).`,
      ``,
      `Note: Placeholder for applicant name, contact email, and masked verification details — review and edit before sending manually. CredUp does not transmit this draft.`,
    ].join("\n");

    const history: DisputeStatusHistoryEntry[] = [
      {
        status: "DRAFT",
        timestamp: now,
        note: "Editable dispute draft generated. Not submitted.",
      },
    ];

    return {
      id: `dsp_${randomUUID().slice(0, 8)}`,
      reportId: report.id,
      findingId: input.findingId ?? null,
      issueCategory: input.issueCategory,
      institutionType: input.institutionType,
      userExplanation: input.userExplanation,
      draftText,
      evidenceChecklist,
      submittedAt: null,
      acknowledgementReference: null,
      status: "DRAFT",
      statusHistory: history,
      timeline: computeDisputeTimeline(null, "DRAFT"),
      notes: null,
      createdAt: now,
      lastUpdatedAt: now,
    };
  }

  public recordSubmission(
    report: CreditReportRecord,
    input: RecordDisputeSubmissionInput,
    existingDraft?: DisputeRecord
  ): DisputeRecord {
    const now = new Date().toISOString();
    const base =
      existingDraft ??
      this.createDisputeDraft(report, {
        findingId: input.findingId ?? null,
        issueCategory: input.issueCategory ?? "Report Discrepancy",
        institutionType: input.institutionType,
        userExplanation:
          input.userExplanation ??
          "Manually recorded submitted complaint (synthetic demo or user-entered).",
      });

    const history: DisputeStatusHistoryEntry[] = [
      ...base.statusHistory,
      {
        status: "SUBMITTED",
        timestamp: input.submittedAt,
        note: `Recorded manual submission. Acknowledgement ref: ${input.acknowledgementReference}`,
      },
    ];

    return {
      ...base,
      draftText: input.draftText ?? base.draftText,
      institutionType: input.institutionType,
      submittedAt: input.submittedAt,
      acknowledgementReference: input.acknowledgementReference,
      status: "SUBMITTED",
      statusHistory: history,
      timeline: computeDisputeTimeline(input.submittedAt, "SUBMITTED"),
      notes: input.notes ?? base.notes,
      lastUpdatedAt: now,
    };
  }

  public updateDisputeStatus(
    existing: DisputeRecord,
    newStatus?: DisputeStatus,
    note?: string,
    acknowledgementReference?: string,
    draftText?: string
  ): DisputeRecord {
    const now = new Date().toISOString();
    const effectiveStatus = newStatus ?? existing.status;
    const ack = acknowledgementReference ?? existing.acknowledgementReference;
    const nextDraftText =
      draftText !== undefined && existing.status === "DRAFT" ? draftText : existing.draftText;

    const historyNote =
      note?.trim() ||
      (draftText !== undefined && !newStatus
        ? "Draft text edited by user."
        : `Status updated to ${effectiveStatus}.`);

    const history: DisputeStatusHistoryEntry[] = [
      ...existing.statusHistory,
      {
        status: effectiveStatus,
        timestamp: now,
        note: historyNote,
      },
    ];

    return {
      ...existing,
      status: effectiveStatus,
      draftText: nextDraftText,
      acknowledgementReference: ack,
      statusHistory: history,
      timeline: computeDisputeTimeline(existing.submittedAt, effectiveStatus),
      notes: note ?? existing.notes,
      lastUpdatedAt: now,
    };
  }
}
