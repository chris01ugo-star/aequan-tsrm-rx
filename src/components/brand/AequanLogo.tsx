import {
  AEQUAN_TRANSFORM,
  MARK_PATHS,
  MARK_VIEWBOX,
  STACKED_VIEWBOX,
  WORD_PATHS,
  WORD_VIEWBOX,
} from "@/components/brand/aequanPaths";

const PRINT = "[print-color-adjust:exact] [-webkit-print-color-adjust:exact]";

function Outlines({
  paths,
  viewBox,
  className,
  labelled = false,
}: {
  paths: readonly string[];
  viewBox: string;
  className?: string;
  labelled?: boolean;
}) {
  const [, , width, height] = viewBox.split(" ");
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={width}
      height={height}
      fill="#1d5c4b"
      role={labelled ? "img" : undefined}
      aria-label={labelled ? "AEQUAN" : undefined}
      aria-hidden={labelled ? undefined : true}
      className={`aequan-logo block max-w-none shrink-0 ${PRINT} ${className ?? ""}`}
    >
      <g transform={AEQUAN_TRANSFORM} fill="#1d5c4b" stroke="none">
        {paths.map((d, index) => (
          <path key={index} d={d} fill="#1d5c4b" fillRule="evenodd" stroke="none" opacity={1} />
        ))}
      </g>
    </svg>
  );
}

export function AequanLogo({
  variant = "horizontal",
  className = "",
  subtitle = false,
}: {
  variant?: "mark" | "horizontal" | "stacked";
  className?: string;
  subtitle?: boolean;
}) {
  if (variant === "mark") {
    return <Outlines labelled paths={MARK_PATHS} viewBox={MARK_VIEWBOX} className={className || "h-8 w-auto"} />;
  }

  if (variant === "stacked") {
    return (
      <Outlines
        labelled
        paths={[...MARK_PATHS, ...WORD_PATHS]}
        viewBox={STACKED_VIEWBOX}
        className={className || "h-16 w-auto"}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={subtitle ? "AEQUAN TSRM RX" : "AEQUAN"}
      className={`aequan-logo inline-flex min-w-0 items-center gap-2.5 ${PRINT} ${className}`}
    >
      <Outlines paths={MARK_PATHS} viewBox={MARK_VIEWBOX} className="h-9 w-auto" />
      <span className="flex min-w-0 flex-col justify-center gap-1">
        <Outlines paths={WORD_PATHS} viewBox={WORD_VIEWBOX} className="h-[22px] w-auto" />
        {subtitle ? (
          <span className="text-[10px] font-medium tracking-[0.18em] text-[#1d5c4b]/70">TSRM RX</span>
        ) : null}
      </span>
    </span>
  );
}
