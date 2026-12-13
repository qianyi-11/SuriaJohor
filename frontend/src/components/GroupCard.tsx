"use client";
import { useEffect, useState } from "react";

import { ContactForm } from "@/components/ContactForm";
import { Badge, Button, Card, ErrorBox } from "@/components/ui";
import { api, type Group } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";

const size = (kwp: number) => (kwp >= 1000 ? `${num(kwp / 1000, 2)} MWp` : `${num(kwp, 0)} kWp`);

/** Park group buying on the SME's report: join the park's group, see one price per installer, accept one. */
export function GroupCard({ reportId, ownCompany, onAccepted }: { reportId: string; ownCompany: string; onAccepted: () => void }) {
  const { t } = useI18n();
  const [g, setG] = useState<Group | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api.group(reportId).then(setG).catch(() => setG(null)); }, [reportId]);
  if (!g) return null;

  async function join() {
    setBusy(true); setError(null);
    try { setG(await api.joinGroup(reportId)); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const cheaper = g.with_me_rm_per_kwp < g.alone_rm_per_kwp;

  return (
    <Card className="ring-2 ring-amber-200 print:hidden">
      <h2 className="font-semibold">🤝 {fill(t("gb_title"), { park: g.park_name })}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("gb_intro")}</p>

      <dl className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div><dt className="text-xs text-slate-500">{t("gb_members")}</dt><dd className="text-xl font-semibold tabular-nums">{num(g.members)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("gb_together")}</dt><dd className="text-xl font-semibold tabular-nums">{size(g.total_kwp)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("gb_alone")}</dt><dd className="text-xl font-semibold tabular-nums">{rm(g.alone_rm_per_kwp)}<span className="text-sm font-normal">/kWp</span></dd></div>
        <div><dt className="text-xs text-slate-500">{t("gb_band")}</dt><dd className={`text-xl font-semibold tabular-nums ${cheaper ? "text-emerald-600" : ""}`}>{rm(g.with_me_rm_per_kwp)}<span className="text-sm font-normal">/kWp</span></dd></div>
      </dl>

      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      <div className="mt-4">
        {g.joined
          ? <p className="text-sm font-medium text-emerald-700">{t("gb_joined")}</p>
          : <Button onClick={join} disabled={busy}>{t("gb_join")}</Button>}
      </div>

      <h3 className="mt-5 text-sm font-semibold">{t("gb_offers")}</h3>
      {g.offers.length === 0 ? <p className="mt-1 text-sm text-slate-500">{t("gb_wait")}</p> : (
        <div className="mt-2 divide-y divide-slate-100">
          {g.offers.map((o) => (
            <div key={o.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{o.installer_name}</span>
                {o.seda_registered && <Badge tone="green">{t("seda_badge")}</Badge>}
                {o.is_sample && <Badge tone="amber">{t("sample_badge")}</Badge>}
                <span className="text-sm text-slate-500">★ {o.rating.toFixed(1)}</span>
                <span className="ml-auto text-lg font-semibold tabular-nums">{rm(o.rm_per_kwp)}/kWp</span>
              </div>
              {o.below_pct > 0 && <p className="text-sm font-medium text-emerald-700">{fill(t("gb_below"), { pct: num(o.below_pct, 0) })}</p>}
              {o.note && <p className="text-sm text-slate-600">{o.note}</p>}
              {g.accepted_offer_id === o.id ? (
                <p className="mt-2 text-sm font-medium text-emerald-700">{t("gb_accepted")}</p>
              ) : g.accepted_offer_id != null ? null : !g.joined ? (
                <p className="mt-2 text-xs text-slate-500">{t("gb_join_first")}</p>
              ) : open === o.id ? (
                <ContactForm ownCompany={ownCompany} label={t("gb_accept")} onSend={async (c) => {
                  await api.acceptGroupOffer(reportId, o.id, c);
                  setG({ ...g, accepted_offer_id: o.id });
                  setOpen(null);
                  onAccepted();
                }} />
              ) : (
                <Button variant="ghost" className="mt-2" onClick={() => setOpen(o.id)}>{t("gb_accept")}</Button>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500">
        {g.sample_members > 0 && `${fill(t("gb_samples"), { n: g.sample_members })} `}{t("gb_estimate")}
      </p>
    </Card>
  );
}
