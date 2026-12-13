export const rm = (v: number | null | undefined, digits = 0) =>
  v == null ? "–" : `${v < 0 ? "−" : ""}RM${Math.abs(v).toLocaleString("en-MY", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;

export const num = (v: number | null | undefined, digits = 0) =>
  v == null ? "–" : v.toLocaleString("en-MY", { maximumFractionDigits: digits, minimumFractionDigits: digits });

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
