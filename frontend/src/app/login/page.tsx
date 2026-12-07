"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, ErrorBox } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

// Demo accounts created by `python -m scripts.seed` (password set by SEED_DEMO_PASSWORD).
const DEMO = [
  { email: "sme@demo.suriajohor.my", role: "SME" },
  { email: "installer@demo.suriajohor.my", role: "Installer" },
  { email: "gov@demo.suriajohor.my", role: "Government" },
];

export default function LoginPage() {
  const { t } = useI18n();
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const u = await login(email, password);
      router.push(u.role === "installer" ? "/installer" : u.role === "gov" ? "/dashboard" : "/map");
    } catch (err) {
      setError((err as Error).message); setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <Card>
        <h1 className="text-xl font-semibold">{t("login_title")}</h1>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <input className="w-full rounded-xl border border-slate-300 px-3 py-2" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-xl border border-slate-300 px-3 py-2" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <ErrorBox message={error} />}
          <Button type="submit" className="w-full" disabled={busy || !email || !password}>{t("nav_login")}</Button>
        </form>
        <div className="mt-6">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("login_demo")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.email} onClick={() => setEmail(d.email)} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm hover:bg-slate-200">{d.role}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">Demo password: see backend/.env.example (SEED_DEMO_PASSWORD).</p>
        </div>
      </Card>
    </div>
  );
}
