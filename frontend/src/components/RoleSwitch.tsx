"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

type View = "owner" | "installer" | "gov";
const HOME: Record<View, string> = { owner: "/map", installer: "/installer", gov: "/dashboard" };
// The report a factory owner was on, so switching back to "Factory owner" returns to it (and its tracker).
const LAST_OWNER_REPORT = "sj_last_owner_report";
/** A saved report page such as /report/AK8p89Cq, not the new-report form. */
const isReport = (path: string) => /^\/report\/[^/]+$/.test(path) && path !== "/report/new";

/** "View as" switch: try SuriaJohor as a factory owner (no login), an installer or a state officer, in one click. */
export default function RoleSwitch({ onDone, className = "" }: { onDone?: () => void; className?: string }) {
  const { t } = useI18n();
  const { user, demoLogin, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const view: View = user?.role === "installer" ? "installer" : user?.role === "gov" ? "gov" : "owner";

  useEffect(() => { api.wake(); }, []);

  async function choose(next: View) {
    setFailed(false);
    setBusy(true);
    try {
      if (view === "owner" && isReport(pathname)) sessionStorage.setItem(LAST_OWNER_REPORT, pathname);
      if (next === "owner") logout();
      else await demoLogin(next);
      const saved = next === "owner" ? sessionStorage.getItem(LAST_OWNER_REPORT) : null;
      const back = saved && isReport(saved) ? saved : null;
      router.push(back ? `${back}#track` : HOME[next]);
      onDone?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <label className={`flex items-center gap-1.5 text-sm text-slate-600 ${className}`}>
      <span className="whitespace-nowrap">{t("view_as")}</span>
      <select
        value={view}
        disabled={busy}
        onChange={(e) => choose(e.target.value as View)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-900 disabled:opacity-60"
      >
        <option value="owner">🏭 {t("role_owner")}</option>
        <option value="installer">🔧 {t("role_installer")}</option>
        <option value="gov">🏛️ {t("role_gov")}</option>
      </select>
      {failed && <span role="alert" className="text-xs text-red-600">{t("role_failed")}</span>}
    </label>
  );
}
