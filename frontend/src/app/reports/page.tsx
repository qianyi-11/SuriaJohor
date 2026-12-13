"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { reachedStep, STAGE_LABEL } from "@/components/ProjectTracker";
import { Card, LinkButton, Spinner } from "@/components/ui";
import { api, ApiError, PROJECT_STEPS, type Project, type Report } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";
import { forgetReport, myReports } from "@/lib/myReports";

type Row = { report: Report; projects: Project[] };

/** Every remembered report with its quote steps, fresh from the server. */
async function loadRows(): Promise<Row[]> {
  const got = await Promise.all(myReports().map(async (id) => {
    try {
      const [report, projects] = await Promise.all([api.report(id), api.projects(id)]);
      return { report, projects };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) forgetReport(id); // deleted on the server
      return null;
    }
  }));
  return got.filter((r): r is Row => r !== null);
}

/** One quote request: installer, the step it is on, and a small 8-part bar. */
function QuoteLine({ p }: { p: Project }) {
  const { t } = useI18n();
  const closed = p.status === "closed";
  const step = reachedStep(p.status, p.updates);
  const at = PROJECT_STEPS.indexOf(step);
  return (
    <li className={`py-2 ${closed ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-slate-800">{p.installer_name}</span>
        <span className="text-slate-600">
          {closed ? t("ps_closed") : <>{fill(t("mr_step"), { n: at + 1, of: PROJECT_STEPS.length })} · <b className="font-medium text-slate-800">{t(STAGE_LABEL[step])}</b></>}
        </span>
      </div>
      <div className="mt-1.5 grid grid-cols-8 gap-1" aria-hidden>
        {PROJECT_STEPS.map((s, i) => (
          <span key={s} className={`h-1.5 rounded-full ${i <= at && !closed ? "bg-emerald-500" : i <= at ? "bg-slate-400" : "bg-slate-200"}`} />
        ))}
      </div>
    </li>
  );
}

export default function MyReportsPage() {
  const { t, lang } = useI18n();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const load = () => { loadRows().then(setRows); };
    load();
    // Fresh steps whenever the SME comes back to this tab.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);

  const locale = lang === "zh" ? "zh-CN" : lang === "ms" ? "ms-MY" : "en-GB";
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">{t("mr_title")}</h1>
        <p className="mt-1 text-sm text-slate-600">{t("mr_intro")}</p>
      </div>

      {rows === null && <Spinner label={t("loading")} />}

      {rows?.length === 0 && (
        <Card className="text-center">
          <p className="text-slate-600">{t("mr_empty")}</p>
          <LinkButton href="/map" className="mt-4">{t("mr_go_map")}</LinkButton>
        </Card>
      )}

      {rows?.map(({ report, projects }) => (
        <Card key={report.public_id} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-slate-500">
                {report.building.name ?? `${t("roof_unnamed")} #${report.building.id}`} · {fill(t("mr_made"), { date: date(report.created_at) })}
              </p>
              {report.inputs.company && <p className="font-semibold break-words">{report.inputs.company}</p>}
              <p className="text-sm text-slate-700">
                <b>{num(report.recommended_kwp, 0)} kWp</b> · {fill(t("mr_saving"), { rm: rm(report.annual_saving_rm) })}
              </p>
            </div>
            <div className="flex items-center gap-3 print:hidden">
              <button onClick={() => { forgetReport(report.public_id); setRows((rs) => rs?.filter((r) => r.report.public_id !== report.public_id) ?? null); }}
                className="text-xs text-slate-400 hover:text-slate-700">{t("mr_remove")}</button>
              <LinkButton href={`/report/${report.public_id}#track`}>{t("mr_open")}</LinkButton>
            </div>
          </div>
          <div className="border-t border-slate-100 pt-2">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("mr_quotes")}</p>
            {projects.length === 0
              ? <p className="py-2 text-sm text-slate-500">{t("mr_no_quotes")} <Link href={`/report/${report.public_id}`} className="text-emerald-700 underline">{t("mr_ask")}</Link></p>
              : <ul className="divide-y divide-slate-100">{projects.map((p) => <QuoteLine key={p.id} p={p} />)}</ul>}
          </div>
        </Card>
      ))}
    </div>
  );
}
