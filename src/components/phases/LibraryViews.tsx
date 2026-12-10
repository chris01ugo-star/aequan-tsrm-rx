"use client";

import { CASES } from "@/data/cases";
import { PROFILE_LABEL } from "@/lib/osceEvaluation";
import { formatNum } from "@/lib/number";
import { SessionPlate } from "@/components/report/SessionPlate";
import { saveSessions, setProgressCase, type SavedSession } from "@/lib/sessionStore";
import { primaryBtn } from "@/components/ui/buttons";

export function ArchiveView({
  sessions,
  onOpen,
}: {
  sessions: SavedSession[];
  onOpen?: (session: SavedSession) => void;
}) {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-8 sm:py-8">
      <h2 className="font-display text-[30px] font-semibold text-[#141a18]">Archivio sessioni</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">
        Ogni scheda è un esame che hai chiuso su questo browser. Il referto non è solo il voto: dice quale gesto ha cambiato la lastra.
      </p>
      {sessions.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-sm text-slate-500">
          Nessun esame chiuso. Quando archivi la lastra, qui resta il referto con ciò che è successo in sala.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="grid gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm sm:grid-cols-[1.4fr_0.6fr_0.6fr_0.9fr_0.8fr] sm:items-center"
            >
              <span className="flex items-center gap-3 font-semibold text-[#141a18]">
                <SessionPlate thumbnailId={session.thumbnailId} compact />
                <span>
                {session.caseTitle}
                {onOpen ? (
                  <button type="button" onClick={() => onOpen(session)} className="mt-1 block text-[13px] font-medium text-[#1d5c4b]">
                    Apri referto
                  </button>
                ) : null}
                </span>
              </span>
              <span className="tabular-nums text-[#1d5c4b]">
                {formatNum(session.score, 1)} / {session.max}
              </span>
              <span className="tabular-nums text-slate-600">{session.shots} scatti</span>
              <span className="tabular-nums text-slate-600">{formatNum(session.cumulativeDap, 2)} dGy·cm²</span>
              <span className="text-xs text-slate-400">{session.savedAt}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const BANK = CASES.map((item) => ({
  id: item.id,
  title: item.title,
  detail: `${item.indication} · ${PROFILE_LABEL[item.contextProfile ?? "ambulatoriale_standard"]}`,
  status: "Attivo",
  ready: true,
}));

export function CaseBankView() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-8 sm:py-8">
      <h2 className="font-display text-[30px] font-semibold text-[#141a18]">Casi del corso</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">
        Dodici casi di radiologia convenzionale: torace, addome, rachide, spalla, polso, femore, piede e caviglia.
      </p>
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {BANK.map((item) => (
          <li key={item.id} className="rounded-2xl border border-[#e6eae8] bg-white p-5 shadow-sm">
            <p className="text-[12px] font-medium text-[#1d5c4b]">{item.id}</p>
            <h3 className="mt-1 font-display text-lg font-semibold text-[#141a18]">{item.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">{item.detail}</p>
            <p className={`mt-3 text-xs font-semibold ${item.ready ? "text-emerald-600" : "text-amber-600"}`}>
              {item.status}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReportHub({
  sessions,
  onOpenPractical,
}: {
  sessions: SavedSession[];
  onOpenPractical: () => void;
}) {
  const latest = sessions[0];
  const average =
    sessions.length === 0 ? 0 : sessions.reduce((sum, item) => sum + item.score, 0) / sessions.length;
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-8 sm:py-8">
      <h2 className="font-display text-[30px] font-semibold text-[#141a18]">Cosa hai imparato</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">
        Il voto arriva dopo la lastra. Apri una sessione per vedere quale scelta ha retto e quale va rifatta al turno dopo.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Sessioni" value={String(sessions.length)} />
        <Stat label="Voto medio" value={sessions.length ? formatNum(average, 1) : "—"} />
        <Stat label="Ultimo DAP" value={latest ? `${formatNum(latest.cumulativeDap, 2)}` : "—"} />
      </div>
      {latest ? (
        <article className="mt-4 rounded-2xl border border-[#e6eae8] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Ultima sessione</p>
          <h3 className="mt-1 font-display text-xl font-semibold">{latest.caseTitle}</h3>
          <p className="mt-2 font-display text-4xl font-semibold tabular-nums text-[#141a18]">
            {formatNum(latest.score, 1)}
            <span className="text-xl text-slate-400"> / {latest.max}</span>
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {latest.shots} scatti · {formatNum(latest.cumulativeDap, 2)} dGy·cm² · {latest.savedAt}
          </p>
        </article>
      ) : (
        <article className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-sm text-slate-500">
          Ancora nessun esame chiuso. Esegui un caso e archivia la lastra: qui compare cosa hai fatto.
          <button type="button" onClick={onOpenPractical} className={`${primaryBtn} mt-4`}>
            Apri simulazione
          </button>
        </article>
      )}
    </div>
  );
}

export function SettingsView() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
      <h2 className="font-display text-[30px] font-semibold text-[#141a18]">Impostazioni</h2>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        AEQUAN Imaging & Clinical Simulation è un ambiente universitario. Sessioni e ripassi flashcard restano nel browser, senza account clinico.
      </p>
      <article className="mt-4 rounded-2xl border border-[#e6eae8] bg-white p-5 shadow-sm">
        <h3 className="font-semibold">Dati locali</h3>
        <p className="mt-1 text-sm text-slate-500">Cancella archivio sessioni e avanzamento del caso in corso.</p>
        <button
          type="button"
          className={`${primaryBtn} mt-4`}
          onClick={() => {
            saveSessions([]);
            setProgressCase("");
            window.localStorage.removeItem("aequan.tirocinio.v2");
          }}
        >
          Azzera dati di questo browser
        </button>
      </article>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-[#e6eae8] bg-white p-5 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#141a18]">{value}</p>
    </article>
  );
}

export function AnalyticsView() {
  return <ReportHub sessions={[]} onOpenPractical={() => undefined} />;
}
