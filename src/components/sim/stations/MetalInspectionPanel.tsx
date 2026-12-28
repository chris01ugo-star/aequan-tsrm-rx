"use client";

import { useState } from "react";
import { primaryBtn } from "@/components/ui/buttons";
import { districtOf, districtTeaching } from "@/data/districtTeaching";
import type { BodyDistrict, CaseMetal, ClinicalCase, SimMode } from "@/types/rx";

type OutsideItem = { id: string; label: string };

const GLASSES: OutsideItem = { id: "glasses", label: "Occhiali tenuti in mano" };
const BELT: OutsideItem = { id: "belt", label: "Cintura con fibbia" };
const WATCH: OutsideItem = { id: "watch", label: "Orologio da polso" };

/** Oggetti presenti sul paziente ma esterni al campo di esposizione del distretto. */
const OUTSIDE: Record<BodyDistrict, OutsideItem[]> = {
  torace: [GLASSES, { id: "belt", label: "Cintura sotto l’ombelico" }],
  addome: [GLASSES, WATCH],
  rachide: [GLASSES, WATCH],
  spalla: [GLASSES, BELT],
  polso: [GLASSES, BELT],
  femore: [GLASSES, WATCH],
  piede: [GLASSES, BELT],
  caviglia: [GLASSES, BELT],
};

const LABEL: Record<string, string> = {
  necklace: "Catenina al collo",
  buttons: "Bottoni metallici della camicia",
  watch: "Orologio al polso",
};

type Row = { id: string; label: string; inBeam: boolean };

function joinIt(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

export function MetalInspectionPanel({
  mode,
  clinical,
  metals,
  removed,
  onCommit,
  onRestore,
}: {
  mode: SimMode;
  clinical: ClinicalCase;
  metals: CaseMetal[];
  removed: string[];
  onCommit: (ids: string[]) => void;
  onRestore: (id: string) => void;
}) {
  const guided = mode === "guided";
  const teaching = districtTeaching(clinical);
  const outside = OUTSIDE[districtOf(clinical)].filter((item) => !metals.some((metal) => metal.id === item.id));
  const removedSet = new Set(removed);
  const rows: Row[] = [
    ...metals.map((metal) => ({
      id: metal.id,
      label: LABEL[metal.id] ?? metal.label,
      inBeam: metal.inField,
    })),
    ...outside.map((item) => ({
      id: item.id,
      label: item.label,
      inBeam: false,
    })),
  ];
  const remaining = rows.filter((row) => row.inBeam && !removedSet.has(row.id));
  const tray = rows.filter((row) => removedSet.has(row.id));
  const pending = rows.filter((row) => !removedSet.has(row.id));
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState<"beam" | "all" | null>(null);
  const [note, setNote] = useState("");

  const scene = joinIt(rows.map((row) => row.label.toLowerCase()));

  const toggle = (id: string) => {
    setNote("");
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const ask = () => {
    if (!reason || picked.length === 0) return;
    if (!guided) {
      // In esame la scelta si registra senza riscontro: l'esito compare soltanto nel referto.
      onCommit(picked);
      setPicked([]);
      setReason(null);
      return;
    }
    const needed = new Set(remaining.map((row) => row.id));
    const missing = [...needed].filter((id) => !picked.includes(id));
    const extra = picked.filter((id) => !needed.has(id));
    if (reason !== "beam") {
      setNote(
        `Il criterio è la proiezione nel campo di esposizione, non la presenza dell’oggetto. Un metallo esterno al fascio ${teaching.on} non genera artefatti: la rimozione sistematica prolunga l’esame senza beneficio diagnostico.`,
      );
      return;
    }
    if (missing.length > 0 || extra.length > 0) {
      const outsideText =
        extra.length > 0
          ? `Non compresi nel fascio: ${joinIt(rows.filter((row) => extra.includes(row.id)).map((row) => row.label.toLowerCase()))}. La rimozione non modifica l’immagine.`
          : "";
      const missingText =
        missing.length > 0
          ? `La selezione è incompleta: almeno un oggetto metallico resta nel campo e può sovrapporsi a ${teaching.overlap}.`
          : "";
      setNote([outsideText, missingText].filter(Boolean).join(" "));
      return;
    }
    onCommit([...needed]);
    setPicked([]);
    setReason(null);
    setNote("");
  };

  const trayList = (
    <ul className="space-y-2">
      {tray.map((row) => (
        <li key={row.id} className="flex items-start justify-between gap-4">
          <span>
            <span className="block text-[14px] font-medium">{row.label}</span>
            {guided ? (
              <span className="mt-0.5 block text-[13px] text-slate-500">
                Nel campo avrebbe prodotto un artefatto radiopaco sovrapponibile a {teaching.overlap}.
              </span>
            ) : null}
          </span>
          <button type="button" onClick={() => onRestore(row.id)} className="shrink-0 text-[13px] text-slate-500 underline decoration-slate-300 underline-offset-2">
            Annulla rimozione
          </button>
        </li>
      ))}
    </ul>
  );

  if (guided ? remaining.length === 0 : pending.length === 0) {
    return (
      <div className="grid gap-4">
        <p className="text-[15px] leading-relaxed">
          {guided
            ? `Il campo di esposizione ${teaching.on} è libero da oggetti metallici. ${outside.length > 0 ? `Possono rimanere in sede, perché esterni al fascio: ${joinIt(outside.map((item) => item.label.toLowerCase()))}.` : ""}`
            : "Gli oggetti elencati sono stati rimossi e custoditi."}
        </p>
        {trayList}
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <p className="text-[15px] leading-relaxed">All’ispezione il paziente presenta: {scene}.</p>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[13px] text-slate-500">Oggetti da rimuovere</legend>
        {pending.map((row) => {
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
        <legend className="mb-2 text-[13px] text-slate-500">Criterio di rimozione</legend>
        {(
          [
            ["beam", "Rimozione degli oggetti compresi nel fascio: generano artefatti radiopachi sovrapposti all’anatomia in esame."],
            ["all", "Rimozione di ogni oggetto indossato, indipendentemente dal campo di esposizione."],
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
          Richiedere la rimozione
        </button>
      </div>
      {!guided && tray.length > 0 ? (
        <div>
          <p className="mb-2 text-[13px] text-slate-500">Oggetti rimossi e custoditi</p>
          {trayList}
        </div>
      ) : null}
    </div>
  );
}
