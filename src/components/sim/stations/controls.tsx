"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { formatNum } from "@/lib/number";

export function Pick({
  on,
  onClick,
  children,
  title,
}: {
  on: boolean;
  onClick: () => void;
  children: string;
  title?: string;
}) {
  const long = children.length > 24;
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-10 border px-4 py-2 text-left text-[13px] leading-snug transition ${long ? "rounded-2xl" : "rounded-full"} ${
        on ? "border-[#1d5c4b] bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "border-transparent bg-white text-[#3d4743] shadow-[0_0_0_1px_#e3e8e5] hover:border-[#c5d5ce]"
      }`}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string | number | boolean>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: [T, string][];
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-full rounded-full bg-[#f2f4f3] p-1">
      {options.map(([id, text]) => {
        const on = value === id;
        return (
          <button
            key={String(id)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(id)}
            className={`h-8 flex-1 rounded-full px-2 text-[12px] whitespace-nowrap transition sm:text-[13px] ${
              on ? "bg-white font-medium text-[#1d5c4b] shadow-[0_1px_2px_rgba(20,26,24,0.06)]" : "text-slate-500 hover:text-[#141a18]"
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

export function StationCard({
  step,
  title,
  subtitle,
  done,
  action,
  className = "",
  children,
}: {
  step?: string | number;
  title: string;
  subtitle?: string;
  done?: boolean;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-[24px] border border-[#e9edeb] bg-white p-5 ${className}`}>
      <header className="mb-4 flex items-start gap-3">
        {step !== undefined ? (
          <span
            className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold ${
              done ? "bg-[#1d5c4b] text-white" : "bg-[#f2f4f3] text-slate-600"
            }`}
          >
            {done ? <Check size={14} strokeWidth={2.5} /> : step}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] leading-tight font-semibold text-[#141a18]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p> : null}
        </div>
        {action ?? (done !== undefined ? <Status done={done} /> : null)}
      </header>
      {children}
    </section>
  );
}

export function Status({ done }: { done: boolean }) {
  if (!done) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-[#1d5c4b]">
      <Check size={13} strokeWidth={2.5} />
      Completato
    </span>
  );
}

export function Metric({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: "ok" | "warn" | "bad" }) {
  const color = tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : "text-[#141a18]";
  return (
    <div className="rounded-2xl bg-[#f5f7f6] px-3.5 py-3">
      <p className="text-[12px] text-slate-500">{label}</p>
      <p className={`mt-1 font-display text-[20px] leading-none font-semibold tabular-nums ${color}`}>
        {value}
        {unit ? <span className="ml-1 text-[12px] font-normal text-slate-500">{unit}</span> : null}
      </p>
    </div>
  );
}

export function FieldStep({
  label,
  value,
  unit,
  digits,
  step,
  min,
  max,
  center,
  onChange,
  resetLabel,
  onReset,
  hint,
  dense = false,
}: {
  label: string;
  value: number;
  unit: string;
  digits: number;
  step: number;
  min: number;
  max: number;
  center?: number;
  onChange: (value: number) => void;
  resetLabel?: string;
  onReset?: () => void;
  hint?: string;
  dense?: boolean;
}) {
  const clampValue = (raw: number) => Math.min(max, Math.max(min, Math.round(raw * 10) / 10));
  const next = (dir: number) => onChange(clampValue(value + dir * step));
  const span = Math.max(0.001, max - min);
  const pct = (v: number) => Math.min(1, Math.max(0, (v - min) / span));
  const at = (v: number) => `calc(10px + (100% - 20px) * ${pct(v)})`;
  const hasCenter = center !== undefined;
  const onTarget = hasCenter && Math.abs(value - center) < step / 2;
  const accent = !hasCenter || onTarget ? "#1d5c4b" : "#d48a1f";
  const from = hasCenter ? Math.min(value, center) : min;
  const to = hasCenter ? Math.max(value, center) : value;
  const delta = hasCenter ? value - center : 0;
  const deltaText = `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatNum(Math.abs(delta), digits)} ${unit}`.trim();

  if (dense) {
    return (
      <div className="rounded-lg bg-[#f6f8f7] px-1.5 py-1" title={hint ?? label}>
        <div className="flex items-center justify-between gap-1">
          <p className="truncate text-[11px] font-medium text-[#141a18]">{label}</p>
          <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#141a18]">
            {formatNum(value, digits)} {unit}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-0.5">
          <HoldButton small icon={<Minus size={12} strokeWidth={2.2} />} title={`Diminuisci ${label}`} onStep={() => next(-1)} />
          <div className="rx-track relative h-5 min-w-0 flex-1">
            <span className="absolute inset-x-[10px] top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#e3e9e6]" />
            <span
              className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full"
              style={{ left: at(from), width: `calc((100% - 20px) * ${pct(to) - pct(from)})`, backgroundColor: accent, opacity: 0.85 }}
            />
            {hasCenter ? (
              <span className="absolute top-1/2 h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#9fb2aa]" style={{ left: at(center) }} />
            ) : null}
            <input
              type="range"
              className="rx-slider"
              min={min}
              max={max}
              step={step}
              value={value}
              aria-label={label}
              aria-valuetext={`${formatNum(value, digits)} ${unit}`}
              onChange={(event) => onChange(clampValue(Number(event.target.value)))}
              style={{ ["--thumb" as string]: accent }}
            />
          </div>
          <HoldButton small icon={<Plus size={12} strokeWidth={2.2} />} title={`Aumenta ${label}`} onStep={() => next(1)} />
        </div>
      </div>
    );
  }

  return (
    <div className={dense ? "rounded-lg bg-[#f6f8f7] px-2 py-1 [&_button]:h-6 [&_button]:w-6" : "rounded-2xl bg-[#f6f8f7] px-3.5 pt-3 pb-2.5"} title={hint}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className={`truncate font-medium text-[#141a18] ${dense ? "text-[11px]" : "text-[13px]"}`}>{label}</p>
          {!dense && hasCenter ? (
            onTarget ? (
              <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#1d5c4b]">
                <Check size={12} strokeWidth={2.6} />
                Valore di riferimento
              </p>
            ) : onReset ? (
              <button
                type="button"
                onClick={onReset}
                title={resetLabel}
                className="mt-0.5 flex items-center gap-1.5 text-[11.5px] whitespace-nowrap text-[#9a5b0b]"
              >
                <span className="font-medium tabular-nums">{deltaText}</span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-[#141a18]">
                  {center === 0 ? "Riportare a 0" : `Riportare a ${formatNum(center, digits)}`}
                </span>
              </button>
            ) : (
              <p className="mt-0.5 text-[11.5px] font-medium tabular-nums text-[#9a5b0b]">{deltaText}</p>
            )
          ) : null}
        </div>
        <div className="flex shrink-0 items-center rounded-full bg-white p-0.5 shadow-[0_1px_2px_rgba(20,26,24,0.06)] ring-1 ring-[#e6ebe8]">
          <HoldButton icon={<Minus size={14} strokeWidth={2.2} />} title={`Diminuisci ${label}`} onStep={() => next(-1)} />
          <span className={`px-0.5 text-center font-display font-semibold tabular-nums text-[#141a18] ${dense ? "min-w-[46px] text-[12px]" : "min-w-[64px] text-[15px]"}`}>
            {formatNum(value, digits)}
            <span className="ml-0.5 text-[11px] font-normal text-slate-500">{unit}</span>
          </span>
          <HoldButton icon={<Plus size={14} strokeWidth={2.2} />} title={`Aumenta ${label}`} onStep={() => next(1)} />
        </div>
      </div>
      <div className={dense ? "rx-track relative mt-0.5 h-5" : "rx-track relative mt-2 h-6"}>
        <span className="absolute inset-x-[10px] top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#e3e9e6]" />
        <span
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-[background-color]"
          style={{ left: at(from), width: `calc((100% - 20px) * ${pct(to) - pct(from)})`, backgroundColor: accent, opacity: 0.85 }}
        />
        {hasCenter ? (
          <span
            className="absolute top-1/2 h-3.5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#9fb2aa]"
            style={{ left: at(center) }}
          />
        ) : null}
        <input
          type="range"
          className="rx-slider"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          aria-valuetext={`${formatNum(value, digits)} ${unit}`}
          onChange={(event) => onChange(clampValue(Number(event.target.value)))}
          style={{ ["--thumb" as string]: accent }}
        />
      </div>
      {dense ? null : <div className="flex justify-between px-[2px] text-[10.5px] tabular-nums text-slate-400">
        <span>
          {formatNum(min, digits)} {unit}
        </span>
        <span>
          {formatNum(max, digits)} {unit}
        </span>
      </div>}
    </div>
  );
}

function HoldButton({ icon, title, onStep, small = false }: { icon: ReactNode; title: string; onStep: () => void; small?: boolean }) {
  const step = useRef(onStep);
  const delay = useRef<number | null>(null);
  const repeat = useRef<number | null>(null);
  useEffect(() => {
    step.current = onStep;
  }, [onStep]);
  const stop = () => {
    if (delay.current !== null) window.clearTimeout(delay.current);
    if (repeat.current !== null) window.clearInterval(repeat.current);
    delay.current = null;
    repeat.current = null;
  };
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onPointerDown={(event) => {
        event.preventDefault();
        step.current();
        delay.current = window.setTimeout(() => {
          repeat.current = window.setInterval(() => step.current(), 70);
        }, 260);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      className={`grid shrink-0 place-items-center rounded-full text-[#3d4743] transition hover:bg-[#141a18] hover:text-white active:scale-95 ${small ? "h-6 w-6" : "h-8 w-8"}`}
    >
      {icon}
    </button>
  );
}

export function Guide({ text }: { text: string }) {
  return (
    <p className="flex shrink-0 items-start gap-3 rounded-[20px] bg-[#e6f1ec] px-4 py-2.5 text-[13px] leading-snug text-[#1f3b33]">
      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1d5c4b]">Obiettivo</span>
      <span className="pt-px">{text}</span>
    </p>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#e9edeb] bg-white px-4 py-3 sm:px-5">
      {children}
    </footer>
  );
}
