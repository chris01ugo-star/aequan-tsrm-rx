"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { FlashcardDeckHub } from "@/components/flashcards/FlashcardDeckHub";
import { FlashcardStudySession } from "@/components/flashcards/FlashcardStudySession";
import { card, primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { formatNum } from "@/lib/number";

type Question = {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  image?: boolean;
};

const QUESTIONS: Question[] = [
  {
    id: "q1",
    prompt: "L’identificazione attiva, eseguita prima dell’ingresso in sala, ha lo scopo di:",
    options: [
      "Garantire la corrispondenza tra paziente, richiesta ed esame archiviato",
      "Calcolare i mAs in funzione del peso corporeo",
      "Stabilire l’indicazione alla griglia antidiffusione",
      "Sostituire la verifica della lateralità",
    ],
    answer: 0,
  },
  {
    id: "q2",
    prompt: "Nello schema di proiezione PA, l’opacità è localizzata:",
    options: [
      "Alla base del polmone destro, dal lato del marker DX",
      "Alla base del polmone sinistro, in sede retrocardiaca",
      "Nel mediastino, in sede mediana",
      "All’esterno del torace: corrisponde al marker",
    ],
    answer: 0,
    image: true,
  },
  {
    id: "q3",
    prompt: "Nel paziente adulto deambulante, la proiezione di riferimento per il torace è:",
    options: ["AP in clinostatismo", "PA in ortostatismo", "Laterale come unica incidenza", "AP lordotica di routine"],
    answer: 1,
  },
  {
    id: "q4",
    prompt: "Qual è la distanza fuoco-detettore (DFF) di riferimento per il torace PA?",
    options: ["100 cm", "120 cm", "150 cm", "180 cm"],
    answer: 3,
  },
  {
    id: "q5",
    prompt: "L’intervallo di tensione di riferimento per il torace PA digitale dell’adulto è:",
    options: ["50–70 kVp", "80–90 kVp", "110–125 kVp", "140–150 kVp"],
    answer: 2,
  },
  {
    id: "q6",
    prompt: "Nella radiografia standard del torace, il comando respiratorio corretto è:",
    options: ["Respiro libero", "Apnea espiratoria", "Apnea inspiratoria profonda", "Respirazione rapida durante l’esposizione"],
    answer: 2,
  },
  {
    id: "q7",
    prompt: "Nel torace PA dell’adulto la griglia antidiffusione deve essere:",
    options: ["Sempre rimossa", "Inserita, con rapporto elevato (es. 12:1)", "Impiegata soltanto sotto i 60 kVp", "Sostituita dalla macchia focale grossa"],
    answer: 1,
  },
  {
    id: "q8",
    prompt: "Per limitare la penombra geometrica sul parenchima polmonare è indicata:",
    options: ["Macchia focale fine", "Macchia focale grossa", "Distanza fuoco-detettore di 100 cm", "Collimazione alla massima ampiezza (43×43 cm)"],
    answer: 0,
  },
  {
    id: "q9",
    prompt: "Con il paziente supino, anche se in consolle è selezionata la proiezione PA, l’incidenza effettiva è:",
    options: ["Ancora un PA", "Un’incidenza laterale", "Un AP, con ingrandimento cardiaco", "Indipendente dal decubito"],
    answer: 2,
  },
  {
    id: "q10",
    prompt: "Il principio ALARA, applicato alla radiografia del torace, indica:",
    options: [
      "La dose più bassa possibile, anche se l’immagine non risponde al quesito",
      "La dose minima che risponde ancora al quesito clinico",
      "Eseguire sempre tre esposizioni e conservare la migliore",
      "Rimuovere la griglia per ridurre il DAP in ogni caso",
    ],
    answer: 1,
  },
];

const WHY: Record<string, string> = {
  q1: "L’identificazione attiva confronta i dati dichiarati dal paziente con richiesta e braccialetto. La sua omissione può determinare l’esposizione della persona errata, cioè una dose priva di giustificazione, o l’archiviazione dell’esame in un altro fascicolo.",
  q2: "Per convenzione l’immagine del torace si osserva come se il paziente fosse di fronte all’osservatore: il lato destro del paziente corrisponde alla sinistra dell’immagine, dove è proiettato il marker DX. L’opacità, posta sopra l’emidiaframma di quel lato, è localizzata alla base destra.",
  q3: "In proiezione PA il cuore è prossimo al detettore e l’ingrandimento geometrico è minimo. L’ortostatismo favorisce l’abbassamento del diaframma, l’espansione delle basi e la valutazione dei livelli liquidi.",
  q4: "A 180 cm il fascio è meno divergente e l’ingrandimento cardiaco è ridotto. A 100 cm l’ingrandimento geometrico può simulare una cardiomegalia e la dose cutanea aumenta.",
  q5: "Una tensione di 110–125 kVp penetra il mediastino e riduce il contrasto delle coste sovrapposte al parenchima. Sotto i 90 kVp la penetrazione è insufficiente e il compenso con i mAs incrementa ESD e DAP.",
  q6: "L’inspirazione profonda abbassa il diaframma, espande le basi e aumenta il contrasto aria-tessuti; l’apnea elimina l’artefatto cinetico durante l’esposizione.",
  q7: "Alle tensioni elevate la radiazione diffusa riduce il contrasto del parenchima. La griglia la assorbe prima del detettore: l’incremento di mAs richiesto è giustificato dal guadagno diagnostico, mentre un’immagine velata può imporre la ripetizione.",
  q8: "La penombra geometrica è proporzionale alla dimensione della macchia focale: quella fine preserva la definizione dei piccoli vasi. La macchia focale grossa è riservata ai distretti che richiedono un carico termico elevato.",
  q9: "In decubito supino il fascio attraversa il paziente in senso antero-posteriore, indipendentemente dalla selezione in consolle. La maggiore distanza tra cuore e detettore determina un ingrandimento geometrico.",
  q10: "Il principio ALARA richiede la dose minima compatibile con il risultato diagnostico. Una riduzione eccessiva aumenta il rumore quantico, compromette la risposta al quesito e può imporre la ripetizione.",
};

const COMPETENCES = [
  "Posizionamento del paziente",
  "Scelta dei parametri di esposizione",
  "Radioprotezione e principio ALARA",
  "Valutazione della qualità dell’immagine",
];

const STEPS = [
  { title: "Accesso", detail: "Struttura del percorso" },
  { title: "Valutazione teorica", detail: "10 domande" },
  { title: "Valutazione pratica", detail: "Casi clinici" },
  { title: "Autovalutazione", detail: "Competenze e obiettivi" },
  { title: "Valutazione finale", detail: "Riepilogo e registrazione" },
];

type Saved = {
  step: number;
  index: number;
  answers: Record<string, number>;
  self: number[];
  submitted: boolean;
};

const KEY = "aequan.tirocinio.v2";
const EMPTY: Saved = { step: 0, index: 0, answers: {}, self: [0, 0, 0, 0], submitted: false };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function parse(raw: string): Saved {
  if (!raw) return EMPTY;
  try {
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<Saved>) };
  } catch {
    return EMPTY;
  }
}

export function TirocinioView({
  practical,
  onStartPractical,
}: {
  practical: { score: number; max: number } | null;
  onStartPractical: () => void;
}) {
  const raw = useSyncExternalStore(subscribe, () => window.localStorage.getItem(KEY) ?? "", () => "");
  const state = useMemo(() => parse(raw), [raw]);
  const [tab, setTab] = useState<"percorso" | "flashcard">("percorso");
  const [queue, setQueue] = useState<string[] | null>(null);
  const patch = (next: Partial<Saved>) => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...state, ...next }));
    listeners.forEach((listener) => listener());
  };
  const answered = QUESTIONS.filter((item) => state.answers[item.id] !== undefined).length;
  const theoryDone = answered === QUESTIONS.length;
  const selfDone = state.self.every((value) => value > 0);
  const completed = [true, theoryDone, Boolean(practical), selfDone, state.submitted];

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <Hero done={completed.filter(Boolean).length} onStart={onStartPractical} />

      <div className="flex w-fit gap-1 rounded-full border border-[#e6eae8] bg-white p-1">
        <Tab on={tab === "percorso"} onClick={() => setTab("percorso")}>
          Percorso di tirocinio
        </Tab>
        <Tab on={tab === "flashcard"} onClick={() => setTab("flashcard")}>
          Ripasso flashcard
        </Tab>
      </div>

      {tab === "flashcard" ? <FlashcardDeckHub onStart={setQueue} /> : null}

      <div className={`${tab === "percorso" ? "grid" : "hidden"} items-start gap-6 lg:grid-cols-[250px_minmax(0,1fr)]`}>
        <aside className={`${card} p-5`}>
          <div className="flex items-start gap-3 border-b border-[#e6eae8] pb-4">
            <div>
              <p className="text-[15px] font-semibold">Tirocinio in Radiologia</p>
              <p className="text-[13px] text-slate-500">A.A. 2026/2027</p>
            </div>
          </div>
          <ol className="mt-4 flex gap-2 overflow-x-auto lg:flex-col lg:gap-1">
            {STEPS.map((step, index) => {
              const on = state.step === index;
              const done = completed[index] && !on;
              return (
                <li key={step.title} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => patch({ step: index })}
                    className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition ${
                      on ? "bg-[#e6f1ec]" : "hover:bg-[#f3f5f4]"
                    }`}
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[13px] font-semibold ${
                        on
                          ? "border-[#1d5c4b] bg-[#1d5c4b] text-white"
                          : done
                            ? "border-[#1d5c4b] bg-[#1d5c4b] text-white"
                            : "border-[#cfd8d4] bg-white text-slate-500"
                      }`}
                    >
                      {done ? <Check size={15} strokeWidth={2.5} /> : index + 1}
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className={`block text-[14px] font-semibold ${on ? "text-[#1d5c4b]" : "text-[#141a18]"}`}>
                        {step.title}
                      </span>
                      <span className="block text-[12px] text-slate-500">{step.detail}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        <section className={`${card} min-w-0 p-5 sm:p-7`}>
          {state.step === 0 ? (
            <Section
              step={0}
              title="Struttura del percorso"
              subtitle="Il percorso integra valutazione teorica, simulazione pratica e autovalutazione. Ogni simulazione si articola in quattro stazioni."
            >
              <ol className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Accettazione", "Identificazione attiva, verifica della richiesta, collaborazione, oggetti metallici e consenso."],
                  ["Sala RX", "Posizionamento, DFF, centratura e collimazione adeguati al distretto, marker di lateralità."],
                  ["Sala comandi", "kVp, mAs o AEC, griglia, macchia focale e comando vocale: contrasto, rumore e dose dipendono da queste scelte."],
                  ["Qualità e PACS", "Verifica dei criteri di correttezza e della risposta al quesito. Una ripetizione non motivata incrementa la dose."],
                ].map(([title, text], index) => (
                  <li key={title} className="rounded-xl border border-[#e6eae8] bg-[#f8fafd] p-4">
                    <p className="text-[12px] font-semibold text-[#1d5c4b]">{index + 1}</p>
                    <p className="mt-1 font-medium">{title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-sm text-slate-500">La simulazione è disponibile per dodici casi in otto distretti: torace, addome, rachide, spalla, polso, femore, piede e caviglia.</p>
              <Footer onNext={() => patch({ step: 1 })} />
            </Section>
          ) : null}

          {state.step === 1 ? (
            <Theory
              index={state.index}
              answers={state.answers}
              onAnswer={(id, option) => patch({ answers: { ...state.answers, [id]: option } })}
              onIndex={(index) => patch({ index })}
              onBack={() => patch({ step: 0 })}
              onDone={() => patch({ step: 2 })}
            />
          ) : null}

          {state.step === 2 ? (
            <Section step={2} title="Simulazione pratica" subtitle="Esecuzione completa dell’esame, dall’accettazione all’archiviazione. In modalità guidata ogni stazione illustra il nesso tra scelta tecnica, immagine e dose. La valutazione è disponibile dopo la consegna.">
              <div className="flex flex-col gap-4 rounded-xl border border-[#e6eae8] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-[18px] font-semibold">Caso 01 — Torace</p>
                  <p className="mt-0.5 text-sm text-slate-500 italic">Sospetta polmonite lobare destra</p>
                  <p className="mt-3 text-sm">
                    {practical ? (
                      <>
                        Ultimo esito:{" "}
                        <strong className="text-[#1d5c4b]">
                          {formatNum(practical.score, 1)} / {practical.max}
                        </strong>
                      </>
                    ) : (
                      <span className="text-slate-500">Non ancora svolto</span>
                    )}
                  </p>
                </div>
                <button type="button" onClick={onStartPractical} className={primaryBtn}>
                  {practical ? "Ripetere la simulazione" : "Avviare la simulazione"}
                  <ArrowRight size={16} />
                </button>
              </div>
              <Footer onBack={() => patch({ step: 1 })} onNext={() => patch({ step: 3 })} />
            </Section>
          ) : null}

          {state.step === 3 ? (
            <Section step={3} title="Autovalutazione delle competenze" subtitle="Scala di autonomia: 1, esecuzione con affiancamento del tutor; 3, esecuzione con supervisione; 5, esecuzione autonoma. Il dato orienta gli obiettivi formativi e non sostituisce la valutazione del tutor.">
              <ul className="divide-y divide-[#e6eae8] rounded-xl border border-[#e6eae8]">
                {COMPETENCES.map((label, index) => (
                  <li key={label} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-[15px]">{label}</span>
                    <span className="flex gap-1.5" role="radiogroup" aria-label={label}>
                      {[1, 2, 3, 4, 5].map((value) => {
                        const on = state.self[index] === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => patch({ self: state.self.map((item, i) => (i === index ? value : item)) })}
                            className={`h-9 w-9 rounded-lg border text-sm font-medium ${
                              on ? "border-[#1d5c4b] bg-[#1d5c4b] text-white" : "border-[#dde2e9] bg-white text-slate-600 hover:border-[#1d5c4b]"
                            }`}
                          >
                            {value}
                          </button>
                        );
                      })}
                    </span>
                  </li>
                ))}
              </ul>
              <Footer onBack={() => patch({ step: 2 })} onNext={() => patch({ step: 4 })} />
            </Section>
          ) : null}

          {state.step === 4 ? (
            <Final
              answers={state.answers}
              practical={practical}
              self={state.self}
              submitted={state.submitted}
              ready={theoryDone && Boolean(practical) && selfDone}
              onSubmit={() => patch({ submitted: true })}
              onBack={() => patch({ step: 3 })}
            />
          ) : null}
        </section>
      </div>

      {queue ? (
        <FlashcardStudySession
          cardIds={queue}
          onClose={() => setQueue(null)}
          onCases={() => {
            setQueue(null);
            onStartPractical();
          }}
        />
      ) : null}
    </div>
  );
}

function Tab({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-9 rounded-full px-4 text-[14px] font-medium transition ${
        on ? "bg-[#1d5c4b] text-white" : "text-slate-600 hover:bg-[#f3f5f4] hover:text-[#141a18]"
      }`}
    >
      {children}
    </button>
  );
}

function Theory({
  index,
  answers,
  onAnswer,
  onIndex,
  onBack,
  onDone,
}: {
  index: number;
  answers: Record<string, number>;
  onAnswer: (id: string, option: number) => void;
  onIndex: (index: number) => void;
  onBack: () => void;
  onDone: () => void;
}) {
  const question = QUESTIONS[index];
  const answeredCount = QUESTIONS.filter((item) => answers[item.id] !== undefined).length;
  const last = index === QUESTIONS.length - 1;

  return (
    <div>
      <header className="border-b border-[#eef0f3] pb-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[13px] text-slate-500">Sezione 2 di {STEPS.length}</p>
          <p className="text-[13px] text-slate-500">
            {answeredCount} di {QUESTIONS.length} risposte date
          </p>
        </div>
        <h2 className="mt-1 font-display text-[24px] font-semibold text-[#141a18]">Valutazione teorica</h2>
        <p className="mt-1 text-[15px] text-slate-600">Dieci quesiti sui fondamenti della tecnica radiografica, con il torace come distretto di riferimento. Ogni risposta è seguita dalla motivazione; le risposte sono modificabili fino all’invio.</p>
        <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Domande">
          {QUESTIONS.map((item, i) => {
            const on = i === index;
            const done = answers[item.id] !== undefined;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onIndex(i)}
                aria-label={`Domanda ${i + 1}`}
                aria-current={on ? "step" : undefined}
                className={`h-8 w-8 rounded-lg text-[13px] font-medium tabular-nums transition ${
                  on
                    ? "bg-[#1d5c4b] text-white"
                    : done
                      ? "bg-[#e6f1ec] text-[#1d5c4b] hover:bg-[#e2e8f0]"
                      : "border border-[#e3e7ed] text-slate-500 hover:border-[#c3cddb]"
                }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </header>

      <div className="mt-6 flex min-w-0 flex-col gap-4">
        <p id={`prompt-${question.id}`} className="w-full text-[18px] leading-snug font-semibold text-[#141a18]">
          <span className="mr-2 text-slate-400 tabular-nums">{index + 1}.</span>
          {question.prompt}
        </p>
        {question.image ? <ChestFigure /> : null}
        <div role="radiogroup" aria-labelledby={`prompt-${question.id}`} className="flex w-full min-w-0 flex-col gap-3">
          {question.options.map((option, optionIndex) => {
            const selected = answers[question.id] === optionIndex;
            return (
              <label
                key={option}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[15px] transition ${
                  selected ? "border-[#bcd2ee] bg-[#e6f1ec]" : "border-[#dfe6ef] bg-white hover:bg-[#f8fafd]"
                }`}
              >
                <input
                  type="radio"
                  name={question.id}
                  checked={selected}
                  onChange={() => onAnswer(question.id, optionIndex)}
                  className="h-[18px] w-[18px] shrink-0 accent-[#1d5c4b]"
                />
                <span className="min-w-0">{option}</span>
            </label>
          );
          })}
        </div>
        {answers[question.id] !== undefined ? (
          <p
            className={`rounded-xl px-4 py-3 text-[14px] leading-relaxed ${
              answers[question.id] === question.answer ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#fdf3e3] text-[#7a4a0c]"
            }`}
          >
            {answers[question.id] === question.answer ? "Risposta corretta. " : "Risposta non corretta. "}
            {WHY[question.id]}
          </p>
        ) : null}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" className={secondaryBtn} onClick={() => (index === 0 ? onBack() : onIndex(index - 1))}>
          <ArrowLeft size={16} />
          Indietro
        </button>
        <button
          type="button"
          className={primaryBtn}
          disabled={answers[question.id] === undefined}
          onClick={() => (last ? onDone() : onIndex(index + 1))}
        >
          {last ? "Concludi sezione" : "Avanti"}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}

function Final({
  answers,
  practical,
  self,
  submitted,
  ready,
  onSubmit,
  onBack,
}: {
  answers: Record<string, number>;
  practical: { score: number; max: number } | null;
  self: number[];
  submitted: boolean;
  ready: boolean;
  onSubmit: () => void;
  onBack: () => void;
}) {
  const correct = QUESTIONS.filter((item) => answers[item.id] === item.answer).length;
  const theory = correct * 2;
  const practice = practical ? Math.round((practical.score / practical.max) * 20) : 0;
  const total = theory + practice;
  const positive = total >= 24;
  const selfAvg = self.filter(Boolean).length ? self.reduce((a, b) => a + b, 0) / self.filter(Boolean).length : 0;
  const rows = [
    { label: "Conoscenze teoriche", value: correct, max: 10 },
    { label: "Lettura dell’immagine", value: QUESTIONS.filter((q) => q.image && answers[q.id] === q.answer).length * 10, max: 10 },
    { label: "Procedure e protocolli", value: practical ? Math.round((practical.score / practical.max) * 10) : 0, max: 10 },
    { label: "Competenze trasversali", value: Math.round(selfAvg * 2), max: 10 },
  ];

  return (
    <Section step={4} title="Valutazione finale" subtitle="Riepilogo delle sezioni. L’invio registra la valutazione su questo dispositivo.">
      <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)]">
        <div className="rounded-xl border border-[#e6eae8] bg-[#f8fafd] p-5">
          <p className="text-[13px] text-slate-500">Punteggio complessivo</p>
          <p className="mt-1 font-display text-[44px] leading-none font-semibold tabular-nums">
            {total}
            <span className="text-[22px] text-slate-400"> / 40</span>
          </p>
          <p
            className={`mt-4 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${
              !ready
                ? "border-slate-200 bg-white text-slate-500"
                : positive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
            }`}
          >
            {ready && positive ? <Check size={15} /> : null}
            {!ready ? "Sezioni incomplete" : positive ? "Positivo" : "Da consolidare"}
          </p>
        </div>
        <div>
          <p className="text-[14px] font-semibold">Dettaglio per ambito</p>
          <ul className="mt-3 space-y-4">
            {rows.map((row) => (
              <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 text-sm">
                <span>{row.label}</span>
                <span className="font-medium tabular-nums">
                  {row.value} / {row.max}
                </span>
                <span className="col-span-2 h-2 overflow-hidden rounded-full bg-[#e6ecf3]">
                  <span className="block h-full rounded-full bg-[#1d5c4b]" style={{ width: `${(row.value / row.max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {submitted ? (
        <p className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Valutazione registrata su questo dispositivo. Il riepilogo resta consultabile in questa sezione.
        </p>
      ) : null}
      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" className={secondaryBtn} onClick={onBack}>
          <ArrowLeft size={16} />
          Indietro
        </button>
        <button type="button" className={primaryBtn} disabled={!ready || submitted} onClick={onSubmit}>
          {submitted ? "Registrata" : "Registrare la valutazione"}
          {submitted ? <Check size={16} /> : <ArrowRight size={16} />}
        </button>
      </div>
    </Section>
  );
}

function Section({ step, title, subtitle, children }: { step: number; title: string; subtitle: string; children: ReactNode }) {
  return (
    <div>
      <header className="mb-6 border-b border-[#eef0f3] pb-5">
        <p className="text-[13px] text-slate-500">
          Sezione {step + 1} di {STEPS.length}
        </p>
        <h2 className="mt-1 font-display text-[24px] font-semibold text-[#141a18]">{title}</h2>
        <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-slate-600">{subtitle}</p>
      </header>
      {children}
    </div>
  );
}

function Footer({ onBack, onNext }: { onBack?: () => void; onNext: () => void }) {
  return (
    <div className="mt-6 flex items-center justify-between gap-3">
      {onBack ? (
        <button type="button" className={secondaryBtn} onClick={onBack}>
          <ArrowLeft size={16} />
          Indietro
        </button>
      ) : (
        <span />
      )}
      <button type="button" className={primaryBtn} onClick={onNext}>
        Avanti
        <ArrowRight size={16} />
      </button>
    </div>
  );
}

function Hero({ done, onStart }: { done: number; onStart: () => void }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#e6eae8] bg-gradient-to-r from-[#fafbfc] via-[#f1f4f8] to-[#e6ecf3]">
      <Colonnade />
      <div className="relative flex items-center gap-5 px-6 py-8 sm:px-10 sm:py-10">
        <span className="hidden h-16 w-[2px] bg-[#c9a35c] sm:block" />
        <div className="max-w-xl">
          <h1 className="font-display text-[30px] leading-tight font-semibold text-[#141a18] sm:text-[36px]">
            Tecnica radiografica convenzionale
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
            Simulazione dell’esame in otto distretti anatomici: accettazione, posizionamento, esposizione e controllo di qualità. Ogni scelta tecnica determina un effetto misurabile su immagine e dose.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={onStart} className={primaryBtn}>
              Avviare la simulazione guidata
              <ArrowRight size={16} />
            </button>
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/80">
              <div className="h-full rounded-full bg-[#1d5c4b]" style={{ width: `${(done / STEPS.length) * 100}%` }} />
            </div>
            <span className="text-[13px] text-slate-600">
              {done} di {STEPS.length} sezioni completate
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Colonnade() {
  return (
    <svg
      viewBox="0 0 520 200"
      preserveAspectRatio="xMaxYMid slice"
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-[62%] opacity-50 [mask-image:linear-gradient(to_right,transparent,black_35%)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="stone" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f4f7fb" />
          <stop offset="1" stopColor="#c6d4e6" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="520" height="200" fill="#dbe5f1" />
      <rect x="0" y="14" width="520" height="14" fill="url(#stone)" />
      {Array.from({ length: 7 }, (_, i) => {
        const x = 20 + i * 74;
        return (
          <g key={i}>
            <path d={`M${x + 14} 200 V82 A30 30 0 0 1 ${x + 74} 82 V200`} fill="#9cc3b5" opacity="0.55" />
            <rect x={x} y="40" width="16" height="160" fill="url(#stone)" />
            <rect x={x - 3} y="36" width="22" height="8" fill="#eef3f9" />
          </g>
        );
      })}
      <rect x="0" y="184" width="520" height="16" fill="#e9eff7" />
      {Array.from({ length: 26 }, (_, i) => (
        <rect key={i} x={8 + i * 20} y="168" width="6" height="16" rx="3" fill="#cfdbea" />
      ))}
      <rect x="0" y="164" width="520" height="5" fill="#eef3f9" />
    </svg>
  );
}

function ChestFigure() {
  return (
    <figure className="w-full max-w-[360px] overflow-hidden rounded-xl border border-slate-200/80 bg-black">
      <svg viewBox="0 0 280 210" className="block h-auto max-h-[210px] w-full" role="img" aria-label="Schema di radiografia PA: marker DX a sinistra dell'immagine e opacità alla base di quel lato">
        <rect width="280" height="210" fill="#050505" />
        <path d="M48 40 C70 28 100 36 118 70 C128 100 124 150 110 176 C78 188 46 160 40 110 C36 70 40 48 48 40 Z" fill="#1a1a1a" stroke="#3a3a3a" />
        <path d="M232 40 C210 28 180 36 162 70 C152 100 156 150 170 176 C202 188 234 160 240 110 C244 70 240 48 232 40 Z" fill="#1a1a1a" stroke="#3a3a3a" />
        <path d="M128 78 C140 70 156 78 162 100 C168 128 160 156 146 168 C132 156 122 128 124 100 C126 86 128 78 128 78 Z" fill="#8d8d8d" />
        <ellipse cx="78" cy="150" rx="28" ry="16" fill="#d8d8d8" opacity="0.9" />
        <text x="36" y="168" fill="#f2f2f2" fontSize="14" fontFamily="sans-serif">DX</text>
        <path d="M70 176 Q140 196 210 176" fill="none" stroke="#6a6a6a" strokeWidth="3" />
      </svg>
      <figcaption className="border-t border-white/10 bg-[#111827] px-3 py-1.5 text-xs text-slate-300">
        Schema PA. Il marker DX identifica il lato destro del paziente, proiettato a sinistra dell’immagine.
      </figcaption>
    </figure>
  );
}
