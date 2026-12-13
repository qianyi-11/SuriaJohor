"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { MapsLink } from "@/components/MapsLink";
import { Badge, Button, Card, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, clearDraft, loadDraft, type Bill, type Building, type Goal, type LayoutInput, type Profile, type SiteAnswers, type TariffCode } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n, type TKey } from "@/lib/i18n";
import { kwpOf } from "@/lib/roof";

const TARIFFS: { code: TariffCode; label: string }[] = [
  { code: "LV_GENERAL", label: "Low Voltage General" },
  { code: "LV_TOU", label: "Low Voltage Time-of-Use" },
  { code: "MV_GENERAL", label: "Medium Voltage General" },
  { code: "MV_TOU", label: "Medium Voltage Time-of-Use" },
];
const PROFILES: { code: Profile; label: string }[] = [
  { code: "office_hours", label: "1 shift (Mon–Fri, 8am–6pm)" },
  { code: "two_shift", label: "2 shifts (Mon–Sat, 7am–11pm)" },
  { code: "continuous", label: "24/7 operation" },
];

const GOALS: { code: Goal; key: TKey }[] = [
  { code: "save_most", key: "goal_save" }, { code: "no_upfront", key: "goal_upfront" },
];  // "green_fast" is no longer offered: factory solar is sized to the factory's own use, not to fill the roof.
const NO_ANSWERS: SiteAnswers = {
  ownership: null, landlord_agrees: null, lease_years_left: null, multi_tenant: null, own_generator: null,
  existing_scheme: null, cash_budget_rm: null, goal: "save_most",
};

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T | null; options: { code: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset className="text-sm">
      <legend className="text-slate-600">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.code} type="button" aria-pressed={value === o.code} onClick={() => onChange(o.code)}
            className={`rounded-xl px-4 py-2.5 ring-1 ${value === o.code ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300 hover:bg-slate-50"}`}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

function NewReport() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const buildingId = Number(params.get("building"));
  const [building, setBuilding] = useState<Building | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tariff, setTariff] = useState<TariffCode>("LV_GENERAL");
  const [kwh, setKwh] = useState("");
  const [md, setMd] = useState("");
  const [profile, setProfile] = useState<Profile>("office_hours");
  const [company, setCompany] = useState("");
  const [site, setSite] = useState<SiteAnswers>(NO_ANSWERS);
  const [design, setDesign] = useState<LayoutInput | null>(null);
  const answer = (patch: Partial<SiteAnswers>) => setSite((s) => ({ ...s, ...patch }));

  useEffect(() => {
    // A design made on the 3D page waits in sessionStorage, readable only after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (buildingId) setDesign(loadDraft(buildingId));
  }, [buildingId]);

  useEffect(() => {
    if (!buildingId) return;
    api.building(buildingId).then(setBuilding).catch((e) => setError(e.message));
  }, [buildingId]);

  async function onFile(file: File) {
    setError(null); setReading(true);
    try {
      const b = await api.readBill(file);
      setBill(b);
      setTariff(b.tariff_code);
      setKwh(String(Math.round(b.monthly_kwh)));
      setMd(b.max_demand_kw ? String(b.max_demand_kw) : "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  async function generate() {
    setError(null); setBusy(true);
    try {
      const kwhNum = Number(kwh);
      if (!kwhNum || kwhNum <= 0) throw new Error("Enter your monthly kWh or upload a bill.");
      // Use the AI-read bill if the numbers weren't changed; otherwise save a manual bill.
      const mdNum = md ? Number(md) : null;
      const same = bill && Math.round(bill.monthly_kwh) === kwhNum && bill.tariff_code === tariff && (bill.max_demand_kw ?? null) === mdNum;
      const used = same ? bill : await api.createBill({ tariff_code: tariff, monthly_kwh: kwhNum, max_demand_kw: mdNum });
      const r = await api.createReport({ building_id: buildingId, bill_id: used.id, bill_token: used.access_token, profile, site, layout: design, company: company.trim() || null });
      clearDraft(buildingId);
      router.push(`/report/${r.public_id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (!buildingId) return <div className="p-8"><ErrorBox message="Pick a roof on the Solar Map first." /></div>;
  const roof = building?.roof;
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("new_title")}</h1>
      <Card>
        {!building ? <Spinner label={t("loading")} /> : (<>
          <div className="grid grid-cols-3 gap-4">
            <Stat value={building.name ?? `${t("roof_unnamed")} #${building.id}`} label={t("roof_unnamed")} />
            <Stat value={`${num(building.footprint_m2)} m²`} label={t("roof_size")} />
            <Stat value={`${num(roof?.max_kwp)} kWp`} label={t("roof_capacity")} accent />
          </div>
          <MapsLink building={building} className="mt-3 inline-block" />
        </>)}
      </Card>

      <Card className="space-y-5">
        <h2 className="font-semibold">{t("new_step_bill")}</h2>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center hover:border-amber-400">
          <span className="text-3xl">📄</span>
          <span className="text-sm font-medium">{t("bill_upload")}</span>
          <span className="text-xs text-slate-500">JPG · PNG · PDF · max 4 MB</span>
          <input type="file" accept="image/*,application/pdf" className="hidden" disabled={reading}
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        {reading && <Spinner label={t("bill_reading")} />}
        {bill && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={bill.method === "demo" ? "amber" : "green"}>{bill.method === "demo" ? t("bill_demo") : `✓ ${t("bill_read_ok")}`}</Badge>
            {bill.billing_period && <span className="text-slate-500">{bill.billing_period}</span>}
            {typeof bill.extracted.confidence === "string" && <span className="text-slate-500">· confidence: {bill.extracted.confidence}</span>}
          </div>
        )}
        <p className="text-center text-xs uppercase tracking-wide text-slate-400">{t("bill_or")}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-sm">
            <span className="text-slate-600">{t("bill_tariff")}</span>
            <select value={tariff} onChange={(e) => setTariff(e.target.value as TariffCode)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
              {TARIFFS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="text-slate-600">{t("bill_kwh")}</span>
            <input value={kwh} onChange={(e) => setKwh(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="e.g. 25000"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="text-slate-600">{t("bill_md")}</span>
            <input value={md} onChange={(e) => setMd(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
            <span className="mt-1 block text-xs text-slate-500">{t("bill_md_help")}</span>
          </label>
          <label className="text-sm">
            <span className="text-slate-600">{t("bill_profile")}</span>
            <select value={profile} onChange={(e) => setProfile(e.target.value as Profile)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
              {PROFILES.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
            </select>
          </label>
        </div>
      </Card>

      <Card className="space-y-5">
        <div><h2 className="font-semibold">{t("q_site")}</h2><p className="text-sm text-slate-500">{t("q_site_help")}</p></div>
        <label className="block text-sm"><span className="text-slate-600">{t("q_company_opt")}</span>
          <input value={company} maxLength={120} autoComplete="organization" onChange={(e) => setCompany(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          <span className="mt-1 block text-xs text-slate-500">{t("q_company_help")}</span></label>
        <Choice label={t("q_goal")} value={site.goal} options={GOALS.map((g) => ({ code: g.code, label: t(g.key) }))} onChange={(goal) => answer({ goal })} />
        <Choice label={t("q_owner")} value={site.ownership} onChange={(ownership) => answer({ ownership })}
          options={[{ code: "owner", label: t("q_owner_yes") }, { code: "tenant", label: t("q_owner_rent") }]} />
        {site.ownership === "tenant" && (
          <div className="grid gap-4 md:grid-cols-2">
            <Choice label={t("q_landlord")} value={site.landlord_agrees} onChange={(landlord_agrees) => answer({ landlord_agrees })}
              options={[{ code: "yes", label: t("yes") }, { code: "asking", label: t("q_asking") }, { code: "no", label: t("no") }]} />
            <label className="text-sm"><span className="text-slate-600">{t("q_lease")}</span>
              <input type="number" min={0} max={99} value={site.lease_years_left ?? ""} onChange={(e) => answer({ lease_years_left: e.target.value === "" ? null : Math.min(99, Math.max(0, Number(e.target.value))) })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
          </div>
        )}
        <label className="block text-sm md:w-1/2"><span className="text-slate-600">{t("q_budget")}</span>
          <input value={site.cash_budget_rm ?? ""} inputMode="numeric" placeholder={t("q_budget_hint")}
            onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, ""); answer({ cash_budget_rm: v ? Math.min(Number(v), 1e9) : null }); }}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
        <div className="space-y-2 text-sm">
          <p className="text-slate-600">{t("q_tick")}</p>
          {([["multi_tenant", "q_multi"], ["own_generator", "q_gen"], ["existing_scheme", "q_existing"]] as const).map(([k, key]) => (
            <label key={k} className="flex items-start gap-2.5"><input type="checkbox" checked={!!site[k]} onChange={(e) => answer({ [k]: e.target.checked })} className="mt-0.5 h-4 w-4 accent-amber-500" />{t(key)}</label>
          ))}
        </div>
        {design && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
            <span>{t("ds_using")}: <b>{num(kwpOf(design.panels, design.panel_watt), 1)} kWp</b>, {num(design.panels)} {t("roof_panels")}</span>
            <button type="button" className="underline" onClick={() => { clearDraft(buildingId); setDesign(null); }}>{t("ds_drop")}</button>
          </div>
        )}
        {error && <ErrorBox message={error} />}
        <Button onClick={generate} disabled={busy || reading || !building} className="w-full">
          {busy ? t("generating") : `${t("generate")} →`}
        </Button>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="p-8"><Spinner /></div>}><NewReport /></Suspense>;
}
