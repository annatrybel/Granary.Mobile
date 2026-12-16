export const DAY_MS = 24 * 60 * 60 * 1000;

export function formatLocalIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  const expiry = new Date(year, month - 1, day).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((expiry - today) / DAY_MS);
}

export function dateAfterDays(days: number, from: Date = new Date()): string {
  return formatLocalIsoDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + days));
}

export function addDaysToIsoDate(
  isoDate: string | null | undefined,
  days: number,
  fallbackDate: Date = new Date()
): string {
  if (!isoDate) return dateAfterDays(days, fallbackDate);

  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return dateAfterDays(days, fallbackDate);

  return formatLocalIsoDate(new Date(year, month - 1, day + days));
}
