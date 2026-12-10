"use client";

import { useState } from "react";
import { ghostBtn } from "@/components/ui/buttons";

const TABS = [
  {
    id: "accettazione",
    label: "Accettazione",
    title: "Accettazione e paziente",
    points: [
      "Identità e richiesta si confermano a voce: la lastra altrimenti finisce sul fascicolo sbagliato.",
      "Metalli nel campo coprono la base polmonare. Si tolgono prima di posizionare, non dopo lo scatto.",
      "Spalle avanti e apnea inspiratoria si spiegano ora. Allo scatto il paziente deve già sapere cosa fare.",
    ],
  },
  {
    id: "sala",
    label: "Sala e consolle",
    title: "Sala 3D e consolle",
    points: [
      "In piedi e in PA il cuore non si ingrandisce. Il supino, anche con la scritta PA, è un AP.",
      "180 cm, campo sul torace, marker DX. Poi esci: a porta aperta il fascio non parte, e non deve partire.",
      "110–125 kV, camere laterali, griglia inserita, un solo scatto durante l’apnea.",
    ],
  },
  {
    id: "pacs",
    label: "PACS e referto",
    title: "Controllo PACS e referto",
    points: [
      "Guarda apici, seni, clavicole e diaframma prima di dare un voto. Il preset cambia la finestra, non la geometria.",
      "Il quesito è un addensamento a destra. Segna ciò che vedi, non il titolo del caso.",
      "Archivia quando sai dire se la lastra risponde. Uno scatto in più senza motivo è dose.",
    ],
  },
] as const;

export function QuickGuideDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("accettazione");
  const current = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141a18]/40 p-3">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-guide-title"
        className="w-full max-w-lg rounded-[28px] bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-[#e6eae8] px-4 py-3">
          <h2 id="quick-guide-title" className="font-display text-[17px] font-semibold">
            Guida rapida
          </h2>
          <button type="button" onClick={onClose} className={ghostBtn}>
            Chiudi
          </button>
        </header>
        <div className="flex gap-1 px-4 pt-3">
          {TABS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md border px-2 py-1 text-[12px] ${
                tab === item.id
                  ? "border-[#1d5c4b] bg-[#e6f1ec] font-medium text-[#1d5c4b]"
                  : "border-[#e6eae8] text-[#3b4743]"
              }`}
            >
              {index + 1}. {item.label}
            </button>
          ))}
        </div>
        <div className="px-4 py-4">
          <p className="text-[13px] font-medium text-[#141a18]">{current.title}</p>
          <ol className="mt-2 space-y-1.5 text-[13px] leading-snug text-[#3b4743]">
            {current.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
