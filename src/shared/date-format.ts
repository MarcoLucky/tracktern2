const DEFAULT_TIMEZONE = "Asia/Manila";

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
}

function timeFormatter(timeZone: string, includeSeconds = false): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h12",
  });
}

function parseDate(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value);
}

export function formatDate(value: string, timezone = DEFAULT_TIMEZONE): string {
  const isLocalDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return dateFormatter(isLocalDate ? "UTC" : timezone).format(parseDate(value));
}

export function formatAccomplishmentPdfFileName(firstEntryDate: string, lastEntryDate: string): string {
  const first = parseDate(firstEntryDate);
  const last = parseDate(lastEntryDate);
  const firstMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(first);
  const lastMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(last);
  const firstDay = first.getUTCDate();
  const lastDay = last.getUTCDate();
  const firstYear = first.getUTCFullYear();
  const lastYear = last.getUTCFullYear();

  if (firstYear !== lastYear) {
    return `Weekly Accomplishment Report - ${firstMonth} ${firstDay}, ${firstYear}-${lastMonth} ${lastDay}, ${lastYear}.pdf`;
  }
  if (firstMonth !== lastMonth) {
    return `Weekly Accomplishment Report - ${firstMonth} ${firstDay}-${lastMonth} ${lastDay}, ${firstYear}.pdf`;
  }
  const dateRange = firstDay === lastDay ? `${firstDay}` : `${firstDay}-${lastDay}`;
  return `Weekly Accomplishment Report - ${firstMonth},${dateRange}, ${firstYear}.pdf`;
}

export function formatMonthlyDtrFileName(month: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError("Month must be in YYYY-MM format.");
  const [, year, monthNumber] = match;
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(year), Number(monthNumber) - 1, 1)));
  return `${monthName} ${year} - Monthly DTR.pdf`;
}

export function formatTime(value: string, timezone = DEFAULT_TIMEZONE, includeSeconds = false): string {
  return timeFormatter(timezone, includeSeconds).format(new Date(value));
}

export function formatDateTime(value: string | null, fallback = "Not submitted", timezone = DEFAULT_TIMEZONE): string {
  if (!value) return fallback;
  const date = new Date(value);
  return `${dateFormatter(timezone).format(date)}, ${timeFormatter(timezone).format(date)}`;
}

export function formatDateTimeInput(value: string, timezone = DEFAULT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const selected = parts.find((item) => item.type === type);
    if (!selected) throw new Error(`The date formatter did not provide ${type}.`);
    return selected.value;
  };
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}
