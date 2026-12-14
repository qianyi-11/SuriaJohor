"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

type View = "owner" | "installer" | "gov";
const HOME: Record<View, string> = { owner: "/map", installer: "/installer", gov: "/dashboard" };

/** "View as" switch: try SuriaJohor as a factory owner (no login), an installer or a state officer, in one click. */
export default function RoleSwitch({ onDone, className = "" }: { onDone?: () => void; className?: string }) {
  const { t } = useI18n();
  const { user, demoLogin, logout } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const view: View = user?.role === "installer" ? "installer" : user?.role === "gov" ? "gov" : "owner";

  useEffect(() => { api.wake(); }, []);

  async function choose(next: View) {
    setFailed(false);
    setBusy(true);
    try {
      if (next === "owner") logout();
      else await demoLogin(next);
      router.push(HOME[next]);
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
