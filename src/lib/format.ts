/**
 * Dates as the suite shows them (design.md, suite spec 0023): words (`Nov 30`, `Nov 30, 2025`),
 * times 24 hour, in Asia/Manila so every admin reads the same time whatever their device says.
 * ISO `YYYY-MM-DD` is for exports, file names and anything machine read (`formatIsoDate`).
 */
const SHORT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
const LONG = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });
const YEAR = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric' });
const DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `Nov 30` in the current Manila year, else `Nov 30, 2025`. */
export function formatDate(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  return YEAR.format(at) === YEAR.format(now) ? SHORT.format(at) : LONG.format(at);
}

/** `Nov 30, 2026`: always with the year, for headers and sentences. */
export function formatReadableDate(iso: string): string {
  return LONG.format(new Date(iso));
}

/** `2026-11-30`, for exports and file names. */
export function formatIsoDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export function formatDateTime(iso: string, now: Date = new Date()): string {
  return `${formatDate(iso, now)} ${TIME.format(new Date(iso))}`;
}

/** The time alone (`05:40`), for a short label whose date is shown nearby or is today. */
export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}
