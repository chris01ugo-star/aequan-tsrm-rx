"use client";

import { ghostBtn } from "@/components/ui/buttons";
import { DRL_CHEST_PA } from "@/lib/rxPhysics";
import { CASES } from "@/data/cases";
import { formatNum } from "@/lib/number";

const REFERENCES = CASES.flatMap((item) =>
  item.drlDap !== undefined && item.drlEsd !== undefined ? [{ id: item.id, title: item.title, dap: item.drlDap, esd: item.drlEsd }] : [],
);

export function DrlDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0f2744]/40 p-3 sm:items-center">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="drl-title"
        className="max-h-[calc(100dvh-24px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-[#141a18]"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="drl-title" className="font-display text-lg font-semibold">
            Principi di ottimizzazione e DRL
          </h2>
          <button type="button" onClick={onClose} className={ghostBtn}>
            Chiudi
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Livelli diagnostici di riferimento impiegati dal modello didattico. Non derivano da misure su
          un’apparecchiatura reale e non sostituiscono i DRL nazionali o locali.
        </p>
        <p className="mt-4 text-[13px] font-medium">Torace PA dell’adulto</p>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm tabular-nums">
          <Cell k="DAP" v={`${formatNum(DRL_CHEST_PA.dapDGyCm2, 2)} dGy·cm²`} />
          <Cell k="ESD" v={`${formatNum(DRL_CHEST_PA.esdMgy, 2)} mGy`} />
          <Cell k="EI" v={`${DRL_CHEST_PA.eiMin}–${DRL_CHEST_PA.eiMax}`} />
        </dl>
        <p className="mt-4 text-[13px] font-medium">Altri distretti</p>
        <table className="mt-1 w-full text-left text-[13px] tabular-nums">
          <thead className="text-[12px] text-slate-500">
            <tr>
              <th className="py-1 font-medium">Esame</th>
              <th className="py-1 font-medium">DAP (dGy·cm²)</th>
              <th className="py-1 font-medium">ESD (mGy)</th>
            </tr>
          </thead>
          <tbody>
            {REFERENCES.map((item) => (
              <tr key={item.id} className="border-t border-slate-100">
                <td className="py-1 pr-2">{item.title}</td>
                <td>{formatNum(item.dap, 2)}</td>
                <td>{formatNum(item.esd, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-4 space-y-2 text-sm text-[#141a18]">
          <li>Principio ALARA: la dose è la minima compatibile con un’immagine che risponde al quesito, non la minima in assoluto. Un’immagine sottoesposta impone la ripetizione e incrementa la dose complessiva.</li>
          <li>Il superamento di un DRL non è un limite di dose individuale: richiede la revisione di collimazione, parametri di esposizione, DFF e numero di ripetizioni.</li>
        </ul>
      </section>
    </div>
  );
}

function Cell({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2">
      <div className="text-[12px] text-slate-500">{k}</div>
      <div className="text-[#141a18]">{v}</div>
    </div>
  );
}
