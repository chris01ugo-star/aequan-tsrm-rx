"use client";

import { useEffect, useState } from "react";
import { getSessionImage } from "@/lib/sessionImageStore";

type Phase = "ready" | "loading" | "empty";

function useSessionThumbnail(thumbnailId: string | undefined, inline?: string) {
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);

  useEffect(() => {
    if (inline || !thumbnailId) return;
    let cancelled = false;
    void getSessionImage(thumbnailId).then((url) => {
      if (!cancelled) setLoaded({ id: thumbnailId, url });
    });
    return () => {
      cancelled = true;
    };
  }, [thumbnailId, inline]);

  if (inline) return { src: inline, phase: "ready" as const };
  if (!thumbnailId) return { src: null, phase: "empty" as const };
  if (!loaded || loaded.id !== thumbnailId) return { src: null, phase: "loading" as const };
  return { src: loaded.url, phase: (loaded.url ? "ready" : "empty") as Phase };
}

export function SessionPlate({
  thumbnailId,
  inline,
  compact = false,
}: {
  thumbnailId?: string;
  inline?: string;
  compact?: boolean;
}) {
  const { src, phase } = useSessionThumbnail(thumbnailId, inline);
  if (compact && !inline && !thumbnailId) return null;

  const frame = compact
    ? "flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-black"
    : "mt-3 overflow-hidden rounded-xl bg-[#000000]";
  const imageClass = compact ? "h-full w-full object-contain" : "mx-auto max-h-[280px] w-full object-contain";

  return (
    <div className={frame}>
      {phase === "ready" && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Radiografia prodotta nella sessione" className={imageClass} />
      ) : compact ? (
        <span className={`block h-full w-full ${phase === "loading" ? "animate-pulse bg-white/10" : ""}`} />
      ) : (
        <p className="px-4 py-16 text-center text-[13px] text-white/70">
          {phase === "loading" ? "Caricamento della radiografia…" : "Nessuna radiografia archiviata per questa sessione."}
        </p>
      )}
    </div>
  );
}
