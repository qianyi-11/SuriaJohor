"use client";
import { useEffect, useState } from "react";

import { Badge, Card, ErrorBox, Spinner } from "@/components/ui";
import { api, type Policy } from "@/lib/api";
import { useI18n, type TKey } from "@/lib/i18n";

const TRUST: Record<Policy["confidence"], { tone: "green" | "blue" | "amber"; key: TKey }> = {
  official: { tone: "green", key: "pl_official" }, reported: { tone: "blue", key: "pl_reported" }, confirm: { tone: "amber", key: "pl_confirm" },
};

export default function PoliciesPage() {
  const { t } = useI18n();
  const [list, setList] = useState<Policy[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.policies().then(setList).catch((e) => setError(e.message)); }, []);
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">{t("pl_title")}</h1>
        <p className="mt-1 max-w-2xl text-slate-600">{t("pl_intro")}</p>
      </div>
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-300">🔔 {t("pl_watch")}</p>
      {error && <ErrorBox message={error} />}
      {!list && !error && <Spinner label={t("loading")} />}
      {list?.map((p) => (
        <Card key={p.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{p.name}</h2>
            <Badge tone={TRUST[p.confidence].tone}>{t(TRUST[p.confidence].key)}</Badge>
            <span className="ml-auto text-sm text-slate-500">{t("pl_checked")} {p.checked_on}</span>
          </div>
          <p className="mt-1 text-slate-700">{p.summary}</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700">{p.key_rules.map((r) => <li key={r}>{r}</li>)}</ul>
          {p.changes.length > 0 && <p className="mt-3 text-sm text-slate-600"><b>{t("pl_last")}</b> {p.changes[p.changes.length - 1].date}: {p.changes[p.changes.length - 1].text}</p>}
          <p className="mt-3 text-sm text-slate-500">{p.authority} · <a href={p.source_url} target="_blank" rel="noreferrer" className="text-sky-700 underline">{t("pl_source")}</a></p>
        </Card>
      ))}
    </div>
  );
}
