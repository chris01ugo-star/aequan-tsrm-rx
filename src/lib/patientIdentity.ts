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
