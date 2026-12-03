"use client";

import { useState } from "react";
import type { CaseMetal, MetalZone, SimMode } from "@/types/rx";

const ZONES: { id: MetalZone; label: string; className: string }[] = [
  { id: "neck", label: "Collo", className: "left-1/2 top-[20%] -translate-x-1/2" },
  { id: "chest", label: "Torace anteriore", className: "left-1/2 top-[34%] -translate-x-1/2" },
  { id: "clothing", label: "Abbigliamento", className: "left-1/2 top-[46%] -translate-x-1/2" },
  { id: "wrists", label: "Polsi", className: "left-[18%] top-[48%] -translate-x-1/2" },
  { id: "pockets", label: "Tasche", className: "left-1/2 top-[64%] -translate-x-1/2" },
  { id: "ankles", label: "Caviglie", className: "left-1/2 top-[82%] -translate-x-1/2" },
];

export function MetalInspectionPanel({
  mode,
  metals,
  inspected,
  removed,
  onInspect,
  onRemove,
  onRestore,
}: {
  mode: SimMode;
  metals: CaseMetal[];
  inspected: MetalZone[];
  removed: string[];
  onInspect: (zone: MetalZone) => void;
  onRemove: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const [open, setOpen] = useState<MetalZone | null>(null);
  const removedSet = new Set(removed);
  const inspectedSet = new Set(inspected);
  const pending = ZONES.filter((zone) => !inspectedSet.has(zone.id)).length;
  const tray = metals.filter((metal) => removedSet.has(metal.id));

  return (
    <div className="grid items-start gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <div className="relative mx-auto h-[320px] w-[200px]">
          <Gown />
          {ZONES.map((zone) => {
            const found = metals.filter((metal) => metal.zone === zone.id && !removedSet.has(metal.id));
            const seen = inspectedSet.has(zone.id);
            return (
              <ZoneButton
                key={zone.id}
                zone={zone}
                open={open === zone.id}
                revealed={seen && found.length > 0}
                found={found}
                onInspect={() => {
                  onInspect(zone.id);
                  setOpen(zone.id);
                }}
                onRemove={(id) => {
                  onRemove(id);
                  setOpen(null);
                }}
              />
            );
          })}
        </div>
        {mode === "guided" ? (
          <p className="mt-2 text-center text-[12px] text-slate-500">
            {pending === 0 ? "Zone verificate" : `${pending} ${pending === 1 ? "zona ancora da verificare" : "zone ancora da verificare"}`}
          </p>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="text-[12px] font-medium tracking-[0.04em] text-slate-500 uppercase">Vassoio oggetti personali custoditi</p>
        {tray.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-[#e3e8e5] px-3 py-4 text-[13px] text-slate-500">Nessun oggetto riposto.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {tray.map((metal) => (
              <li key={metal.id} className="flex items-center justify-between gap-2 rounded-2xl bg-[#f5f7f6] px-3 py-2">
                <span className="text-[13px] font-medium text-[#141a18]">{metal.label}</span>
                <button type="button" onClick={() => onRestore(metal.id)} className="text-[12px] text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-[#141a18]">
                  Annulla
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
          Un oggetto lasciato addosso e nel fascio resta visibile sulla radiografia.
        </p>
      </div>
    </div>
  );
}

function ZoneButton({
  zone,
  open,
  revealed,
  found,
  onInspect,
  onRemove,
}: {
  zone: (typeof ZONES)[number];
  open: boolean;
  revealed: boolean;
  found: CaseMetal[];
  onInspect: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className={`absolute ${zone.className}`}>
      <button
        type="button"
        onClick={onInspect}
        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${
          revealed ? "border-[#e8c48a] bg-[#fdf3e3] text-[#7a4a0c]" : "border-[#e3e8e5] bg-white text-[#3d4743]"
        }`}
      >
        {zone.label}
      </button>
      {open ? (
        <div className="absolute top-7 left-1/2 z-20 w-[190px] -translate-x-1/2 rounded-2xl border border-[#e9edeb] bg-white p-3 text-left shadow-[0_10px_30px_rgba(20,26,24,0.08)]">
          {found.length === 0 ? (
            <p className="text-[12px] text-[#1d5c4b]">Zona libera</p>
          ) : (
            <div className="space-y-2">
              {found.map((metal) => (
                <div key={metal.id}>
                  <p className="text-[13px] font-medium text-[#141a18]">{metal.label}</p>
                  <button
                    type="button"
                    onClick={() => onRemove(metal.id)}
                    className="mt-1 text-left text-[12px] text-[#1d5c4b] underline decoration-[#cfe3db] underline-offset-2"
                  >
                    Fai rimuovere e riponi nel vassoio
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Gown() {
  return (
    <svg viewBox="0 0 200 320" className="h-full w-full" aria-hidden="true">
      <ellipse cx="100" cy="308" rx="46" ry="8" fill="#e7eeeb" />
      <path d="M62 118 C48 150 36 190 34 230" stroke="#f3e6dc" strokeWidth="16" strokeLinecap="round" fill="none" />
      <path d="M138 118 C152 150 164 190 166 230" stroke="#f3e6dc" strokeWidth="16" strokeLinecap="round" fill="none" />
      <path d="M78 300 V150 C78 112 88 96 100 96 C112 96 122 112 122 150 V300 Z" fill="#f7faf8" stroke="#d5e3dc" />
      <path d="M78 148 C78 132 88 124 100 124 C112 124 122 132 122 148 V210 H78 Z" fill="#e7f2ec" />
      <path d="M86 124 H114 L108 146 H92 Z" fill="#f7faf8" stroke="#d5e3dc" />
      <circle cx="100" cy="58" r="26" fill="#f3e6dc" />
      <path d="M76 56 C78 30 122 30 124 56 C116 48 84 48 76 56 Z" fill="#3d4743" />
      <path d="M74 168 H126" stroke="#c5d5cc" strokeWidth="1.4" strokeDasharray="3 3" />
      <circle cx="34" cy="228" r="8" fill="#f3e6dc" />
      <circle cx="166" cy="228" r="8" fill="#f3e6dc" />
    </svg>
  );
}
