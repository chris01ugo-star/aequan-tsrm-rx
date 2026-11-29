import type { PillarScore } from "@/types/rx";

const CX = 180;
const CY = 168;
const RADIUS = 104;

function at(index: number, radius: number, total: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];
}

export function PillarRadarChart({ pillars }: { pillars: PillarScore[] }) {
  const count = Math.max(pillars.length, 3);
  const rings = [25, 50, 75, 100];
  const polygon = pillars
    .map((pillar, index) => at(index, (pillar.score / 100) * RADIUS, count).join(","))
    .join(" ");
  const grid = rings.map((ring) => pillars.map((_, index) => at(index, (ring / 100) * RADIUS, count).join(",")).join(" "));

  return (
    <svg viewBox="0 0 360 340" className="h-auto w-full max-w-[420px]" role="img" aria-label="Radar dei sei pilastri">
      {grid.map((points) => (
        <polygon key={points} points={points} fill="none" stroke="#d5ddd9" strokeWidth="1" />
      ))}
      {pillars.map((_, index) => {
        const [x, y] = at(index, RADIUS, count);
        return <line key={index} x1={CX} y1={CY} x2={x} y2={y} stroke="#e1e7e4" strokeWidth="1" />;
      })}
      <polygon points={polygon} fill="#1d5c4b" fillOpacity="0.22" stroke="#1d5c4b" strokeWidth="2" />
      {pillars.map((pillar, index) => {
        const [x, y] = at(index, (pillar.score / 100) * RADIUS, count);
        const [lx, ly] = at(index, RADIUS + 28, count);
        const anchor = lx < CX - 8 ? "end" : lx > CX + 8 ? "start" : "middle";
        return (
          <g key={pillar.id}>
            <circle cx={x} cy={y} r="4" fill="#1d5c4b" />
            <text x={x} y={y - 8} textAnchor="middle" fontSize="10" fill="#141a18" fontFamily="ui-monospace, monospace">
              {pillar.score}
            </text>
            <text x={lx} y={ly} textAnchor={anchor} fontSize="11" fill="#141a18">
              {pillar.shortLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
