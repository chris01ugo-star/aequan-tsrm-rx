import type { ClinicalCase } from "@/types/rx";

type Identity = Pick<ClinicalCase, "firstName" | "lastName" | "birthDate">;

const MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
];

/** Giorno di calendario in Italia: server in UTC e browser in altri fusi ottengono la stessa data. */
const CALENDAR_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Anni compiuti alla data di riferimento, oggi se omessa. `dob` nel formato AAAA-MM-GG.
 * Senza riferimento legge l'orologio: non chiamarla nel guscio statico della pagina.
 */
export function getAgeFromDob(dob: string, referenceDate: Date = new Date()): number {
  const parts = CALENDAR_DAY.formatToParts(referenceDate);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const [year, month, day] = dob.split("-").map(Number);
  const birthdayReached = part("month") > month || (part("month") === month && part("day") >= day);
  return part("year") - year - (birthdayReached ? 0 : 1);
}

export function patientFullName(patient: Identity): string {
  return `${patient.firstName} ${patient.lastName}`;
}

export function patientInitials(patient: Identity): string {
  return `${patient.firstName.charAt(0)}${patient.lastName.charAt(0)}`.toUpperCase();
}

/** Formato della richiesta: 14/03/1972. Lettura diretta della stringa, senza effetti di fuso orario. */
export function birthDateLabel(patient: Identity): string {
  return patient.birthDate.split("-").reverse().join("/");
}

/** Formato parlato con articolo: «il 14 marzo 1972», «l’11 maggio 1992». */
export function birthDateSpoken(patient: Identity): string {
  const [year, month, day] = patient.birthDate.split("-").map(Number);
  const article = day === 8 || day === 11 ? "l’" : "il ";
  return `${article}${day === 1 ? "1°" : day} ${MONTHS[month - 1]} ${year}`;
}
