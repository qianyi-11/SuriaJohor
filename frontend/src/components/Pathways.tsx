"use client";
// The three answers the problem statement asks for: which option suits me, is the money lined up, are the rules current?
import Link from "next/link";
import { useEffect, useState } from "react";

import { Badge, Card } from "@/components/ui";
import type { CheckStatus, Financing, PathOption, Pathways, PolicyUpdate } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { useI18n, type TKey } from "@/lib/i18n";
import { docText, serverText, whoText } from "@/lib/serverText";

const NAME: Record<PathOption["id"], TKey> = { buy: "po_buy", loan: "po_loan", lease: "po_lease", self_use: "po_self", green_tariff: "po_green" };
const STATE: Record<CheckStatus, { tone: "green" | "amber" | "red"; key: TKey; mark: string }> = {
  ok: { tone: "green", key: "po_ok", mark: "✓" }, todo: { tone: "amber", key: "po_todo", mark: "•" }, stop: { tone: "red", key: "po_stop", mark: "✕" },
};
const GOAL: Record<Pathways["goal"], TKey> = { save_most: "goal_save", no_upfront: "goal_upfront", green_fast: "goal_green" };

function Checks({ option }: { option: PathOption }) {
  const { lang } = useI18n();
  const order: CheckStatus[] = ["stop", "todo", "ok"];
  return (
    <ul className="mt-3 space-y-2.5 text-sm">
      {[...option.checks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map((c) => (
        <li key={c.id} className="flex gap-2.5">
          <span aria-hidden className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full text-xs font-bold ${c.status === "ok" ? "bg-emerald-100 text-emerald-800" : c.status === "todo" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"}`}>{STATE[c.status].mark}</span>
          <span>{serverText(c.text, lang)}{c.action && <span className="block text-slate-600">{c.who && <b>{whoText(c.who, lang)}: </b>}{serverText(c.action, lang)}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function Figures({ o }: { o: PathOption }) {
  const { t } = useI18n();
  const rows: [TKey, string][] = [
    ["opt_capex", rm(o.upfront_rm)],
    ["po_year1", rm(o.year1_rm)],
    ["po_lifetime", o.lifetime_rm == null ? "–" : `${rm(o.lifetime_rm)}${o.counted_years ? ` / ${o.counted_years} ${t("rep_years")}` : ""}`],
    ...(o.payback_years != null ? [["rep_payback", `${num(o.payback_years, 1)} ${t("rep_years")}`] as [TKey, string]] : []),
    ...(o.commit_years != null ? [["po_commit", `${o.commit_years} ${t("rep_years")}`] as [TKey, string]] : []),
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
      {rows.map(([k, v]) => <div key={k}><dt className="text-slate-500">{t(k)}</dt><dd className={`font-semibold tabular-nums ${v.startsWith("−") ? "text-red-700" : ""}`}>{v}</dd></div>)}
    </dl>
  );
}

export function PathwaysCard({ data }: { data: Pathways }) {
  const { t, lang } = useI18n();
  const best = data.options.find((o) => o.id === data.best_id);
  return (
    <section className="space-y-4">
      <Card className={best ? "border-emerald-400! bg-emerald-50!" : "border-red-200! bg-red-50!"}>
        <p className="text-sm text-slate-600">{t("po_for_goal")}: {t(GOAL[data.goal])}</p>
        <h2 className="mt-1 text-2xl font-semibold">{best ? t(NAME[best.id]) : t("po_none")}</h2>
        <p className="mt-1 text-slate-700">{serverText(data.why, lang)}</p>
        {best && <><Figures o={best} /><h3 className="mt-5 text-sm font-semibold">{t("po_before")}</h3><Checks option={best} /></>}
      </Card>
      <Card>
        <h2 className="font-semibold">{best ? t("po_others") : t("po_all")}</h2>
        <div className="mt-2 divide-y divide-slate-100">
          {data.options.filter((o) => o !== best).map((o) => (
            <details key={o.id} className="py-3">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <span className="font-medium">{t(NAME[o.id])}</span>
                <Badge tone={STATE[o.state].tone}>{t(STATE[o.state].key)}</Badge>
                <span className="ml-auto text-sm tabular-nums text-slate-600">{rm(o.upfront_rm)} {t("po_upfront_short")} · {rm(o.year1_rm)} {t("po_year1_short")}</span>
              </summary>
              <Figures o={o} /><Checks option={o} />
            </details>
          ))}
        </div>
      </Card>
    </section>
  );
}

export function FinancingCard({ data, reportId }: { data: Financing; reportId: string }) {
  const { t, lang } = useI18n();
  const key = `sj_docs_${reportId}`;
  const [have, setHave] = useState<string[]>([]);
  useEffect(() => {
    // Ticks are kept only in this browser, readable after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setHave(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { /* start empty */ }
  }, [key]);
  const toggle = (id: string) => {
    const next = have.includes(id) ? have.filter((x) => x !== id) : [...have, id];
    setHave(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* not saved */ }
  };
  return (
    <Card>
      <h2 className="font-semibold">{t("fi_title")}</h2>
      {data.ready && data.terms && (
        <>
          <p className="mt-1 text-sm text-slate-600">{data.self_funding_years ? `${t("fi_ok_a")} ${data.self_funding_years} ${t("fi_ok_b")}` : t("fi_not")}</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead className="text-left text-slate-500"><tr><th className="py-1.5 font-medium">{t("fi_length")}</th><th className="text-right font-medium">{t("opt_instal")}</th><th className="text-right font-medium">{t("opt_net")}</th><th className="text-right font-medium">{t("fi_cover")}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.terms.map((x) => (
                  <tr key={x.loan_years}><td className="py-2">{x.loan_years} {t("rep_years")}</td><td className="text-right">{rm(x.monthly_instalment_rm)}</td>
                    <td className={`text-right font-medium ${x.monthly_net_rm >= 0 ? "text-emerald-700" : "text-red-700"}`}>{rm(x.monthly_net_rm)}</td><td className="text-right">{num(x.cover_ratio, 2)}×</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">{rm(data.loan_rm)} @ {num(data.rate_pct, 1)}%. {t("fi_cover_note")}</p>
        </>
      )}
      <div className="mt-5 flex items-center justify-between"><h3 className="text-sm font-semibold">{t("fi_docs")}</h3><span className="text-sm tabular-nums text-slate-600">{have.length} / {data.documents.length}</span></div>
      <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(have.length / data.documents.length) * 100}%` }} /></div>
      <ul className="mt-3 space-y-1">
        {data.documents.map((d) => (
          <li key={d.id}><label className="flex min-h-9 items-center gap-2.5 text-sm"><input type="checkbox" checked={have.includes(d.id)} onChange={() => toggle(d.id)} className="h-4 w-4 accent-emerald-600" />{docText(d.id, d.name, lang)}</label></li>
        ))}
      </ul>
      {data.note && <p className="mt-2 text-xs text-slate-500">{serverText(data.note, lang)}</p>}
    </Card>
  );
}

export function PolicyNotice({ updates }: { updates: PolicyUpdate[] }) {
  const { t } = useI18n();
  if (!updates.length) return <p className="text-sm text-slate-600">✓ {t("pl_current")} <Link href="/policies" className="text-sky-700 underline">{t("nav_policies")}</Link></p>;
  return (
    <div role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-300">
      <b>{t("pl_changed")}</b>
      <ul className="mt-1 list-disc pl-5">{updates.map((u) => <li key={u.id}>{u.name}: {u.change}</li>)}</ul>
    </div>
  );
}
