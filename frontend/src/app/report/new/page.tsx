"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { Badge, Button, Card, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, type Bill, type Building, type Profile, type TariffCode } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const TARIFFS: { code: TariffCode; label: string }[] = [
  { code: "LV_GENERAL", label: "Low Voltage General" },
  { code: "LV_TOU", label: "Low Voltage Time-of-Use" },
  { code: "MV_GENERAL", label: "Medium Voltage General" },
];
const PROFILES: { code: Profile; label: string }[] = [
  { code: "office_hours", label: "1 shift (Mon–Fri, 8am–6pm)" },
  { code: "two_shift", label: "2 shifts (Mon–Sat, 7am–11pm)" },
  { code: "continuous", label: "24/7 operation" },
];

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
      let billId = bill?.id ?? null;
      const edited = !bill || Math.round(bill.monthly_kwh) !== kwhNum || bill.tariff_code !== tariff;
      if (edited) {
        const manual = await api.createBill({ tariff_code: tariff, monthly_kwh: kwhNum, max_demand_kw: md ? Number(md) : null });
        billId = manual.id;
      }
      const r = await api.createReport({ building_id: buildingId, bill_id: billId, profile });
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
        {!building ? <Spinner label={t("loading")} /> : (
          <div className="grid grid-cols-3 gap-4">
            <Stat value={building.name ?? `${t("roof_unnamed")} #${building.id}`} label={t("roof_unnamed")} />
            <Stat value={`${num(building.footprint_m2)} m²`} label={t("roof_size")} />
            <Stat value={`${num(roof?.max_kwp)} kWp`} label={t("roof_capacity")} accent />
          </div>
        )}
      </Card>

      <Card className="space-y-5">
        <h2 className="font-semibold">{t("new_step_bill")}</h2>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center hover:border-amber-400">
          <span className="text-3xl">📄</span>
          <span className="text-sm font-medium">{t("bill_upload")}</span>
          <span className="text-xs text-slate-500">JPG · PNG · PDF · max 8 MB</span>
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
          {tariff === "MV_GENERAL" && (
            <label className="text-sm">
              <span className="text-slate-600">{t("bill_md")}</span>
              <input value={md} onChange={(e) => setMd(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
            </label>
          )}
          <label className="text-sm">
            <span className="text-slate-600">{t("bill_profile")}</span>
            <select value={profile} onChange={(e) => setProfile(e.target.value as Profile)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
              {PROFILES.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
            </select>
          </label>
        </div>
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
