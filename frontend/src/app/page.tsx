"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Card, LinkButton, Stat } from "@/components/ui";
import { api, type Dashboard } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export default function Home() {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [d, setD] = useState<Dashboard | null>(null);
  useEffect(() => { api.dashboard().then(setD).catch(() => setD(null)); }, []);

  const untapped = d?.parks.reduce((s, p) => s + p.untapped_mwp, 0) ?? null;
  const find = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length >= 2) router.push(`/map?q=${encodeURIComponent(q.trim())}`);
  };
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
          <form onSubmit={find} role="search" className="mt-8 max-w-2xl rounded-2xl bg-white/10 p-3 ring-1 ring-white/20">
            <label htmlFor="home-search" className="block px-1 pb-2 text-sm font-medium text-amber-300">{t("home_search_t")}</label>
            <div className="flex gap-2">
              <input id="home-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")}
                className="min-w-0 flex-1 rounded-xl bg-white px-4 py-3 text-slate-900 placeholder:text-slate-400" />
              <button type="submit" disabled={q.trim().length < 2}
                className="rounded-xl bg-amber-500 px-5 py-3 font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-60">{t("search_go")}</button>
            </div>
            <p className="px-1 pt-2 text-xs text-slate-300">{t("search_help")}</p>
          </form>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href="/map">{t("hero_cta")} →</LinkButton>
            <LinkButton href="/dashboard" variant="ghost">{t("hero_cta2")}</LinkButton>
          </div>
        </div>
      </section>

      <section className="mx-auto -mt-10 max-w-7xl px-4">
        <Card className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <Stat value={d ? num(d.steps[0].count) : "…"} label={t("stat_roofs")} />
          <Stat value={untapped != null ? num(untapped, 1) : "…"} label={t("stat_mwp")} accent />
          <Stat value={d ? num(d.steps[1].count) : "…"} label={t("stat_reports")} />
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
