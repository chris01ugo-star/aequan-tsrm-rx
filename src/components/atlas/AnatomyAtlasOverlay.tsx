"use client";

import type { KeyboardEvent } from "react";
import { ATLAS_CATEGORY_LABEL, type AtlasCategory, type AtlasEntry, type AtlasShape } from "@/data/radiologicalAtlas";
import { atlasFramePoint, type AtlasFit } from "@/data/atlasPlateFit";

export type AtlasDrawStyle = "contorni" | "pin" | "off";

const FILL: Record<AtlasCategory, string> = {
  osseo: "#e4d3b0",
  parenchima_visceri: "#8eb4c6",
  vascolare_mediastino: "#c4847c",
  criterio_correttezza: "#7dcec0",
};

const STROKE: Record<AtlasCategory, string> = {
  osseo: "#f7f1e4",
  parenchima_visceri: "#d7eef6",
  vascolare_mediastino: "#f6d5d0",
  criterio_correttezza: "#d9f6ef",
};

export function AnatomyAtlasOverlay({
  entries,
  hoverId,
  selectedId,
  style,
  opacity,
  fit,
  onHover,
  onSelect,
}: {
  entries: AtlasEntry[];
  hoverId: string | null;
  selectedId: string | null;
  style: AtlasDrawStyle;
  opacity: number;
  fit: AtlasFit;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  if (style === "off" || entries.length === 0) return null;
  const highlight = hoverId ?? selectedId;
  const hot = entries.find((entry) => entry.id === highlight) ?? null;
  const tip = hot ? atlasFramePoint(fit, hot.x, hot.y) : null;
  const ordered = [...entries].sort((a, b) => shapeArea(b.shape) - shapeArea(a.shape));

  return (
    <div className="pointer-events-none absolute inset-0">
      {style === "contorni" ? (
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden={false}>
          <g transform={`matrix(${fit.a} ${fit.b} ${fit.c} ${fit.d} ${fit.e} ${fit.f})`}>
            {ordered.map((entry) => {
              const active = entry.id === highlight;
              const locked = entry.id === selectedId;
              const shape = entry.shape ?? fallbackShape(entry);
              return (
                <Region
                  key={entry.id}
                  entry={entry}
                  shape={shape}
                  active={active}
                  locked={locked}
                  opacity={opacity}
                  onHover={onHover}
                  onSelect={onSelect}
                />
              );
            })}
          </g>
        </svg>
      ) : (
        entries.map((entry, index) => {
          const active = entry.id === highlight;
          const point = atlasFramePoint(fit, entry.x, entry.y);
          return (
            <button
              key={entry.id}
              type="button"
              data-atlas={entry.id}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
              aria-pressed={entry.id === selectedId}
              aria-label={`${index + 1}. ${entry.label}`}
              onMouseEnter={() => onHover(entry.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(entry.id)}
              onBlur={() => onHover(null)}
              onClick={() => onSelect(entry.id)}
            >
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-semibold tabular-nums shadow-sm ${
                  active ? "bg-[#1d5c4b] text-white" : "bg-white/90 text-[#141a18]"
                }`}
              >
                {index + 1}
              </span>
            </button>
          );
        })
      )}
      {hot && tip ? (
        <span
          className="absolute z-10 w-44 -translate-x-1/2 rounded-xl bg-[#141a18]/92 px-2.5 py-2 text-left text-[11px] leading-snug text-white shadow-lg"
          style={{ left: `${tip.x * 100}%`, top: `calc(${tip.y * 100}% + 14px)` }}
        >
          <span className="block font-semibold">{hot.label}</span>
          <span className="mt-0.5 block text-white/70">{ATLAS_CATEGORY_LABEL[hot.category]}</span>
        </span>
      ) : null}
    </div>
  );
}

function Region({
  entry,
  shape,
  active,
  locked,
  opacity,
  onHover,
  onSelect,
}: {
  entry: AtlasEntry;
  shape: AtlasShape;
  active: boolean;
  locked: boolean;
  opacity: number;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const fill = FILL[entry.category];
  const stroke = active ? "#1d5c4b" : STROKE[entry.category];
  const common = {
    "data-atlas": entry.id,
    role: "button" as const,
    tabIndex: 0,
    "aria-label": entry.label,
    "aria-pressed": locked,
    fill,
    fillOpacity: active ? Math.min(0.85, opacity + 0.14) : opacity,
    stroke,
    strokeWidth: locked ? 0.7 : active ? 0.5 : 0.32,
    vectorEffect: "non-scaling-stroke" as const,
    className: "pointer-events-auto cursor-pointer",
    onMouseEnter: () => onHover(entry.id),
    onMouseLeave: () => onHover(null),
    onFocus: () => onHover(entry.id),
    onBlur: () => onHover(null),
    onClick: () => onSelect(entry.id),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter") onSelect(entry.id);
    },
  };
  if (shape.type === "ellipse") {
    return (
      <ellipse
        {...common}
        cx={shape.cx}
        cy={shape.cy}
        rx={shape.rx}
        ry={shape.ry}
        transform={shape.rotation ? `rotate(${shape.rotation} ${shape.cx} ${shape.cy})` : undefined}
      />
    );
  }
  if (shape.type === "polygon") {
    return <polygon {...common} points={shape.points.map((point) => point.join(",")).join(" ")} />;
  }
  return <path {...common} d={shape.d} />;
}

function fallbackShape(entry: AtlasEntry): AtlasShape {
  const radius = (entry.radius ?? 0.045) * 100;
  return { type: "ellipse", cx: entry.x * 100, cy: entry.y * 100, rx: radius, ry: radius };
}

function shapeArea(shape: AtlasShape | undefined): number {
  if (!shape) return 1;
  if (shape.type === "ellipse") return shape.rx * shape.ry;
  if (shape.type === "polygon") {
    const xs = shape.points.map((point) => point[0]);
    const ys = shape.points.map((point) => point[1]);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  }
  return 8;
}
