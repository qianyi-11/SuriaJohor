import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
}

export function Stat({ value, label, accent = false }: { value: ReactNode; label: string; accent?: boolean }) {
  return (
    <div>
      <div className={`text-2xl font-semibold tabular-nums ${accent ? "text-emerald-600" : "text-slate-900"}`}>{value}</div>
      <div className="text-sm text-slate-500">{label}</div>
    </div>
  );
}

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "amber" | "blue" | "red" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    blue: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
    red: "bg-red-50 text-red-700 ring-1 ring-red-200",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

const btn = {
  primary: "bg-amber-500 text-slate-950 hover:bg-amber-400",
  dark: "bg-slate-900 text-white hover:bg-slate-700",
  ghost: "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50",
};

export function Button({ variant = "primary", className = "", ...p }: ComponentProps<"button"> & { variant?: keyof typeof btn }) {
  return (
    <button
      {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${btn[variant]} ${className}`}
    />
  );
}

export function LinkButton({ variant = "primary", className = "", ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return (
    <Link
      {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${btn[variant]} ${className}`}
    />
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{message}</div>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-amber-500" />
      {label}
    </div>
  );
}
