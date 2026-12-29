const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });

export const num = (v: number) => int.format(Math.round(v));
export const money = (v: number) => `$${int.format(Math.round(v))}`;
export const moneyShort = (v: number) => (Math.abs(v) >= 10000 ? `$${compact.format(v)}` : money(v));
export const pct = (v: number) => {
  const n = Math.round(v * 100);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;
};
export const date = (ms: number) => day.format(ms);
export const monthName = (ms: number) => month.format(ms);
export const addDays = (ms: number, days: number) => ms + days * 86400000;
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** How long stock lasts, in words a person would use. */
export function lasts(days: number): string {
  if (days >= 365) return 'over a year';
  if (days <= 0) return 'none left';
  if (days < 14) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 70) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30.4)} months`;
}
