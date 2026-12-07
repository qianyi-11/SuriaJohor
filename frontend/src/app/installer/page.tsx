"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Badge, Card, ErrorBox, LinkButton, Spinner } from "@/components/ui";
import { api, type Lead, type QuoteStatus } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

const STATUSES: QuoteStatus[] = ["new", "contacted", "quoted", "won", "lost"];
const TONE: Record<QuoteStatus, "slate" | "blue" | "amber" | "green"> = { new: "blue", contacted: "slate", quoted: "amber", won: "green", lost: "slate" };

export default function InstallerLeads() {
  const { t } = useI18n();
  const { user, ready } = useAuth();
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role === "installer") api.leads().then(setLeads).catch((e) => setError(e.message));
  }, [user]);

  async function setStatus(id: number, status: QuoteStatus) {
    try {
      const updated = await api.updateLead(id, status);
      setLeads((ls) => ls?.map((l) => (l.id === id ? { ...l, status: updated.status } : l)) ?? null);
    } catch (e) { setError((e as Error).message); }
  }

  if (!ready) return <div className="p-8"><Spinner /></div>;
  if (user?.role !== "installer") {
    return <div className="mx-auto max-w-md p-10 text-center"><p className="mb-4 text-slate-600">Installer login required.</p><LinkButton href="/login">{t("nav_login")}</LinkButton></div>;
  }
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("leads_title")}</h1>
      {error && <ErrorBox message={error} />}
      {!leads ? <Spinner label={t("loading")} /> : leads.length === 0 ? <p className="text-slate-500">{t("leads_empty")}</p> : (
        <div className="space-y-3">
          {leads.map((l) => (
            <Card key={l.id} className="flex flex-wrap items-center gap-4">
              <div className="min-w-[220px] flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{l.company ?? l.contact_name}</span>
                  <Badge tone={TONE[l.status]}>{l.status}</Badge>
                </div>
                <p className="text-sm text-slate-500">{l.building_name ?? "Factory roof"} · {l.park_name} · {l.contact_name} · {l.contact_phone}</p>
              </div>
              <div className="text-sm">
                <div className="font-semibold">{num(l.recommended_kwp, 0)} kWp</div>
                <div className="text-slate-500">{rm(l.annual_saving_rm)}/yr</div>
              </div>
              <select value={l.status} onChange={(e) => setStatus(l.id, e.target.value as QuoteStatus)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <Link href={`/report/${l.report_public_id}`} className="text-sm text-sky-700 underline">Report</Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
