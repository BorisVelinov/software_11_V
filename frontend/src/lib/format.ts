import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { bg } from "date-fns/locale/bg";

import { appConfig } from "@/config/app";

function inSofia(value: string | number | Date): TZDate {
  return new TZDate(new Date(value).getTime(), appConfig.timeZone);
}

/** пн, 14 дек, 09:45 */
export function formatDateTime(value: string | Date): string {
  return format(inSofia(value), "EEEEEE, d MMM, HH:mm", { locale: bg });
}

export function formatDate(value: string | Date): string {
  return format(inSofia(value), "EEEEEE, d MMM", { locale: bg });
}

export function formatTime(value: string | Date): string {
  return format(inSofia(value), "HH:mm", { locale: bg });
}

export function formatMonthYear(value: string | Date): string {
  return format(inSofia(value), "LLLL yyyy", { locale: bg });
}

/** Стойностите за <input type="date"> и <input type="time"> в софийско време. */
export function toSofiaInputs(value: string | Date): { date: string; time: string } {
  const local = inSofia(value);
  return { date: format(local, "yyyy-MM-dd"), time: format(local, "HH:mm") };
}

/** Местни дата и час в София -> ISO низ с отместване. */
export function sofiaToIso(date: string, time: string): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return new TZDate(year, month - 1, day, hour, minute, appConfig.timeZone).toISOString();
}

export function addMinutes(value: string, minutes: number): Date {
  return new Date(new Date(value).getTime() + minutes * 60_000);
}

const euro = new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" });

export function formatPrice(cents: number): string {
  return euro.format(cents / 100);
}

/** За табелите на картата: без стотинки, когато цената е кръгла. */
export function formatPriceShort(cents: number): string {
  return cents % 100 ? formatPrice(cents) : `${cents / 100} €`;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours} ч ${rest} мин` : `${rest} мин`;
}

export function formatKm(km: number): string {
  return `${Math.round(km)} км`;
}
