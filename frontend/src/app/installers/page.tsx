"use client";
import { useEffect, useState } from "react";

import { Badge, Card, ErrorBox, Spinner } from "@/components/ui";
import { api, type Installer } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export default function InstallersPage() {
  const { t } = useI18n();
  const [list, setList] = useState<Installer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.installers().then(setList).catch((e) => setError(e.message)); }, []);
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("nav_installers")}</h1>
      {error && <ErrorBox message={error} />}
      {!list ? <Spinner label={t("loading")} /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((i) => (
            <Card key={i.id}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">{i.name}</h2>
                {i.seda_registered && <Badge tone="green">{t("seda_badge")}</Badge>}
                {i.is_sample && <Badge tone="amber">{t("sample_badge")}</Badge>}
              </div>
              <p className="mt-1 text-sm text-slate-600">{i.description}</p>
              <p className="mt-3 text-sm text-slate-500">
                ★ {i.rating.toFixed(1)} · {i.projects_completed} projects · {num(i.installed_kwp)} kWp · {num(i.min_kwp)}–{num(i.max_kwp)} kWp
              </p>
              <p className="text-sm text-slate-500">Serves: {i.service_districts.join(", ")}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
