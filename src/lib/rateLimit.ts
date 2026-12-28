/**
 * Limite di richieste a finestra scorrevole, in memoria.
 * Vale per la singola istanza del server: contiene i costi, non sostituisce un limite distribuito.
 */
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 5000) {
  const hits = new Map<string, number[]>();

  const recent = (key: string, now: number) => (hits.get(key) ?? []).filter((time) => now - time < windowMs);

  return {
    allows(key: string, now = Date.now()): boolean {
      return recent(key, now).length < limit;
    },
    record(key: string, now = Date.now()): void {
      const times = [...recent(key, now), now];
      // Reinserimento in coda: la prima chiave della mappa è sempre la meno recente.
      hits.delete(key);
      hits.set(key, times);
      if (hits.size > maxKeys) {
        const oldest = hits.keys().next().value;
        if (oldest !== undefined) hits.delete(oldest);
      }
    },
  };
}

/** Indirizzo del client dichiarato dal proxy di hosting. Senza proxy tutte le richieste condividono la stessa chiave. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded || request.headers.get("x-real-ip")?.trim() || "locale").slice(0, 64);
}
