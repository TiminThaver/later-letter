import { addMonths, addYears, format, intervalToDuration, isValid, parseISO } from "date-fns";

export type DeliveryPreset = "2m" | "5m" | "6mo" | "1y" | "3y" | "5y" | "10y";

export function dateForPreset(now: Date, preset: DeliveryPreset) {
  if (preset === "2m") return new Date(now.getTime() + 2 * 60_000);
  if (preset === "5m") return new Date(now.getTime() + 5 * 60_000);
  if (preset === "6mo") return addMonths(now, 6);
  return addYears(now, Number.parseInt(preset, 10));
}

export function parseLocalDateAtNoon(localDate: string) {
  const parsed = parseISO(`${localDate}T12:00:00`);
  if (!isValid(parsed)) throw new Error("Choose a valid delivery date.");
  return parsed;
}

export function formatLongDate(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return format(date, "MMMM d, yyyy");
}

export function timeRemaining(from: Date, to: Date) {
  if (to <= from) return "arriving now";
  const d = intervalToDuration({ start: from, end: to });
  const parts = [
    d.years ? `${d.years} ${d.years === 1 ? "year" : "years"}` : "",
    d.months ? `${d.months} ${d.months === 1 ? "month" : "months"}` : "",
    d.days ? `${d.days} ${d.days === 1 ? "day" : "days"}` : ""
  ].filter(Boolean);
  return parts.slice(0, 3).join(", ") || "less than a day";
}

export function timeTravelled(from: Date, to: Date) {
  return timeRemaining(from, to).replace("arriving now", "a few moments");
}
