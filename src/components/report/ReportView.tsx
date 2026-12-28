"use client";

import { useEffect, useState } from "react";
import { ParameterImpactLab } from "@/components/atlas/ParameterImpactLab";
import { FlashcardCaseBridge } from "@/components/flashcards/FlashcardCaseBridge";
import { AequanLogo } from "@/components/brand/AequanLogo";
import { PillarRadarChart } from "@/components/report/PillarRadarChart";
import { SessionPlate } from "@/components/report/SessionPlate";
import { primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { getCase } from "@/data/cases";
import { PROFILE_LABEL } from "@/lib/osceEvaluation";
import { rejectLabel } from "@/lib/rejectAnalysis";
import { caseTargets, districtTeaching } from "@/data/districtTeaching";
import { deterministicDebrief, type TutorDebrief, type TutorRequest } from "@/lib/tutorDebrief";
import { formatNum } from "@/lib/number";
import { gridCutoff, toRoomGeometry } from "@/lib/rxGeometry";
import type { Dosimetry, Evaluation, ExposureShot, PillarStatus, RejectReason, Technique } from "@/types/rx";

export function ReportView({
  evaluation,
  shot,
  technique: techniqueProp = null,
  dosimetry: doseProp = null,
  shotCount,
  cumulativeDap,
  durationSec,
  caseTitle,
  caseId,
  sessionCode,
  savedAt,
  thumbnailId,
  onLibrary,
  onRepeat,
}: {
  evaluation: Evaluation;
  shot: ExposureShot | null;
  technique?: ExposureShot["technique"] | null;
  dosimetry?: ExposureShot["dosimetry"] | null;
  shotCount: number;
  cumulativeDap: number;
  durationSec: number;
  caseTitle: string;
  caseId: string;
  sessionCode: string;
  savedAt: string;
  thumbnailId?: string;
  onLibrary: () => void;
  onRepeat: () => void;
}) {
  const pillars = evaluation.pillars ?? [];
  const neverEvents = evaluation.neverEvents ?? [];
  const grade = evaluation.grade30 ?? evaluation.total;
  const score100 = evaluation.overallScore100 ?? Math.round((evaluation.total / Math.max(1, evaluation.max)) * 100);
  const band = evaluation.vademecumBand ?? evaluation.band;
  const passed = evaluation.passed ?? (!evaluation.blocked && evaluation.total >= 18);
  const profile = evaluation.contextProfile ?? "ambulatoriale_standard";
  const practice = evaluation.practice;
  const snapshot = practice?.finalSnapshotDataUrl;
  const technique = shot?.technique ?? techniqueProp;
  const dose = shot?.dosimetry ?? doseProp;
  const [studyOpen, setStudyOpen] = useState(false);
  const clock = `${String(Math.floor(durationSec / 60)).padStart(2, "0")}:${String(durationSec % 60).padStart(2, "0")}`;
  const di = dose?.di ?? 0;
  const tutorInput: TutorRequest = {
    caseTitle,
    contextProfile: profile,
    grade30: grade,
    overallScore100: score100,
    passed,
    vademecumBand: band,
    pillars,
    neverEvents,
    citations: evaluation.citations ?? [],
    telemetry: {
      projection: technique?.projection ?? "—",
      kvp: technique?.kvp ?? 0,
      mas: technique?.mas ?? 0,
      sid: technique?.dff ?? 0,
      di,
      dap: dose?.dapDGyCm2 ?? cumulativeDap,
      shots: shotCount,
      breathHeld: practice?.breathCommandGiven ?? null,
      foreignMetal: shot ? Boolean(shot.foreignMetal) : null,
    },
  };

  return (
    <div className="report-sheet min-h-dvh overflow-y-auto bg-[#eef1ef] text-[#141a18] rx-scroll">
      <article className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
        <header className="print-card rounded-[28px] border border-[#e9edeb] bg-white px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <AequanLogo variant="horizontal" />
              <p className="mt-3 text-[12px] font-medium tracking-wide text-[#1d5c4b]">Referto di valutazione OSCE · Tirocinio TSRM</p>
              <h1 className="mt-1 font-display text-[28px] leading-tight font-semibold tracking-[-0.02em]">{caseTitle}</h1>
              <p className="mt-1 text-[13px] text-slate-500">
                {savedAt || "Sessione corrente"} · {sessionCode || "senza codice"} · durata netta {clock}
              </p>
              <p className="mt-2 inline-flex rounded-full bg-[#e6f1ec] px-3 py-1 text-[12px] font-medium text-[#1d5c4b]">
                {PROFILE_LABEL[profile]}
              </p>
            </div>
            <div className="no-print flex flex-wrap gap-2">
              <button type="button" onClick={() => window.print()} className={secondaryBtn}>
                Stampare o esportare in PDF
              </button>
              <button type="button" onClick={onLibrary} className={primaryBtn}>
                Tornare agli scenari clinici
              </button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr]">
            <div>
              <p className="font-display text-[42px] leading-none font-semibold tabular-nums">
                {formatNum(grade, 1)}
                <span className="text-[22px] text-slate-400">/30</span>
              </p>
              <p className="mt-1 text-[13px] text-slate-500">{score100}/100 · {band}</p>
            </div>
            <div className={`flex items-center rounded-2xl px-4 py-3 text-[15px] font-semibold ${passed ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-rose-50 text-rose-800"}`}>
              {passed ? "IDONEO · PROVA SUPERATA" : "PROVA NON SUPERATA"}
              {neverEvents.length > 0 ? " (criticità maggiore)" : ""}
            </div>
          </div>
        </header>

        {neverEvents.length > 0 ? (
          <section className="print-card mt-3 rounded-[24px] border border-rose-200 bg-rose-50 px-5 py-4 text-rose-950">
            <h2 className="font-display text-[18px] font-semibold">Never Event · criticità maggiore</h2>
            <ul className="mt-2 space-y-2 text-[14px] leading-snug">
              {neverEvents.map((event) => (
                <li key={`${event.code}-${event.title}`}>
                  <span className="font-semibold">{event.title}.</span> {event.description}{" "}
                  <span className="text-rose-800">{event.reference}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="print-card rounded-[24px] border border-[#e9edeb] bg-white p-4">
            <h2 className="font-display text-[17px] font-semibold">Competenze valutate</h2>
            <p className="mt-1 text-[13px] leading-snug text-slate-500">Punteggio dei sei pilastri, con il peso attribuito dal profilo del caso e il rilievo che ha determinato l’esito.</p>
            {pillars.length > 0 ? <PillarRadarChart pillars={pillars} /> : <p className="mt-3 text-sm text-slate-500">Grafico non disponibile per questa sessione.</p>}
            <ul className="mt-2 space-y-2">
              {pillars.map((pillar) => (
                <li key={pillar.id}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="font-medium">{pillar.shortLabel}</span>
                    <span className="tabular-nums text-slate-500">{pillar.weight}% · {pillar.score}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#eef1ef]">
                    <div className="h-full rounded-full" style={{ width: `${pillar.score}%`, background: tone(pillar.status) }} />
                  </div>
                  <p className="mt-0.5 text-[12px] leading-snug text-slate-600">{pillar.keyFindings[0]}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="print-card rounded-[24px] border border-[#e9edeb] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[17px] font-semibold">Immagine acquisita</h2>
              <button type="button" className={`${primaryBtn} no-print`} onClick={() => setStudyOpen(true)}>
                Anatomia e simulazione dei parametri
              </button>
            </div>
            <SessionPlate inline={snapshot} thumbnailId={thumbnailId} />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-3">
              <Meta k="Proiezione" v={technique?.projection ?? "—"} />
              <Meta k="kVp" v={technique ? formatNum(technique.kvp, 0) : "—"} />
              <Meta k="mAs" v={technique ? formatNum(technique.mas, 1) : "—"} />
              <Meta k="DFF" v={technique ? `${formatNum(technique.dff, 0)} cm` : "—"} />
              <Meta k="EI / EI_T" v={dose ? `${formatNum(dose.ei, 0)} / ${formatNum(dose.eiTarget, 0)}` : "—"} />
              <Meta k="DI" v={dose ? `${di > 0 ? "+" : ""}${formatNum(di, 1)}` : "—"} tone={dose ? (Math.abs(di) > 3 ? "bad" : Math.abs(di) > 1 ? "warn" : "ok") : undefined} />
              <Meta k="DAP" v={dose ? `${formatNum(dose.dapDGyCm2, 2)} dGy·cm²` : `${formatNum(cumulativeDap, 2)}`} />
              <Meta k="Esposizioni" v={String(shotCount)} />
              <Meta k="Comando vocale" v={practice?.breathCommandGiven ? "Impartito" : practice?.breathCommandGiven === false ? "Non impartito" : "—"} />
              <Meta k="Oggetti metallici" v={shot ? (shot.foreignMetal ? "Residui nel fascio" : "Rimossi") : "—"} />
            </dl>
          </div>
        </section>

        <FlashcardCaseBridge
          sessionId={sessionCode || `${caseId}-${savedAt || "bozza"}`}
          district={getCase(caseId).district ?? "torace"}
          evaluation={evaluation}
        />

        <ExposureRationale technique={technique} dose={dose} breathHeld={practice?.breathCommandGiven ?? null} caseId={caseId} />

        <TutorCard input={tutorInput} />

        <section className="print-card mt-3 rounded-[24px] border border-[#e9edeb] bg-white p-4">
          <h2 className="font-display text-[17px] font-semibold">Riferimenti normativi e linee guida</h2>
          {(evaluation.citations ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Nessun riferimento documentale associato ai rilievi di questa sessione.</p>
          ) : (
            <ul className="mt-3 grid gap-2 md:grid-cols-2">
              {(evaluation.citations ?? []).map((item) => (
                <li key={item.id} className="rounded-2xl bg-[#f5f7f6] px-3 py-3">
                  <p className="text-[13px] font-semibold">{item.sourceTitle}</p>
                  <p className="mt-0.5 text-[12px] text-[#1d5c4b]">{item.reference}</p>
                  <p className="mt-1 text-[13px] leading-snug text-slate-700">{item.excerpt}</p>
                  <p className="mt-1 text-[13px] text-[#141a18]">{item.correctiveAction}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <details open className="print-card mt-3 rounded-[24px] border border-[#e9edeb] bg-white">
          <summary className="cursor-pointer px-4 py-3 font-display text-[17px] font-semibold">Item A–G, colloquio e analisi degli scarti</summary>
          <div className="px-4 pb-4">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="py-1 font-medium">Voce</th>
                  <th className="py-1 font-medium">Punteggio</th>
                  <th className="py-1 font-medium">Riferimento</th>
                  <th className="py-1 font-medium">Esito</th>
                </tr>
              </thead>
              <tbody>
                {evaluation.sections.length === 0 ? (
                  <tr>
                    <td className="py-2">Voto archiviato</td>
                    <td className="tabular-nums">{formatNum(evaluation.total, 1)}/{evaluation.max}</td>
                    <td>18/30</td>
                    <td>{evaluation.total >= 18 ? "Superato" : "Non superato"}</td>
                  </tr>
                ) : (
                  evaluation.sections.flatMap((section) =>
                    section.lines.map((line) => {
                      const ok = line.max <= 0 || line.points / line.max >= 0.7;
                      return (
                        <tr key={`${section.id}-${line.label}`} className="border-t border-[#eef1ef]">
                          <td className="py-1.5 pr-2">{section.id} · {line.label}</td>
                          <td className="tabular-nums">{formatNum(line.points, 1)}/{formatNum(line.max, 1)}</td>
                          <td>{formatNum(line.max, 1)}</td>
                          <td className={ok ? "text-[#1d5c4b]" : "text-rose-700"}>{ok ? "Conforme" : "Sotto soglia"}</td>
                        </tr>
                      );
                    }),
                  )
                )}
              </tbody>
            </table>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <h3 className="text-[13px] font-semibold">Colloquio con il paziente</h3>
                <p className="mt-1 text-[13px] leading-snug text-slate-600">
                  {practice?.chat
                    ? `${practice.chat.turns} scambi · tono ${practice.chat.tone ?? "non valutato"} · chiarezza ${practice.chat.clarityScore ?? "—"} · argomenti affrontati: ${Object.values(practice.chat.milestones).filter(Boolean).length}`
                    : "Colloquio non registrato per questa sessione."}
                </p>
              </div>
              <div>
                <h3 className="text-[13px] font-semibold">Analisi degli scarti</h3>
                <p className="mt-1 text-[13px] leading-snug text-slate-600">
                  {shotCount > 1
                    ? practice?.rejectReasons?.length
                      ? practice.rejectReasons.map((reason) => rejectLabel(reason as RejectReason)).join(", ")
                      : "Esposizioni multiple prive di motivazione registrata."
                    : "Esposizione singola: motivazione di scarto non richiesta."}
                  {practice?.correctiveAction ? ` Azione correttiva: ${practice.correctiveAction}` : ""}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[12px] text-slate-500">
              Punteggio Item A–G archiviato: {formatNum(evaluation.total, 1)}/{evaluation.max}. {evaluation.summary}
            </p>
          </div>
        </details>

        <section className="signature-box mt-3 hidden rounded-[24px] border border-[#141a18] px-4 py-4">
          <p className="text-[12px] tracking-wide text-slate-500 uppercase">Firme per il libretto di tirocinio</p>
          <div className="mt-6 grid gap-6 sm:grid-cols-3">
            <Sign label="Studente TSRM" />
            <Sign label="Tutor clinico di tirocinio" />
            <Sign label={`Data e codice verifica · ${sessionCode}`} />
          </div>
        </section>

        <div className="no-print mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onRepeat} className={secondaryBtn}>
            Ripetere il caso in modalità guidata
          </button>
        </div>
      </article>
      {studyOpen ? (
        <ParameterImpactLab
          clinical={getCase(caseId)}
          technique={technique}
          shot={shot}
          yourImageUrl={snapshot}
          thumbnailId={thumbnailId}
          onClose={() => setStudyOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** Nesso causa-effetto tra parametri impostati e riferimenti del caso. Commento: non modifica il punteggio. */
function rationaleOf(technique: Technique, dose: Dosimetry | null, breathHeld: boolean | null, caseId: string): { parameter: string; text: string }[] {
  const clinical = getCase(caseId);
  const teaching = districtTeaching(clinical);
  const { guide, kvp, grid } = caseTargets(clinical);
  const span = ([low, high]: [number, number]) => `${formatNum(low, 0)}–${formatNum(high, 0)}`;
  const rows: { parameter: string; text: string }[] = [];
  rows.push({
    parameter: `${formatNum(technique.kvp, 0)} kVp`,
    text:
      technique.kvp < kvp[0]
        ? `Tensione inferiore al riferimento di ${span(kvp)} kVp: ${teaching.lowKvp}.`
        : technique.kvp > kvp[1]
          ? `Tensione superiore al riferimento di ${span(kvp)} kVp: ${teaching.highKvp}.`
          : `Tensione compresa nel riferimento di ${span(kvp)} kVp: penetrazione e contrasto sono adeguati allo spessore ${teaching.of}.`,
  });
  if (dose) {
    rows.push({
      parameter: `${formatNum(technique.mas, 1)} mAs · DI ${dose.di > 0 ? "+" : ""}${formatNum(dose.di, 1)}`,
      text:
        dose.di > 1
          ? "Fluenza superiore al valore di riferimento: il rumore si riduce, ma ESD e DAP crescono in proporzione ai mAs senza un equivalente guadagno diagnostico."
          : dose.di < -1
            ? "Fluenza inferiore al valore di riferimento: aumenta il rumore quantico e si riduce la visibilità dei dettagli a basso contrasto."
            : "Fluenza prossima al valore di riferimento: rumore quantico e dose risultano bilanciati.",
    });
  }
  rows.push({
    parameter: `DFF ${formatNum(technique.dff, 0)} cm`,
    text:
      technique.dff < guide.sidCm[0]
        ? `Distanza inferiore al riferimento di ${span(guide.sidCm)} cm: aumentano ingrandimento geometrico, penombra e dose cutanea.`
        : technique.dff > guide.sidCm[1]
          ? `Distanza superiore al riferimento di ${span(guide.sidCm)} cm: a parità di mAs la fluenza si riduce con il quadrato della distanza e aumenta il rumore.`
          : `Distanza compresa nel riferimento di ${span(guide.sidCm)} cm: ingrandimento geometrico e penombra sono contenuti.`,
  });
  const gridIn = technique.gridMode !== "none";
  const cutoff = gridCutoff(toRoomGeometry(technique)).factor > 0.2;
  rows.push({
    parameter: gridIn ? `Griglia focalizzata ${technique.gridMode === "focused_180" ? 180 : 100} cm` : "Griglia non inserita",
    text:
      gridIn === grid
        ? grid
          ? cutoff
            ? "Griglia indicata, ma non allineata alla geometria del fascio: le lamelle assorbono radiazione primaria e producono grid cutoff, con perdita di uniformità."
            : "Scelta coerente con lo spessore del distretto: la griglia assorbe la radiazione diffusa e recupera contrasto."
          : "Scelta coerente con lo spessore ridotto del distretto: si evita un incremento di dose privo di beneficio."
        : `Scelta non coerente con il distretto: ${teaching.grid}.`,
  });
  const wide = technique.collW > guide.collWCm[1] || technique.collH > guide.collHCm[1];
  const narrow = technique.collW < guide.collWCm[0] || technique.collH < guide.collHCm[0];
  rows.push({
    parameter: `Campo ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm`,
    text: narrow
      ? `Campo inferiore al riferimento di ${span(guide.collWCm)}×${span(guide.collHCm)} cm: rischio di escludere ${teaching.include}.`
      : wide
        ? `Campo superiore al riferimento di ${span(guide.collWCm)}×${span(guide.collHCm)} cm: aumentano DAP e radiazione diffusa, con irradiazione di ${teaching.excess}.`
        : "Campo limitato al distretto: DAP e radiazione diffusa sono contenuti.",
  });
  if (breathHeld !== null) {
    rows.push({
      parameter: breathHeld ? "Comando vocale impartito" : "Comando vocale assente",
      text: breathHeld
        ? "L’immobilità durante l’esposizione previene l’artefatto cinetico e preserva la definizione dei margini."
        : `Esposizione senza comando: ${teaching.motion}.`,
    });
  }
  return rows;
}

function ExposureRationale({
  technique,
  dose,
  breathHeld,
  caseId,
}: {
  technique: Technique | null;
  dose: Dosimetry | null;
  breathHeld: boolean | null;
  caseId: string;
}) {
  if (!technique) return null;
  return (
    <section className="print-card mt-3 rounded-[24px] border border-[#e9edeb] bg-white p-4">
      <h2 className="font-display text-[17px] font-semibold">Effetto dei parametri su immagine e dose</h2>
      <dl className="mt-3 grid gap-2 md:grid-cols-2">
        {rationaleOf(technique, dose, breathHeld, caseId).map((row) => (
          <div key={row.parameter} className="rounded-2xl bg-[#f5f7f6] px-3 py-3">
            <dt className="text-[13px] font-semibold tabular-nums">{row.parameter}</dt>
            <dd className="mt-1 text-[13px] leading-snug text-slate-700">{row.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TutorCard({ input }: { input: TutorRequest }) {
  const [debrief, setDebrief] = useState<TutorDebrief | null>(null);
  const requestKey = JSON.stringify(input);
  useEffect(() => {
    let active = true;
    const body = JSON.parse(requestKey) as TutorRequest;
    const fallback = deterministicDebrief(body);
    fetch("/api/tutor-debrief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: requestKey,
    })
      .then((response) => (response.ok ? response.json() : fallback))
      .then((payload: TutorDebrief) => {
        if (active) setDebrief(payload?.summary ? payload : fallback);
      })
      .catch(() => {
        if (active) setDebrief(fallback);
      });
    return () => {
      active = false;
    };
  }, [requestKey]);

  return (
    <section className="print-card mt-3 rounded-[24px] border border-[#e9edeb] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-[17px] font-semibold">Commento del tutor</h2>
        <span className="rounded-full bg-[#f2f4f3] px-2 py-0.5 text-[11px] text-slate-600">
          {debrief?.source === "ai" ? "Commento assistito da AI" : "Commento generato dal motore di valutazione"}
        </span>
      </div>
      {debrief ? (
        <div className="mt-2 space-y-2 text-[14px] leading-relaxed">
          <p>{debrief.summary}</p>
          <p className="font-medium">Punti di forza</p>
          <ul className="list-disc pl-5">
            {debrief.strengths.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="font-medium">Obiettivi di miglioramento</p>
          <ul className="list-disc pl-5">
            {debrief.priorityImprovements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="text-[#1d5c4b]">{debrief.clinicalTakeaway}</p>
        </div>
      ) : (
        <p className="mt-3 h-16 animate-pulse rounded-xl bg-[#f3f5f4]" />
      )}
    </section>
  );
}

function Meta({ k, v, tone }: { k: string; v: string; tone?: "ok" | "warn" | "bad" }) {
  const color = tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : tone === "ok" ? "text-[#1d5c4b]" : "text-[#141a18]";
  return (
    <div className="rounded-xl bg-[#f5f7f6] px-2.5 py-2">
      <dt className="text-[11px] text-slate-500">{k}</dt>
      <dd className={`font-medium tabular-nums ${color}`}>{v}</dd>
    </div>
  );
}

function Sign({ label }: { label: string }) {
  return (
    <div>
      <div className="h-10 border-b border-[#141a18]" />
      <p className="mt-1 text-[12px]">{label}</p>
    </div>
  );
}

function tone(status: PillarStatus): string {
  if (status === "ottimo") return "#1d5c4b";
  if (status === "adeguato") return "#c9852a";
  return "#9b3a2f";
}
