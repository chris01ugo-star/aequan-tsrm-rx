"use client";

import { Check } from "lucide-react";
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
      className={`min-h-10 px-4 py-2 text-left text-[13px] leading-snug transition ${long ? "rounded-2xl" : "rounded-full"} ${
        on ? "bg-[#141a18] font-medium text-white" : "bg-[#f2f4f3] text-[#3b4743] hover:bg-[#e8ece9]"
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
              on ? "bg-[#141a18] font-medium text-white" : "text-slate-600 hover:text-[#141a18]"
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
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
        done ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#fdf3e3] text-[#9a5b0b]"
      }`}
    >
      {done ? "Completato" : "Da completare"}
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
}) {
  const next = (dir: number) => {
    const raw = Math.round((value + dir * step) * 10) / 10;
    onChange(Math.min(max, Math.max(min, raw)));
  };
  const span = Math.max(0.001, max - min);
  const marker = ((value - min) / span) * 100;
  const origin = center === undefined ? null : ((center - min) / span) * 100;
  return (
    <div className="py-1.5" title={hint}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] text-slate-600">{label}</span>
        <span className="font-display text-[15px] font-semibold tabular-nums text-[#141a18]">
          {formatNum(value, digits)}
          <span className="ml-0.5 text-[12px] font-normal text-slate-500">{unit}</span>
        </span>
        <HoldButton label="−" title={`Diminuisci ${label}`} onStep={() => next(-1)} />
        <HoldButton label="+" title={`Aumenta ${label}`} onStep={() => next(1)} />
        {onReset ? (
          <button
            type="button"
            title={resetLabel ?? "Reset"}
            aria-label={resetLabel ?? "Reset"}
            onClick={onReset}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] text-slate-500 hover:bg-[#f2f4f3] hover:text-[#141a18]"
          >
            ↺
          </button>
        ) : null}
      </div>
      <span className="relative mt-2 block h-1.5 rounded-full bg-[#eef1ef]">
        {origin !== null ? <span className="absolute top-[-3px] h-3 w-px bg-[#b7c2bd]" style={{ left: `${origin}%` }} /> : null}
        <span className="absolute inset-y-0 left-0 rounded-full bg-[#cfe3db]" style={{ width: `${marker}%` }} />
        <span
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1d5c4b] shadow"
          style={{ left: `${marker}%` }}
        />
      </span>
    </div>
  );
}

function HoldButton({ label, title, onStep }: { label: string; title: string; onStep: () => void }) {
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
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f2f4f3] text-[15px] text-[#141a18] transition hover:bg-[#e3e8e5]"
    >
      {label}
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
