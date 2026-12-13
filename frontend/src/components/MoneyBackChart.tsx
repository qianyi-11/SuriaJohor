"use client";
// "When do I get my money back?": money in the business's pocket, year by year, for each way to pay.
import { useEffect, useMemo, useRef, useState } from "react";

import { num, rm } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";

export interface MoneySeries { id: string; label: string; color: string; flows: number[] }

const H = 280;
const PAD = { top: 22, right: 96, bottom: 30, left: 62 };

/** Short axis money: RM120k, −RM1.2M. */
const short = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${num(a / 1e6, a >= 1e7 ? 0 : 1)}M` : a >= 1e3 ? `${num(a / 1e3, 0)}k` : num(a, 0);
  return `${v < 0 ? "−" : ""}RM${s}`;
};

/** About five round steps covering lo..hi. */
function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 5 || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  const end = Math.ceil(hi / step) * step;
  for (let v = Math.floor(lo / step) * step; v <= end + step * 0.001; v += step) out.push(Math.round(v));
  return out;
}

export function MoneyBackChart({ series, years, paybackYear, inverterYear }: {
  series: MoneySeries[]; years: number; paybackYear: number | null; inverterYear: number;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Running total: what the business is up (or down) by at the end of each year.
  const lines = useMemo(() => series.map((s) => {
    let sum = 0;
    return { ...s, cum: s.flows.slice(0, years + 1).map((f) => (sum += f)) };
  }), [series, years]);

  const all = lines.flatMap((l) => l.cum).concat(0);
  const yt = ticks(Math.min(...all), Math.max(...all));
  const [lo, hi] = [yt[0], yt[yt.length - 1]];
  const iw = w - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (yr: number) => PAD.left + (yr / years) * iw;
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * ih;

  // Names at the line ends, nudged apart so they never sit on top of each other.
  const ends = lines.map((l) => ({ id: l.id, label: l.label, yr: l.cum.length - 1, y: y(l.cum[l.cum.length - 1]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(years, Math.round(((e.clientX - r.left) / r.width) * years))));
  };
  const tipLeft = hover != null && x(hover) > w - 220;

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: l.color }} />{l.label}</li>
        ))}
      </ul>
      <div ref={box} className="relative">
        <svg width={w} height={H} role="img" aria-label={t("mb_title")} className="block overflow-visible">
          {yt.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#64748b" : "#e2e8f0"} strokeWidth={v === 0 ? 1.25 : 1} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{short(v)}</text>
            </g>
          ))}
          {[0, 5, 10, 15, 20, 25].filter((v) => v <= years).map((v) => (
            <text key={v} x={x(v)} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[11px]">{v === 0 ? t("mb_today") : fill(t("mb_year_n"), { n: v })}</text>
          ))}

          {inverterYear <= years && <g>
            <line x1={x(inverterYear)} x2={x(inverterYear)} y1={PAD.top} y2={PAD.top + ih} stroke="#94a3b8" strokeDasharray="3 4" />
            <text x={x(inverterYear) + 5} y={PAD.top + 2} dy="0.7em" className="fill-slate-500 text-[11px]">{t("mb_inverter")}</text>
          </g>}

          {lines.map((l) => (
            <polyline key={l.id} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
              points={l.cum.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
          ))}

          {paybackYear != null && paybackYear <= years && <g>
            <circle cx={x(paybackYear)} cy={y(0)} r={5} fill={lines.find((l) => l.id === "buy")?.color ?? "#0f172a"} stroke="#fff" strokeWidth={2} />
            <text x={x(paybackYear)} y={y(0) + 18} textAnchor="middle" stroke="#fff" strokeWidth={4} paintOrder="stroke" className="fill-slate-800 text-[11px] font-semibold">
              {fill(t("mb_paid_back"), { n: num(paybackYear, 1) })}
            </text>
          </g>}

          {ends.map((e) => (
            <text key={e.id} x={x(e.yr) + 8} y={e.y} dy="0.32em" className="fill-slate-700 text-[11px] font-medium">{e.label}</text>
          ))}

          {hover != null && <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} stroke="#334155" strokeWidth={1} />
            {lines.map((l) => l.cum[hover] != null && (
              <circle key={l.id} cx={x(hover)} cy={y(l.cum[hover])} r={4} fill={l.color} stroke="#fff" strokeWidth={2} />
            ))}
          </g>}
          <rect x={PAD.left} y={PAD.top} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>

        {hover != null && (
          <div className="pointer-events-none absolute top-2 z-10 w-52 rounded-lg bg-white p-2.5 text-xs shadow-lg ring-1 ring-slate-200"
            style={tipLeft ? { left: x(hover) - 220 } : { left: x(hover) + 12 }}>
            <p className="mb-1 font-semibold">{hover === 0 ? t("mb_today") : fill(t("mb_year_end"), { n: hover })}</p>
            {lines.map((l) => l.cum[hover] != null && (
              <p key={l.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: l.color }} />{l.label}</span>
                <span className="font-medium tabular-nums">{rm(l.cum[hover])}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <details className="mt-3 text-sm print:hidden">
        <summary className="cursor-pointer text-slate-600">{t("mb_table")}</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="w-full text-right tabular-nums">
            <thead className="sticky top-0 bg-white text-slate-500">
              <tr><th className="py-1 text-left font-medium">{t("mb_year")}</th>{lines.map((l) => <th key={l.id} className="py-1 font-medium">{l.label}</th>)}</tr>
            </thead>
            <tbody>
              {Array.from({ length: years + 1 }, (_, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1 text-left">{i === 0 ? t("mb_today") : i}</td>
                  {lines.map((l) => <td key={l.id} className="py-1">{l.cum[i] == null ? "–" : rm(l.cum[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
