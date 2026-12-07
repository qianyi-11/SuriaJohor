"use client";
import { useEffect, useState } from "react";

import { Card, LinkButton, Stat } from "@/components/ui";
import { api, type Dashboard } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export default function Home() {
  const { t } = useI18n();
  const [d, setD] = useState<Dashboard | null>(null);
  useEffect(() => { api.dashboard().then(setD).catch(() => setD(null)); }, []);

  const untapped = d?.parks.reduce((s, p) => s + p.untapped_mwp, 0) ?? null;
  const steps = [
    [t("how1_t"), t("how1_d")], [t("how2_t"), t("how2_d")], [t("how3_t"), t("how3_d")], [t("how4_t"), t("how4_d")],
  ];

  return (
    <div>
      <section className="bg-gradient-to-b from-slate-900 to-slate-800 text-white">
        <div className="mx-auto max-w-7xl px-4 py-20">
          <p className="text-sm font-medium text-amber-400">{t("hero_tag")}</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight md:text-5xl">{t("hero_title")}</h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">{t("hero_sub")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/map">{t("hero_cta")} →</LinkButton>
            <LinkButton href="/dashboard" variant="ghost">{t("hero_cta2")}</LinkButton>
          </div>
        </div>
      </section>

      <section className="mx-auto -mt-10 max-w-7xl px-4">
        <Card className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <Stat value={d ? num(d.funnel[0].count) : "…"} label={t("stat_roofs")} />
          <Stat value={untapped != null ? num(untapped, 1) : "…"} label={t("stat_mwp")} accent />
          <Stat value={d ? num(d.funnel[1].count) : "…"} label={t("stat_reports")} />
          <Stat value={d ? num(d.pipeline_mwp, 2) : "…"} label={t("stat_pipeline")} />
        </Card>
        <p className="mt-2 text-xs text-slate-500">{t("live_title")}</p>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-2xl font-semibold">{t("how_title")}</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          {steps.map(([title, desc]) => (
            <Card key={title}>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
