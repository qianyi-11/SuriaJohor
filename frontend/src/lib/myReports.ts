// SMEs have no login, so this browser remembers which reports they made or opened (ids only).
// The report itself and its quote steps always come from the server.
const KEY = "sj_my_reports";
const MAX = 30;

export function myReports(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

function save(ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX))); } catch { /* storage off: list stays empty */ }
}

/** Newest first, no repeats. */
export const rememberReport = (id: string) => save([id, ...myReports().filter((x) => x !== id)]);
export const forgetReport = (id: string) => save(myReports().filter((x) => x !== id));
