import path from "node:path";
import { config } from "dotenv";

export const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** Carica .env.local e poi .env, senza sovrascrivere le variabili già presenti nella shell. */
export function loadEnv(): void {
  for (const file of [".env.local", ".env"]) config({ path: path.join(REPO_ROOT, file), quiet: true });
}

const SECRETS = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "AWS_ENDPOINT_URL_S3",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
];

/** Messaggio di errore privo dei valori riservati: alcuni driver riportano la stringa di connessione. */
export function safeMessage(error: unknown): string {
  let message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  for (const name of SECRETS) {
    const value = process.env[name];
    if (value) message = message.replaceAll(value, `[${name}]`).replaceAll(value.trim(), `[${name}]`);
  }
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[DATABASE_URL]");
}
