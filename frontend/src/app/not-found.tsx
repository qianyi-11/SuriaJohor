"use client";
import Link from "next/link";

import { useI18n } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <p className="text-5xl font-bold text-emerald-600">404</p>
      <h1 className="mt-3 text-2xl font-semibold">{t("nf_title")}</h1>
      <p className="mt-2 text-slate-600">{t("nf_body")}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/" className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">{t("nf_home")}</Link>
        <Link href="/map" className="rounded-lg px-4 py-2 font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">{t("nf_map")}</Link>
      </div>
    </div>
  );
}
