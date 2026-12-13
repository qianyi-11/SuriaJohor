"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/lib/auth";
import { useI18n, type Lang } from "@/lib/i18n";

const LANGS: { code: Lang; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "ms", label: "BM" },
  { code: "zh", label: "中文" },
];

export default function Nav() {
  const { t, lang, setLang } = useI18n();
  const { user, logout } = useAuth();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const links = [
    { href: "/map", label: t("nav_map") },
    { href: "/policies", label: t("nav_policies") },
    { href: "/installers", label: t("nav_installers") },
    { href: "/reports", label: t("nav_my_reports") },
    { href: "/dashboard", label: t("nav_dashboard") },
    ...(user?.role === "installer" ? [{ href: "/installer", label: t("nav_leads") }] : []),
  ];
  return (
    <header className="print:hidden sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
          <Image src="/logo.png" alt="" width={36} height={36} priority className="h-9 w-9" />
          <span>Suria<span className="text-amber-600">Johor</span></span>
        </Link>
        <nav className="hidden gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${path === l.href || path.startsWith(`${l.href}/`) ?"bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:text-slate-900"}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {LANGS.map((l) => (
              <button
                key={l.code}
                onClick={() => setLang(l.code)}
                className={`rounded-md px-2 py-1 ${lang === l.code ? "bg-white font-semibold shadow-sm" : "text-slate-600"}`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={t("nav_menu")}
            className="rounded-lg px-2 py-1 text-lg leading-none text-slate-700 hover:bg-slate-100 lg:hidden">{menu ? "✕" : "☰"}</button>
          {user ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-slate-600 sm:inline">{user.name}</span>
              <button onClick={logout} className="text-slate-500 hover:text-slate-900">{t("nav_logout")}</button>
            </div>
          ) : (
            <Link href="/login" className="text-sm text-slate-600 hover:text-slate-900">{t("nav_login")}</Link>
          )}
        </div>
      </div>
      {menu && (
        <nav className="border-t border-slate-200 bg-white px-4 py-2 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setMenu(false)}
              className={`block rounded-lg px-3 py-2 text-sm ${path === l.href || path.startsWith(`${l.href}/`) ? "bg-slate-100 font-medium text-slate-900" : "text-slate-700"}`}>
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
