import type { TimeEntry } from './types';

export const number = (n: number) => new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 }).format(n);
export const shortDate = (s: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${s}T12:00:00Z`));
export const hoursFor = (entries: TimeEntry[]) => entries.reduce((sum, e) => sum + e.hours, 0);
export function weeklyHours(entries: TimeEntry[]) {
  const buckets = new Map<string, number>();
  for (const entry of entries) {
    const d = new Date(`${entry.date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, (buckets.get(key) || 0) + entry.hours);
  }
  if (!buckets.size) return [];
  const keys = [...buckets.keys()].sort();
  const out = [];
  for (let d = new Date(`${keys[0]}T12:00:00Z`); d.toISOString().slice(0, 10) <= keys[keys.length - 1]; d.setUTCDate(d.getUTCDate() + 7)) {
    const key = d.toISOString().slice(0, 10);
    out.push({ date: key, label: shortDate(key), hours: Math.round((buckets.get(key) || 0) * 100) / 100 });
    if (out.length > 1000) break;
  }
  return out;
}
