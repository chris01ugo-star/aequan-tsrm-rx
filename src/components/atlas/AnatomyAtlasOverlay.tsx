"use client";

import type { KeyboardEvent } from "react";
import type { AtlasEntry, AtlasShape } from "@/data/radiologicalAtlas";
import { atlasFramePoint, type AtlasFit } from "@/data/atlasPlateFit";

export type AtlasDrawStyle = "etichette" | "contorni" | "off";

const STROKE = "#d9fff6";
const ACTIVE = "#5dffe0";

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
  const matrix = `matrix(${fit.a} ${fit.b} ${fit.c} ${fit.d} ${fit.e} ${fit.f})`;
  const ordered = [...entries].sort((a, b) => shapeArea(b.shape) - shapeArea(a.shape));

  return (
    <div className="pointer-events-none absolute inset-0">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {style === "contorni" ? (
          <g transform={matrix}>
            {ordered.map((entry) => (
              <Region
                key={entry.id}
                entry={entry}
                active={entry.id === highlight}
                locked={entry.id === selectedId}
                opacity={opacity}
                onHover={onHover}
                onSelect={onSelect}
              />
            ))}
          </g>
        ) : null}
        {style === "etichette" && hot ? (
          <g transform={matrix} style={{ animation: "atlas-fade 150ms ease" }}>
            <Region entry={hot} active opacity={0.15} onHover={onHover} onSelect={onSelect} />
          </g>
        ) : null}
        {style === "etichette" ? <Callouts entries={entries} fit={fit} highlight={highlight} onHover={onHover} onSelect={onSelect} /> : null}
      </svg>
      <style>{`@keyframes atlas-fade { from { opacity: 0 } to { opacity: 1 } }`}</style>
    </div>
  );
}

function Callouts({
  entries,
  fit,
  highlight,
  onHover,
  onSelect,
}: {
  entries: AtlasEntry[];
  fit: AtlasFit;
  highlight: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const rows = entries.map((entry) => {
    const point = atlasFramePoint(fit, entry.x, entry.y);
    return { entry, ax: point.x * 100, ay: point.y * 100, side: point.x < 0.5 ? "left" : "right" as const, ly: point.y * 100 };
  });
  for (const side of ["left", "right"] as const) {
    const column = rows.filter((row) => row.side === side).sort((a, b) => a.ay - b.ay);
    let cursor = 6;
    for (const row of column) {
      const next = Math.max(cursor, Math.min(94, row.ay));
      row.ly = next;
      cursor = next + 9;
    }
  }
  return (
    <g>
      {rows.map((row) => {
        const active = row.entry.id === highlight;
        const chipW = Math.min(46, row.entry.label.length * 1.22 + 2.2);
        const chipX = row.side === "left" ? 1.1 : 98.9 - chipW;
        const chipY = row.ly - 1.85;
        const open = (event: KeyboardEvent) => {
          if (event.key === "Enter") onSelect(row.entry.id);
        };
        return (
          <g key={row.entry.id}>
            <line
              x1={row.side === "left" ? chipX + chipW : chipX}
              y1={row.ly}
              x2={row.ax}
              y2={row.ay}
              stroke={active ? ACTIVE : "#e7fff8"}
              strokeOpacity={active ? 0.95 : 0.72}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={row.ax} cy={row.ay} r={0.95} fill="#06110e" fillOpacity={0.8} />
            <circle cx={row.ax} cy={row.ay} r={0.55} fill={active ? ACTIVE : "#f3fffb"} />
            <rect
              x={chipX}
              y={chipY}
              width={chipW}
              height={3.7}
              rx={0.55}
              fill="rgba(8,12,14,0.82)"
              stroke="rgba(226,240,236,0.42)"
              strokeWidth={0.18}
              data-atlas={row.entry.id}
              className="pointer-events-auto cursor-pointer"
              onMouseEnter={() => onHover(row.entry.id)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(row.entry.id)}
            />
            <text
              x={chipX + chipW / 2}
              y={row.ly}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={active ? ACTIVE : "#f4fffb"}
              fontSize={1.85}
              fontFamily="inherit"
              data-atlas={row.entry.id}
              role="button"
              tabIndex={0}
              aria-label={row.entry.label}
              aria-pressed={active}
              className="pointer-events-auto cursor-pointer"
              style={{ fontWeight: 600 }}
              onMouseEnter={() => onHover(row.entry.id)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(row.entry.id)}
              onKeyDown={open}
            >
              {row.entry.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function Region({
  entry,
  active,
  locked = false,
  opacity,
  onHover,
  onSelect,
}: {
  entry: AtlasEntry;
  active: boolean;
  locked?: boolean;
  opacity: number;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const shape = entry.shape ?? fallbackShape(entry);
  const common = {
    "data-atlas": entry.id,
    role: "button" as const,
    tabIndex: 0,
    "aria-label": entry.label,
    "aria-pressed": locked || active,
    fill: ACTIVE,
    fillOpacity: active ? Math.min(0.18, opacity + 0.04) : opacity,
    stroke: active ? ACTIVE : STROKE,
    strokeWidth: active ? 1.2 : 1,
    vectorEffect: "non-scaling-stroke" as const,
    className: "pointer-events-auto cursor-pointer",
    style: { transition: "fill-opacity 150ms ease, stroke 150ms ease" },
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
  return { type: "ellipse", cx: entry.x * 100, cy: entry.y * 100, rx: radius, ry: radius * 0.72 };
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
