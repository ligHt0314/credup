"use client";

import { useState } from "react";
import { Check, Clock, Copy, FileEdit, Save, Scale, Send } from "lucide-react";
import type {
  CreditFindingRecord,
  CreditReportRecord,
  DisputeRecord,
  DisputeStatus,
  InstitutionType,
} from "@credup/shared-types";
import { credupApi } from "@/lib/api";

interface DisputesViewProps {
  report: CreditReportRecord;
  disputes: DisputeRecord[];
  prefillFinding: CreditFindingRecord | null;
  onClearPrefill: () => void;
  onDisputesChange: (updated: DisputeRecord[]) => void;
}

export function DisputesView({
  report,
  disputes,
  prefillFinding,
  onClearPrefill,
  onDisputesChange,
}: DisputesViewProps) {
  const [accountId, setAccountId] = useState<string>(prefillFinding?.accountId ?? "");
  const [issueCategory, setIssueCategory] = useState<string>(
    prefillFinding?.title ?? "Possible duplicate tradeline / status mismatch"
  );
  const [institutionType, setInstitutionType] = useState<InstitutionType>("CI");
  const [explanation, setExplanation] = useState<string>(prefillFinding?.explanation ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable draft text overrides keyed by dispute ID
  const [editedDrafts, setEditedDrafts] = useState<Record<string, string>>({});
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Manual submission form state per draft
  const [recordDraftId, setRecordDraftId] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string>(new Date().toISOString().slice(0, 10));
  const [ackRef, setAckRef] = useState<string>("");

  const handleGenerateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const draft = await credupApi.createDisputeDraft({
        findingId: prefillFinding?.id ?? null,
        accountId: accountId || null,
        issueCategory,
        institutionType,
        userExplanation: explanation,
      });
      onDisputesChange([draft, ...disputes]);
      onClearPrefill();
      setExplanation("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate dispute draft.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDraftText = async (dsp: DisputeRecord) => {
    const nextText = (editedDrafts[dsp.id] ?? dsp.draftText).trim();
    if (nextText.length < 20) {
      setError("Draft text must be at least 20 characters.");
      return;
    }
    setError(null);
    setSavingDraftId(dsp.id);
    try {
      const updated = await credupApi.updateDisputeDraft(dsp.id, nextText);
      onDisputesChange(disputes.map((d) => (d.id === updated.id ? updated : d)));
      setSavedNoticeId(dsp.id);
      setTimeout(() => setSavedNoticeId((cur) => (cur === dsp.id ? null : cur)), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save draft edits.");
    } finally {
      setSavingDraftId(null);
    }
  };

  const handleCopyDraft = async (dsp: DisputeRecord) => {
    const text = editedDrafts[dsp.id] ?? dsp.draftText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(dsp.id);
      setTimeout(() => setCopiedId((cur) => (cur === dsp.id ? null : cur)), 2000);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS contexts
    }
  };

  const handleRecordSubmission = async (draft: DisputeRecord) => {
    if (!ackRef.trim()) {
      setError(
        "Enter a valid acknowledgement or ticket reference number to start the 30-day timer."
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const updated = await credupApi.recordDisputeSubmission({
        draftId: draft.id,
        institutionType: draft.institutionType,
        draftText: editedDrafts[draft.id] ?? draft.draftText,
        submittedAt,
        acknowledgementReference: ackRef.trim(),
      });
      onDisputesChange(disputes.map((d) => (d.id === updated.id ? updated : d)));
      setRecordDraftId(null);
      setAckRef("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record submission.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (disputeId: string, status: DisputeStatus) => {
    setError(null);
    try {
      const updated = await credupApi.updateDisputeStatus(disputeId, { status });
      onDisputesChange(disputes.map((d) => (d.id === updated.id ? updated : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Regulatory Context Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-xs text-slate-700 shadow-sm">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
          <Scale className="h-4 w-4" aria-hidden="true" />
        </div>
        <p className="leading-relaxed">
          <strong>RBI dispute process guidance:</strong> Overall resolution window is{" "}
          <strong>30 calendar days</strong> (21 days Credit Institution + 9 days CIC). A draft does{" "}
          <strong>not</strong> start the clock — the timer begins only after you record an actual submission date and acknowledgement reference. CredUp never submits complaints automatically or determines entitlement to ₹100/day delay compensation.
        </p>
      </div>

      {/* Draft Generator Form */}
      <form onSubmit={handleGenerateDraft} className="credup-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-navy-900">
            <FileEdit className="h-4 w-4 text-tealbrand-600" aria-hidden="true" />
            Generate Editable Dispute Draft
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            Drafts are not filed automatically
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="dsp-account" className="block text-xs font-semibold text-slate-700">
              Account in question
            </label>
            <select
              id="dsp-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="credup-input mt-1.5 w-full"
            >
              <option value="">General / Report-level</option>
              {report.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.lenderLabel} ({a.maskedAccountReference})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dsp-category" className="block text-xs font-semibold text-slate-700">
              Issue category
            </label>
            <input
              id="dsp-category"
              type="text"
              value={issueCategory}
              onChange={(e) => setIssueCategory(e.target.value)}
              required
              minLength={2}
              className="credup-input mt-1.5 w-full"
            />
          </div>
          <div>
            <label htmlFor="dsp-inst" className="block text-xs font-semibold text-slate-700">
              Target entity
            </label>
            <select
              id="dsp-inst"
              value={institutionType}
              onChange={(e) => setInstitutionType(e.target.value as InstitutionType)}
              className="credup-input mt-1.5 w-full"
            >
              <option value="CI">Credit Institution (Lender) — 21d stage</option>
              <option value="CIC">Credit Information Company (Bureau) — 9d stage</option>
              <option value="UNKNOWN">Not sure yet</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="dsp-explanation" className="block text-xs font-semibold text-slate-700">
            Your factual explanation (minimum 10 characters)
          </label>
          <textarea
            id="dsp-explanation"
            rows={3}
            required
            minLength={10}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Describe what appears in the report and what your supporting statements show..."
            className="credup-input mt-1.5 w-full"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
          >
            {error}
          </div>
        )}

        <button type="submit" disabled={submitting} className="credup-btn-navy">
          {submitting ? "Generating..." : "Create Draft (Does Not Submit)"}
        </button>
      </form>

      {/* Dispute Records */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-navy-900">
          Dispute Drafts & Tracked Complaints ({disputes.length})
        </h2>

        {disputes.length === 0 ? (
          <div className="credup-card border-dashed p-8 text-center text-sm text-slate-600">
            No dispute drafts or filed complaints yet. Use the form above or click &ldquo;Draft Dispute&rdquo; on any Credit X-Ray anomaly.
          </div>
        ) : (
          disputes.map((dsp) => {
            const currentDraftText = editedDrafts[dsp.id] ?? dsp.draftText;
            const elapsedPct =
              dsp.timeline.timerStarted && dsp.timeline.elapsedCalendarDays !== null
                ? Math.min(100, Math.round((dsp.timeline.elapsedCalendarDays / 30) * 100))
                : 0;
            return (
              <article key={dsp.id} className="credup-card p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          dsp.status === "DRAFT"
                            ? "bg-slate-100 text-slate-700 ring-1 ring-slate-200"
                            : dsp.timeline.isPotentiallyDelayed
                            ? "bg-rose-50 text-rose-800 ring-1 ring-rose-300"
                            : dsp.status === "RESOLVED"
                            ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                            : "bg-sky-50 text-sky-800 ring-1 ring-sky-200"
                        }`}
                      >
                        {dsp.status}
                      </span>
                      <span className="text-xs font-mono text-slate-400">{dsp.id}</span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-navy-900">{dsp.issueCategory}</h3>
                  </div>

                  {dsp.status !== "DRAFT" && (
                    <div className="flex items-center gap-2">
                      <label htmlFor={`dsp-status-${dsp.id}`} className="text-xs text-slate-600">
                        Status:
                      </label>
                      <select
                        id={`dsp-status-${dsp.id}`}
                        value={dsp.status}
                        onChange={(e) =>
                          void handleStatusUpdate(dsp.id, e.target.value as DisputeStatus)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-navy-900"
                      >
                        <option value="SUBMITTED">Submitted</option>
                        <option value="ACKNOWLEDGED">Acknowledged</option>
                        <option value="IN_REVIEW">In review</option>
                        <option value="RESOLVED">Resolved</option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Regulatory Timer Box */}
                <div
                  className={`rounded-xl border p-4 text-xs space-y-2 ${
                    !dsp.timeline.timerStarted
                      ? "border-slate-200 bg-slate-50/80 text-slate-700"
                      : dsp.timeline.isPotentiallyDelayed
                      ? "border-rose-300 bg-rose-50/90 text-rose-900"
                      : "border-tealbrand-200 bg-tealbrand-50/70 text-tealbrand-900"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <Clock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="flex-1">
                      {dsp.timeline.timerStarted ? (
                        <div className="font-bold tabular-nums">
                          Elapsed: {dsp.timeline.elapsedCalendarDays} / 30 calendar days ·{" "}
                          {dsp.timeline.isPotentiallyDelayed
                            ? "Potentially delayed (>30 days)"
                            : `${dsp.timeline.daysRemaining} days remaining`}{" "}
                          · Ref: <span className="font-mono">{dsp.acknowledgementReference}</span>
                        </div>
                      ) : (
                        <div className="font-bold">Timer paused — draft only</div>
                      )}
                      <p className="mt-1 leading-relaxed">{dsp.timeline.guidanceNote}</p>
                    </div>
                  </div>
                  {dsp.timeline.timerStarted && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                      <div
                        className={`h-full rounded-full ${
                          dsp.timeline.isPotentiallyDelayed ? "bg-rose-600" : "bg-tealbrand-600"
                        }`}
                        style={{ width: `${elapsedPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Editable draft preview */}
                <details
                  open={dsp.status === "DRAFT"}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4"
                >
                  <summary className="cursor-pointer text-xs font-bold text-navy-900">
                    {dsp.status === "DRAFT"
                      ? "Edit draft text & review evidence checklist"
                      : "View submitted draft text & evidence checklist"}
                  </summary>
                  <div className="mt-3 space-y-2.5">
                    {dsp.status === "DRAFT" ? (
                      <>
                        <label htmlFor={`draft-edit-${dsp.id}`} className="sr-only">
                          Editable dispute draft text
                        </label>
                        <textarea
                          id={`draft-edit-${dsp.id}`}
                          rows={8}
                          value={currentDraftText}
                          onChange={(e) =>
                            setEditedDrafts((prev) => ({ ...prev, [dsp.id]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 focus:border-tealbrand-600 focus:outline-none focus:ring-2 focus:ring-tealbrand-500/20"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={savingDraftId === dsp.id}
                            onClick={() => void handleSaveDraftText(dsp)}
                            className="credup-btn-navy px-3 py-1.5 text-xs"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            {savingDraftId === dsp.id ? "Saving..." : "Save Draft Edits"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyDraft(dsp)}
                            className="credup-btn-ghost"
                          >
                            {copiedId === dsp.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy Draft
                              </>
                            )}
                          </button>
                          {savedNoticeId === dsp.id && (
                            <span className="text-xs font-medium text-emerald-700">
                              Draft changes saved.
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800">
                          {dsp.draftText}
                        </pre>
                        <button
                          type="button"
                          onClick={() => void handleCopyDraft(dsp)}
                          className="credup-btn-ghost"
                        >
                          {copiedId === dsp.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy Text
                            </>
                          )}
                        </button>
                      </>
                    )}
                    <ul className="mt-2 list-disc pl-5 text-xs text-slate-700 space-y-1">
                      {dsp.evidenceChecklist.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </details>

                {/* Record Manual Submission for Draft */}
                {dsp.status === "DRAFT" && (
                  <div className="border-t border-slate-100 pt-3.5">
                    {recordDraftId === dsp.id ? (
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <label
                            htmlFor={`sub-date-${dsp.id}`}
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Actual submission date
                          </label>
                          <input
                            id={`sub-date-${dsp.id}`}
                            type="date"
                            value={submittedAt}
                            onChange={(e) => setSubmittedAt(e.target.value)}
                            className="credup-input mt-1 py-1.5 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`sub-ack-${dsp.id}`}
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Acknowledgement / ref number
                          </label>
                          <input
                            id={`sub-ack-${dsp.id}`}
                            type="text"
                            placeholder="e.g., ACK-DEMO-2026-104"
                            value={ackRef}
                            onChange={(e) => setAckRef(e.target.value)}
                            className="credup-input mt-1 py-1.5 text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRecordSubmission(dsp)}
                          disabled={submitting}
                          className="credup-btn-primary py-2 text-xs"
                        >
                          Confirm Submission & Start Timer
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecordDraftId(null)}
                          className="text-xs font-medium text-slate-500 hover:text-navy-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRecordDraftId(dsp.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-tealbrand-600/60 bg-tealbrand-50/70 px-3.5 py-2 text-xs font-semibold text-tealbrand-800 transition-colors hover:bg-tealbrand-100/70"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Record Manual Submission (Start 30-Day Timer)
                      </button>
                    )}
                  </div>
                )}

                {/* Status History */}
                <div className="border-t border-slate-100 pt-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Status History
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {dsp.statusHistory.map((h, i) => (
                      <li key={i} className="tabular-nums">
                        <strong className="text-navy-900">{h.status}</strong> (
                        {h.timestamp.slice(0, 10)}) — {h.note}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
