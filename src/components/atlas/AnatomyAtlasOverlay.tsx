"use client";

import { ATLAS_CATEGORY_LABEL, type AtlasEntry } from "@/data/radiologicalAtlas";

export function AnatomyAtlasOverlay({
  entries,
  activeId,
  onHover,
  onSelect,
}: {
  entries: AtlasEntry[];
  activeId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {entries.map((entry, index) => {
        const active = entry.id === activeId;
        return (
          <span key={entry.id}>
            {active ? (
              <span
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-[#1d5c4b]/30"
                style={{
                  left: `${entry.x * 100}%`,
                  top: `${entry.y * 100}%`,
                  width: `${(entry.radius ?? 0.045) * 200}%`,
                  aspectRatio: "1",
                }}
              />
            ) : null}
          <button
            type="button"
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${entry.x * 100}%`, top: `${entry.y * 100}%` }}
            aria-pressed={active}
            aria-label={`${index + 1}. ${entry.label}`}
            onMouseEnter={() => onHover(entry.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(entry.id)}
            onBlur={() => onHover(null)}
            onClick={() => onSelect(entry.id)}
          >
            <span
              className={`relative grid h-5 w-5 place-items-center rounded-full text-[10px] font-semibold tabular-nums shadow-sm ${
                active ? "bg-[#1d5c4b] text-white" : "bg-white/90 text-[#141a18]"
              }`}
            >
              {index + 1}
            </span>
            {active ? (
              <span className="absolute top-6 left-1/2 z-10 w-44 -translate-x-1/2 rounded-xl bg-[#141a18]/92 px-2.5 py-2 text-left text-[11px] leading-snug text-white shadow-lg">
                <span className="block font-semibold">{entry.label}</span>
                <span className="mt-0.5 block text-white/70">{ATLAS_CATEGORY_LABEL[entry.category]}</span>
              </span>
            ) : null}
          </button>
          </span>
        );
      })}
    </div>
  );
}
