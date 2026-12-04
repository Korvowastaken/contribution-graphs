// Dates as "YYYY-MM-DD" strings, the way GitHub gives them, worked out in UTC so no time zone can shift them.
// Nothing of the page in here, so the Telegram bot uses the very same.

export const shift = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// The Monday of a date's week: weeks run Monday to Sunday, as on the calendar
export const weekOf = d => shift(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));

// When GitHub's next day starts, on a clock: GitHub's days run on UTC, so east of it a new day shows up late
// (3:00 AM in UTC+3). The viewer's own clock by default, or a time zone's.
export function githubDayStarts(timeZone, locale) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
    .toLocaleTimeString(locale, { timeZone, hour: "numeric", minute: "2-digit" });
}
