import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

export type Sql = NeonQueryFunction<false, false>;

let cached: { url: string; sql: Sql } | null = null;

/** Client SQL su HTTP. null se DATABASE_URL è assente: chi chiama risponde 503, la build non fallisce. */
export function getSql(): Sql | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (cached?.url !== url) cached = { url, sql: neon(url) };
  return cached.sql;
}
