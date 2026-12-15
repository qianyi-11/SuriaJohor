"use client";
import { PROJECT_STEPS, type ProjectStage, type ProjectStep, type ProjectUpdate } from "@/lib/api";
import { useI18n, type Lang, type TKey } from "@/lib/i18n";
import { localeOf, serverText } from "@/lib/serverText";

export const STAGE_LABEL: Record<ProjectStage, TKey> = {
  requested: "ps_requested", site_survey: "ps_site_survey", proposal: "ps_proposal", signed: "ps_signed",
  atap_submitted: "ps_atap_submitted", atap_approved: "ps_atap_approved", installing: "ps_installing",
  switched_on: "ps_switched_on", closed: "ps_closed",
};

/** The step the project is on, or for a closed project the step it stopped at. */
export function reachedStep(status: ProjectStage, updates: ProjectUpdate[]): ProjectStep {
  if (status !== "closed") return status;
  const open = [...updates].reverse().find((u) => u.stage !== "closed");
  return (open?.stage as ProjectStep | undefined) ?? "requested";
}

export const nextStep = (s: ProjectStep): ProjectStep | null => PROJECT_STEPS[PROJECT_STEPS.indexOf(s) + 1] ?? null;

const dayIn = (lang: Lang) => (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });

/** Parcel-tracking style timeline: done steps in green with their date, the current step ringed, the rest grey. */
export function ProjectTracker({ status, updates }: { status: ProjectStage; updates: ProjectUpdate[] }) {
  const { t, lang } = useI18n();
  const day = dayIn(lang);
  const closed = status === "closed";
  const at = PROJECT_STEPS.indexOf(reachedStep(status, updates));
  const when = (s: ProjectStep) => [...updates].reverse().find((u) => u.stage === s)?.created_at;
  const notes = updates.filter((u) => u.note).slice(-3).reverse();
  return (
    <div className={closed ? "opacity-60" : ""}>
      <ol className="grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-4 lg:grid-cols-8">
        {PROJECT_STEPS.map((s, i) => {
          const done = i < at || (i === at && s === "switched_on");
          const now = i === at && !done && !closed;
          const date = i <= at ? when(s) : undefined;
          return (
            <li key={s} className="flex items-start gap-2 lg:flex-col lg:items-center lg:text-center" aria-current={now ? "step" : undefined}>
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                done ? "bg-emerald-500 text-white" : now ? "bg-white text-emerald-700 ring-2 ring-emerald-500" : i === at ? "bg-slate-300 text-white" : "bg-slate-100 text-slate-400"}`}>
                {done ? "✓" : i + 1}
              </span>
              <span>
                <span className={`block text-xs leading-tight ${i <= at ? "font-medium text-slate-800" : "text-slate-400"}`}>{t(STAGE_LABEL[s])}</span>
                {date && <span className="block text-[11px] text-slate-500">{day(date)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {closed && <p className="mt-3 text-sm font-medium text-slate-600">{t("ps_closed")}</p>}
      {status === "switched_on" && <p className="mt-3 text-sm font-medium text-emerald-700">{t("pt_done")}</p>}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
          {notes.map((u) => (
            <li key={`${u.stage}-${u.created_at}`}><span className="text-slate-400">{day(u.created_at)} · {t(STAGE_LABEL[u.stage])}:</span> {serverText(u.note, lang)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
