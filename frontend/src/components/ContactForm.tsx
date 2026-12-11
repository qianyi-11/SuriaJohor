"use client";
import { useState } from "react";

import { Button, ErrorBox } from "@/components/ui";
import type { Contact } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** Name, phone and company, sent to one installer: for a quote request or to accept a group price. */
export function ContactForm({ ownCompany, label, onSend }: { ownCompany: string; label: string; onSend: (c: Contact) => Promise<void> }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState(ownCompany);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    setBusy(true); setErr(null);
    try {
      await onSend({ contact_name: name, contact_phone: phone, company });
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <div className="mt-3 grid gap-2 md:grid-cols-3">
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_name")} value={name} onChange={(e) => setName(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_company")} value={company} onChange={(e) => setCompany(e.target.value)} />
      {err && <div className="md:col-span-3"><ErrorBox message={err} /></div>}
      <Button className="md:col-span-3" onClick={send} disabled={busy || name.length < 2 || phone.length < 7}>{label}</Button>
    </div>
  );
}
