"use client";
import { useEffect, useState } from "react";

import { Badge, Card, ErrorBox, Spinner } from "@/components/ui";
import { api, type Installer } from "@/lib/api";
import { num } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";
import { serverText } from "@/lib/serverText";

export default function InstallersPage() {
  const { t, lang } = useI18n();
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
              <p className="mt-1 text-sm text-slate-600">{serverText(i.description, lang)}</p>
              <div className="mt-3 space-y-0.5 text-sm text-slate-500">
                <p>{fill(t("inst_office"), { d: i.district })}</p>
                {i.projects_completed > 0 && <p>{i.installed_kwp > 0
                  ? fill(t("inst_jobs_kwp"), { n: i.projects_completed, kwp: num(i.installed_kwp) })
                  : fill(t("inst_jobs"), { n: i.projects_completed })}</p>}
                {i.max_kwp < 100000 && <p>{fill(t("inst_size"), { min: num(i.min_kwp), max: num(i.max_kwp) })}</p>}
                {i.rating > 0 && <p>★ {i.rating.toFixed(1)}</p>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{t("inst_sources")}</p>
    </div>
  );
}
