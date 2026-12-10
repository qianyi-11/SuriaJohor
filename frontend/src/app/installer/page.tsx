"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { nextStep, ProjectTracker, reachedStep, STAGE_LABEL } from "@/components/ProjectTracker";
import { Badge, Button, Card, ErrorBox, LinkButton, Spinner } from "@/components/ui";
import { api, type Lead, type ProjectStage } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { fill, useI18n } from "@/lib/i18n";

/** One project: who it is for, the tracker the customer also sees, and the button to move it on. */
function LeadCard({ lead, onMove }: { lead: Lead; onMove: (stage: ProjectStage, note: string) => Promise<boolean> }) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const closed = lead.status === "closed";
  const next = closed ? null : nextStep(reachedStep(lead.status, lead.updates));
  async function move(stage: ProjectStage) {
    setBusy(true);
    if (await onMove(stage, note)) setNote("");
    setBusy(false);
  }
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-[220px] flex-1">
          <div className="flex items-center gap-2">
            <span className="font-medium">{lead.company ?? lead.contact_name}</span>
            <Badge tone={closed ? "slate" : lead.status === "switched_on" ? "green" : "blue"}>{t(STAGE_LABEL[lead.status])}</Badge>
          </div>
          <p className="text-sm text-slate-500">{lead.building_name ?? "Factory roof"} · {lead.park_name} · {lead.contact_name} · {lead.contact_phone}</p>
        </div>
        <div className="text-sm">
          <div className="font-semibold">{num(lead.recommended_kwp, 0)} kWp</div>
          <div className="text-slate-500">{rm(lead.annual_saving_rm)}/yr</div>
        </div>
        <Link href={`/report/${lead.report_public_id}`} className="text-sm text-sky-700 underline">Report</Link>
      </div>
      <ProjectTracker status={lead.status} updates={lead.updates} />
      {lead.status !== "switched_on" && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          {next && <>
            <input className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={300}
              placeholder={t("pt_note")} value={note} onChange={(e) => setNote(e.target.value)} />
            <Button disabled={busy} onClick={() => move(next)}>{fill(t("pt_next"), { step: t(STAGE_LABEL[next]) })}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => move("closed")}>{t("pt_close")}</Button>
          </>}
          {closed && <Button variant="ghost" disabled={busy} onClick={() => move(reachedStep(lead.status, lead.updates))}>{t("pt_reopen")}</Button>}
        </div>
      )}
    </Card>
  );
}

export default function InstallerLeads() {
  const { t } = useI18n();
  const { user, ready } = useAuth();
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role === "installer") api.leads().then(setLeads).catch((e) => setError(e.message));
  }, [user]);

  async function move(id: number, stage: ProjectStage, note: string) {
    try {
      const updated = await api.moveProject(id, stage, note);
      setLeads((ls) => ls?.map((l) => (l.id === id ? { ...l, status: updated.status, updates: updated.updates } : l)) ?? null);
      setError(null);
      return true;
    } catch (e) { setError((e as Error).message); return false; }
  }

  if (!ready) return <div className="p-8"><Spinner /></div>;
  if (user?.role !== "installer") {
    return <div className="mx-auto max-w-md p-10 text-center"><p className="mb-4 text-slate-600">Installer login required.</p><LinkButton href="/login">{t("nav_login")}</LinkButton></div>;
  }
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">{t("leads_title")}</h1>
        <p className="mt-1 text-slate-600">{t("leads_intro")}</p>
      </div>
      {error && <ErrorBox message={error} />}
      {!leads ? <Spinner label={t("loading")} /> : leads.length === 0 ? <p className="text-slate-500">{t("leads_empty")}</p> : (
        <div className="space-y-3">
          {leads.map((l) => <LeadCard key={l.id} lead={l} onMove={(stage, note) => move(l.id, stage, note)} />)}
        </div>
      )}
    </div>
  );
}
