"use client";

import { useState } from "react";
import { primaryBtn } from "@/components/ui/buttons";
import type { CaseMetal, SimMode } from "@/types/rx";

const DISTRACTORS = [
  {
    id: "glasses",
    label: "Occhiali tenuti in mano",
    prose: "gli occhiali li tiene in mano",
    outside: "Gli occhiali sono fuori dal torace: toglierli non cambia la lastra.",
  },
  {
    id: "belt",
    label: "Cintura sotto l’ombelico",
    prose: "la cintura è sotto l’ombelico",
    outside: "La cintura resta sotto i seni costofrenici se collimi sul polmone.",
  },
] as const;

const SEEN: Record<string, { label: string; prose: string; ifLeft: string }> = {
  necklace: {
    label: "Catenina al collo",
    prose: "al collo ha una catenina",
    ifLeft: "Sarebbe un tratto bianco sugli apici.",
  },
  buttons: {
    label: "Bottoni metallici della camicia",
    prose: "la camicia ha bottoni metallici",
    ifLeft: "Sarebbero dischetti bianchi davanti al polmone.",
  },
  watch: {
    label: "Orologio al polso",
    prose: "al polso porta l’orologio",
    ifLeft: "Con le braccia sul bordo del detettore il polso entra nel campo.",
  },
};

type Row = { id: string; label: string; inBeam: boolean };

function joinIt(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

export function MetalInspectionPanel({
  mode,
  metals,
  removed,
  onCommit,
  onRestore,
}: {
  mode: SimMode;
  metals: CaseMetal[];
  removed: string[];
  onCommit: (ids: string[]) => void;
  onRestore: (id: string) => void;
}) {
  const removedSet = new Set(removed);
  const rows: Row[] = [
    ...metals.map((metal) => ({
      id: metal.id,
      label: SEEN[metal.id]?.label ?? metal.label,
      inBeam: metal.inField,
    })),
    ...DISTRACTORS.filter((item) => !metals.some((metal) => metal.id === item.id)).map((item) => ({
      id: item.id,
      label: item.label,
      inBeam: false,
    })),
  ];
  const remaining = rows.filter((row) => row.inBeam && !removedSet.has(row.id));
  const tray = metals.filter((metal) => removedSet.has(metal.id));
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState<"beam" | "all" | null>(null);
  const [note, setNote] = useState("");

  const scene = joinIt([
    ...metals.map((metal) => SEEN[metal.id]?.prose ?? metal.label.toLowerCase()),
    ...DISTRACTORS.map((item) => item.prose),
  ]);

  const toggle = (id: string) => {
    setNote("");
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const ask = () => {
    if (!reason || picked.length === 0) return;
    const needed = new Set(remaining.map((row) => row.id));
    const missing = [...needed].filter((id) => !picked.includes(id));
    const extra = picked.filter((id) => !needed.has(id));
    if (reason !== "beam") {
      setNote("Non devi spogliarlo di tutto. Togli il metallo che il fascio del torace attraversa: il resto non compare su questa lastra.");
      return;
    }
    if (missing.length > 0 || extra.length > 0) {
      const outside = DISTRACTORS.find((item) => extra.includes(item.id));
      const left = missing.length > 0 ? " Ne hai lasciato almeno uno tra collo, camicia e polsi." : "";
      setNote(`${outside ? outside.outside : "Hai segnato anche qualcosa che non entra nel fascio."}${left}`);
      return;
    }
    onCommit([...needed]);
    setPicked([]);
    setReason(null);
    setNote("");
  };

  if (remaining.length === 0) {
    return (
      <div className="grid gap-4">
        <p className="text-[15px] leading-relaxed">
          Il campo del torace è libero. {mode === "guided" ? "Occhiali e cintura possono restare: non cadono sul polmone." : "Fuori dal fascio non hai tolto nulla."}
        </p>
        <ul className="space-y-2">
          {tray.map((metal) => (
            <li key={metal.id} className="flex items-start justify-between gap-4">
              <span>
                <span className="block text-[14px] font-medium">{SEEN[metal.id]?.label ?? metal.label}</span>
                <span className="mt-0.5 block text-[13px] text-slate-500">{SEEN[metal.id]?.ifLeft}</span>
              </span>
              <button type="button" onClick={() => onRestore(metal.id)} className="shrink-0 text-[13px] text-slate-500 underline decoration-slate-300 underline-offset-2">
                Rimetti
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <p className="text-[15px] leading-relaxed">È ancora vestito: {scene}.</p>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[13px] text-slate-500">Cosa gli chiedi di togliere</legend>
        {rows.filter((row) => !removedSet.has(row.id)).map((row) => {
          const on = picked.includes(row.id);
          return (
            <button
              key={row.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(row.id)}
              className={`rounded-2xl px-4 py-3 text-left text-[14px] ${
                on ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "bg-[#f6f8f7] text-[#141a18] hover:bg-[#eef2f0]"
              }`}
            >
              {row.label}
            </button>
          );
        })}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[13px] text-slate-500">Perché proprio quelli</legend>
        {(
          [
            ["beam", "Il metallo nel fascio fa un’ombra bianca e può coprire la polmonite."],
            ["all", "Si toglie qualunque cosa indossi, anche se resta fuori dal torace."],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={reason === id}
            onClick={() => {
              setNote("");
              setReason(id);
            }}
            className={`rounded-2xl px-4 py-3 text-left text-[14px] leading-snug ${
              reason === id ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "bg-[#f6f8f7] text-[#141a18] hover:bg-[#eef2f0]"
            }`}
          >
            {label}
          </button>
        ))}
      </fieldset>
      {note ? <p className="text-[14px] leading-snug text-[#7a4a0c]">{note}</p> : null}
      <div>
        <button type="button" className={primaryBtn} disabled={!reason || picked.length === 0} onClick={ask}>
          Chiediglielo
        </button>
      </div>
    </div>
  );
}
