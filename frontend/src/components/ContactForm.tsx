"use client";
import { useState } from "react";

import { Button, ErrorBox } from "@/components/ui";
import type { Contact } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** Name, phone and company, sent to one installer: for a quote request or to accept a group price.
 * The button stays off until name and phone are filled in, and says why. */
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
  const nameOk = name.trim().length >= 2;
  const phoneOk = phone.replace(/\D/g, "").length >= 7;
  // Only nag about a field once the SME has started filling in the form.
  const started = name !== "" || phone !== "";
  const missing = started ? [!nameOk && t("q_need_name"), !phoneOk && t("q_need_phone")].filter(Boolean) : [];
  return (
    <div className="mt-3 grid gap-2 md:grid-cols-3">
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={120} placeholder={t("q_name")} value={name} onChange={(e) => setName(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder={t("q_phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={200} placeholder={t("q_company")} value={company} onChange={(e) => setCompany(e.target.value)} />
      {err && <div className="md:col-span-3"><ErrorBox message={err} /></div>}
      <Button className="md:col-span-3" onClick={send} disabled={busy || !nameOk || !phoneOk}>{label}</Button>
      {missing.length > 0 && <p className="text-sm text-amber-700 md:col-span-3" role="status">{missing.join(" ")}</p>}
    </div>
  );
}
