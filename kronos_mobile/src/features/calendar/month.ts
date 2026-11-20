// Month navigation shared by the three calendars. Same arithmetic as the web pages
// (kronos_frontend/app/(main)/reports/_components/main.tsx, signals/_components/main.tsx,
// strategy-data/_components/main.tsx): a month is the index year * 12 + (month - 1).

export const toIndex = (year: number, month: number) => year * 12 + (month - 1);
export const fromIndex = (idx: number) => ({
  year: Math.floor(idx / 12),
  month: (idx % 12) + 1,
});

/** Step `delta` months, clamped to [minIdx, maxIdx] (web `navigate`). */
export const stepMonth = (year: number, month: number, delta: number, minIdx = -Infinity, maxIdx = Infinity) =>
  fromIndex(Math.min(maxIdx, Math.max(minIdx, toIndex(year, month) + delta)));

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "August 2026": what the web's toLocaleString("en-US", { month: "long", year: "numeric" }) prints. */
export const monthLabel = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;
