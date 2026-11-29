export type DateRange = { from?: string; to?: string };

export const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function formatRangeLabel(value: DateRange): string {
  if (!value.from && !value.to) return "All time";
  if (value.from && !value.to) return `${formatShort(value.from)} – …`;
  if (value.from && value.to) {
    if (value.from === value.to) return formatShort(value.from);
    return `${formatShort(value.from)} – ${formatShort(value.to)}`;
  }
  return "All time";
}

function formatShort(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function isInRange(day: string, from?: string, to?: string): boolean {
  if (!from || !to) return false;
  const a = from < to ? from : to;
  const b = from < to ? to : from;
  return day >= a && day <= b;
}

export function parseISO(iso?: string): Date | undefined {
  if (!iso) return;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return;
  return new Date(Date.UTC(y, m - 1, d));
}

function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function addMonths(date: Date, delta: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1));
}

export function monthGrid(month: Date): (string | undefined)[] {
  const year = month.getUTCFullYear();
  const mon = month.getUTCMonth();
  const firstDow = new Date(Date.UTC(year, mon, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, mon + 1, 0)).getUTCDate();
  const cells: (string | undefined)[] = Array.from({ length: firstDow }, () => undefined);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(toISO(new Date(Date.UTC(year, mon, d))));
  }
  while (cells.length % 7 !== 0) cells.push(undefined);
  return cells;
}
