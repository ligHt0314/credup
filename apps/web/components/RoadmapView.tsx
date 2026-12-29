"use client";

import { useState } from "react";
import { Bell, CalendarClock, CheckCircle2, Info } from "lucide-react";
import type {
  ActionStatus,
  ActionWindow,
  ReminderRecord,
  RoadmapActionRecord,
} from "@credup/shared-types";
import { credupApi } from "@/lib/api";

interface RoadmapViewProps {
  actions: RoadmapActionRecord[];
  reminders: ReminderRecord[];
  onUpdateActionStatus: (actionId: string, status: ActionStatus) => Promise<void>;
  onReminderAdded: (reminder: ReminderRecord) => void;
}

const WINDOWS: Array<{ id: ActionWindow; step: string; label: string; subtitle: string }> = [
  { id: "FIRST_7_DAYS", step: "01", label: "First 7 Days", subtitle: "Verify report facts & urgent dues" },
  { id: "DAYS_8_30", step: "02", label: "Days 8–30", subtitle: "Execute chosen plans & due-date reminders" },
  { id: "DAYS_31_60", step: "03", label: "Days 31–60", subtitle: "Review progress & pending disputes" },
  { id: "DAYS_61_90", step: "04", label: "Days 61–90", subtitle: "Import refreshed report & recalibrate" },
];

const STATUS_BADGE: Record<ActionStatus, { label: string; cls: string }> = {
  RECOMMENDED: {
    label: "Recommended",
    cls: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
  },
  PLANNED: {
    label: "Planned",
    cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
  },
  USER_REPORTED_COMPLETED: {
    label: "User reported complete",
    cls: "bg-amber-50 text-amber-900 ring-1 ring-amber-300",
  },
  VERIFIED_COMPLETED: {
    label: "Verified complete",
    cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  },
};

function defaultReminderDate(): string {
  return new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
}

export function RoadmapView({
  actions,
  reminders,
  onUpdateActionStatus,
  onReminderAdded,
}: RoadmapViewProps) {
  const [remLabel, setRemLabel] = useState("");
  const [remDate, setRemDate] = useState<string>(defaultReminderDate);
  const [remNote, setRemNote] = useState("");
  const [savingRem, setSavingRem] = useState(false);

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remLabel.trim()) return;
    setSavingRem(true);
    try {
      const created = await credupApi.createReminder({
        label: remLabel.trim(),
        reminderDate: remDate,
        note: remNote.trim() || undefined,
      });
      onReminderAdded(created);
      setRemLabel("");
      setRemNote("");
    } finally {
      setSavingRem(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 text-xs text-slate-700 shadow-sm">
        <Info className="h-4 w-4 shrink-0 text-tealbrand-600 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Action status hierarchy:</strong>{" "}
          <span className="font-mono text-navy-800">
            RECOMMENDED → PLANNED → USER_REPORTED_COMPLETED → VERIFIED_COMPLETED
          </span>
          . A user-reported completion is tracked separately from an independently verified event. CredUp never guarantees score improvement within 30, 60, or 90 days.
        </p>
      </div>

      {/* 7/30/60/90 Timeline */}
      <div className="grid gap-5 lg:grid-cols-2">
        {WINDOWS.map((win) => {
          const items = actions.filter((a) => a.window === win.id);
          return (
            <section key={win.id} className="credup-card p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy-900 text-xs font-bold text-tealbrand-200 tabular-nums">
                    {win.step}
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-navy-900">{win.label}</h2>
                    <p className="text-xs text-slate-500">{win.subtitle}</p>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                  {items.length} task{items.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-500">
                    No tasks in this window for the current profile.
                  </p>
                ) : (
                  items.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2.5 transition-colors hover:bg-white"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                STATUS_BADGE[act.status].cls
                              }`}
                            >
                              {act.status === "VERIFIED_COMPLETED" && (
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              )}
                              {STATUS_BADGE[act.status].label}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 ring-1 ring-slate-200">
                              {act.priority}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-navy-900 leading-snug">
                            {act.title}
                          </h3>
                        </div>
                        {act.targetDate && (
                          <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200 tabular-nums">
                            Target: {act.targetDate}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{act.description}</p>
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`status-${act.id}`}
                          className="text-[11px] font-semibold text-slate-600"
                        >
                          Status:
                        </label>
                        <select
                          id={`status-${act.id}`}
                          value={act.status}
                          onChange={(e) =>
                            void onUpdateActionStatus(act.id, e.target.value as ActionStatus)
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-navy-900 shadow-sm focus:border-tealbrand-600 focus:outline-none focus:ring-2 focus:ring-tealbrand-500/20"
                        >
                          <option value="RECOMMENDED">Recommended</option>
                          <option value="PLANNED">Planned</option>
                          <option value="USER_REPORTED_COMPLETED">User reported complete</option>
                          <option value="VERIFIED_COMPLETED">
                            Verified complete (with evidence)
                          </option>
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* RBI Reporting Calendar Context (Rules.md §9) */}
      <section className="rounded-2xl border border-tealbrand-200/70 bg-gradient-to-r from-tealbrand-50/70 via-white to-white p-5 shadow-card space-y-2 text-xs text-slate-700">
        <h2 className="text-sm font-bold text-navy-900">
          Reporting Reference Dates Context (RBI CIC Amendment Directions, 2025)
        </h2>
        <p className="leading-relaxed">
          Effective 1 July 2026, credit institutions follow reporting reference dates on the{" "}
          <strong>9th, 16th, 23rd, and last day of each month</strong>. Incremental records for the three in-month dates are due within <strong>4 calendar days</strong>; the month-end full file is due by the <strong>5th day of the next month</strong>.
        </p>
        <p className="text-slate-600">
          These are regulatory reporting expectations for lenders—<strong>not</strong> guaranteed consumer score-refresh dates. Contractual payment due dates and issuer processing time always take priority.
        </p>
      </section>

      {/* In-App Payment Reminders */}
      <section className="credup-card p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-tealbrand-50 text-tealbrand-700">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-navy-900">In-App Payment Reminders</h2>
            <p className="text-xs text-slate-500">
              Informational only — does not initiate payments. Contractual due dates always take priority over bureau reporting dates.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddReminder} className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            type="text"
            aria-label="Reminder label"
            placeholder="e.g., IndusCrest minimum due"
            value={remLabel}
            onChange={(e) => setRemLabel(e.target.value)}
            required
            className="credup-input"
          />
          <input
            type="date"
            aria-label="Reminder date"
            value={remDate}
            onChange={(e) => setRemDate(e.target.value)}
            required
            className="credup-input tabular-nums"
          />
          <input
            type="text"
            aria-label="Optional reminder note"
            placeholder="Optional note"
            value={remNote}
            onChange={(e) => setRemNote(e.target.value)}
            className="credup-input"
          />
          <button type="submit" disabled={savingRem} className="credup-btn-navy">
            {savingRem ? "Saving..." : "Add Reminder"}
          </button>
        </form>

        {reminders.length > 0 && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {reminders.map((r) => (
              <div
                key={r.id}
                className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs"
              >
                <CalendarClock
                  className="h-4 w-4 shrink-0 text-tealbrand-600 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <div className="font-bold text-navy-900">{r.label}</div>
                  <div className="text-slate-600 tabular-nums mt-0.5">{r.reminderDate}</div>
                  {r.note && <div className="text-slate-500 mt-1">{r.note}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
