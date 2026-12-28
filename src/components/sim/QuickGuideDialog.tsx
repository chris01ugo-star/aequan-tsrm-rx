"use client";

import { useState } from "react";
import { ghostBtn } from "@/components/ui/buttons";

const TABS = [
  {
    id: "accettazione",
    label: "Accettazione",
    title: "Accettazione, identificazione e preparazione",
    points: [
      "Identificazione attiva: il paziente dichiara nome, cognome e data di nascita, da confrontare con richiesta e braccialetto. Previene l’esposizione della persona errata.",
      "Oggetti metallici: rimuovere quelli compresi nel fascio. Generano artefatti radiopachi che si sovrappongono all’anatomia in esame e impongono la ripetizione.",
      "Stato di gravidanza, lateralità e consenso si registrano prima dell’ingresso in sala, perché condizionano la giustificazione dell’esposizione.",
      "Postura, immobilità e comando respiratorio si illustrano in anticipo: un paziente istruito riduce il rischio di artefatto cinetico.",
    ],
  },
  {
    id: "sala",
    label: "Sala e consolle",
    title: "Posizionamento e parametri di esposizione",
    points: [
      "DFF: una distanza maggiore riduce ingrandimento geometrico e penombra; a parità di mAs riduce anche la fluenza al detettore.",
      "Collimazione del fascio: limitare il campo al distretto riduce il DAP e la radiazione diffusa, quindi migliora il contrasto.",
      "kVp e mAs: la tensione regola penetrazione e contrasto, il carico regola fluenza, rumore quantico e dose.",
      "Griglia antidiffusione: recupera contrasto nei distretti di spessore elevato (torace, addome, rachide, spalla, femore); in polso, piede e caviglia incrementa la dose senza beneficio.",
      "Fase respiratoria: apnea inspiratoria per il torace, espiratoria per addome e rachide lombosacrale, immobilità per gli arti.",
    ],
  },
  {
    id: "pacs",
    label: "PACS e referto",
    title: "Controllo di qualità e archiviazione",
    points: [
      "Verificare inclusione anatomica, simmetria, penetrazione, contrasto e assenza di artefatti secondo i criteri di correttezza anatomo-radiografica.",
      "Indice di esposizione (EI) e indice di deviazione (DI): un DI compreso tra −1 e +1 indica una fluenza prossima al valore di riferimento.",
      "La finestratura modifica la visualizzazione, non l’informazione acquisita: un difetto di posizionamento o di esposizione non si corregge al monitor.",
      "La ripetizione è giustificata soltanto da un difetto che compromette la risposta al quesito, poiché il DAP si somma.",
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
            Guida operativa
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
