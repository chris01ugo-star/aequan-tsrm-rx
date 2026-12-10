"use client";

import { useState } from "react";
import type { CaseMetal, MetalZone, SimMode } from "@/types/rx";

const ZONES: { id: MetalZone; label: string }[] = [
  { id: "neck", label: "Collo" },
  { id: "chest", label: "Torace" },
  { id: "clothing", label: "Abbigliamento" },
  { id: "wrists", label: "Polsi" },
  { id: "pockets", label: "Tasche" },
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
  const tray = metals.filter((metal) => removedSet.has(metal.id));

  return (
    <div className="grid gap-6">
      <ul className="divide-y divide-[#eef1ef]">
        {ZONES.map((zone) => {
          const found = metals.filter((metal) => metal.zone === zone.id && !removedSet.has(metal.id));
          const seen = inspectedSet.has(zone.id);
          const active = open === zone.id;
          return (
            <li key={zone.id} className="py-3">
              <button
                type="button"
                onClick={() => {
                  onInspect(zone.id);
                  setOpen(active ? null : zone.id);
                }}
                className="flex w-full items-center justify-between text-left"
              >
                <span className="text-[15px] font-medium">{zone.label}</span>
                <span className={`text-[13px] ${seen && found.length === 0 ? "text-[#1d5c4b]" : "text-slate-500"}`}>
                  {!seen ? "Da controllare" : found.length === 0 ? "Libera" : "C’è un oggetto"}
                </span>
              </button>
              {active && found.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {found.map((metal) => (
                    <button
                      key={metal.id}
                      type="button"
                      onClick={() => {
                        onRemove(metal.id);
                        setOpen(null);
                      }}
                      className="h-9 rounded-full bg-[#e6f1ec] px-3 text-[13px] font-medium text-[#1d5c4b]"
                    >
                      Togli {metal.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div>
        <p className="text-[13px] text-slate-500">Oggetti custoditi</p>
        {tray.length === 0 ? (
          <p className="mt-2 text-[14px] text-slate-500">Nessuno, per ora.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {tray.map((metal) => (
              <li key={metal.id} className="flex items-center justify-between gap-3">
                <span className="text-[14px]">{metal.label}</span>
                <button type="button" onClick={() => onRestore(metal.id)} className="text-[13px] text-slate-500 underline decoration-slate-300 underline-offset-2">
                  Rimetti
                </button>
              </li>
            ))}
          </ul>
        )}
        {mode === "guided" ? (
          <p className="mt-3 text-[13px] leading-snug text-slate-500">Un oggetto lasciato nel fascio resta visibile sulla lastra.</p>
        ) : null}
      </div>
    </div>
  );
}
