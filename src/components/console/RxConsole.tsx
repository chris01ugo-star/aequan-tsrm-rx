"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArchiveView, CaseBankView, ReportHub, SettingsView } from "@/components/phases/LibraryViews";
import { CaseLibrary } from "@/components/library/CaseLibrary";
import { ReportView } from "@/components/report/ReportView";
import { DashboardShell, type DashView } from "@/components/shell/DashboardShell";
import {
  INITIAL_ACCEPTANCE,
  INITIAL_QUALITY,
  practiceRecord,
  readPacsTools,
  resetPacsTools,
  unremovedFieldMetals,
  expectedDistrict,
  modalityRecognized,
  type Acceptance,
  type QualityReview,
  type StationId,
} from "@/components/sim/examSession";
import { ImageStudioDialog } from "@/components/sim/ImageStudioDialog";
import { QuickGuideDialog } from "@/components/sim/QuickGuideDialog";
import { SimulationScreen } from "@/components/sim/SimulationScreen";
import { TirocinioView } from "@/components/valutazione/TirocinioView";
import { CASES, DEFAULT_TECHNIQUE, getCase } from "@/data/cases";
import { evaluateExam, presentArtifacts } from "@/lib/evaluation";
import { evaluationFromArchive } from "@/lib/osceEvaluation";
import { armCasePlates, casePlatesReady, hydrateImageStore } from "@/lib/imageStore";
import { formatClock } from "@/lib/number";
import { clampTechnique } from "@/lib/rxGeometry";
import {
  aecBlocksExposure,
  analyzeTechnique,
  DEFAULT_WINDOW,
  renderLatent,
  techniqueForExposure,
} from "@/lib/rxPhysics";
import {
  getProgressSnapshot,
  getSessionSnapshot,
  readSessions,
  saveSessions,
  setProgressCase,
  subscribeProgress,
  subscribeSessions,
  type SavedSession,
} from "@/lib/sessionStore";
import { setUnremovedMetals } from "@/lib/foreignMetal";
import { renderPlateExposure } from "@/lib/universalRxEngine";
import type { ArtifactClaim, Evaluation, ExamConduct, ExposureShot, GrayWindow, RejectReason, SimMode, Technique } from "@/types/rx";
import { snapshotLatent, type ViewerTool } from "@/components/console/ViewerPanel";

type Screen = "dashboard" | "simulation" | "report";

type Report = {
  evaluation: Evaluation;
  shot: ExposureShot | null;
  shotCount: number;
  cumulativeDap: number;
  durationSec: number;
  caseTitle: string;
  sessionCode: string;
  savedAt: string;
  caseId: string;
  technique: Technique | null;
  thumbnailId?: string;
};

export function RxConsole() {
  const [caseId, setCaseId] = useState(CASES[0].id);
  const clinical = getCase(caseId);
  const [screen, setScreen] = useState<Screen>("dashboard");
  const [dash, setDash] = useState<DashView>("dashboard");
  const [guideOpen, setGuideOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [simMode, setSimMode] = useState<SimMode>("guided");
  const [station, setStation] = useState<StationId>(1);
  const [doorClosed, setDoorClosed] = useState(false);
  const [acceptance, setAcceptance] = useState<Acceptance>(INITIAL_ACCEPTANCE);
  const [quality, setQuality] = useState<QualityReview>(INITIAL_QUALITY);
  const [technique, setTechnique] = useState<Technique>(() => clampTechnique(DEFAULT_TECHNIQUE));
  const [shots, setShots] = useState<ExposureShot[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [exposureCount, setExposureCount] = useState(0);
  const [cumulativeDap, setCumulativeDap] = useState(0);
  const [acquiring, setAcquiring] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [gray, setGray] = useState<GrayWindow>(DEFAULT_WINDOW);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [overlay, setOverlay] = useState(false);
  const [tool, setTool] = useState<ViewerTool>("wl");
  const [report, setReport] = useState<Report | null>(null);
  const timer = useRef<number | null>(null);
  const pausedRef = useRef(false);
  /** Cambia a ogni nuova prova: uno scatto in attesa della lastra non deve finire nella prova successiva. */
  const examRef = useRef(0);
  const [plateMissing, setPlateMissing] = useState(false);
  const sessionRaw = useSyncExternalStore(subscribeSessions, getSessionSnapshot, () => "[]");
  const progress = useSyncExternalStore(subscribeProgress, getProgressSnapshot, () => "");
  const sessions = useMemo(() => readSessions(sessionRaw), [sessionRaw]);
  const analysis = useMemo(() => analyzeTechnique(technique, clinical), [technique, clinical]);
  const completed = sessions.some((item) => item.caseId === clinical.id);

  useEffect(() => {
    void hydrateImageStore();
  }, []);

  useEffect(() => {
    if (screen !== "simulation") return;
    void armCasePlates(clinical);
  }, [screen, clinical]);

  useEffect(() => {
    if (screen !== "simulation") {
      pausedRef.current = false;
      return;
    }
    const id = window.setInterval(() => {
      if (pausedRef.current) return;
      setElapsed((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [screen]);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function resetExam() {
    examRef.current += 1;
    setPlateMissing(false);
    if (timer.current !== null) window.clearTimeout(timer.current);
    setTechnique(clampTechnique(DEFAULT_TECHNIQUE));
    setShots([]);
    setSelectedIndex(0);
    setExposureCount(0);
    setCumulativeDap(0);
    setAcquiring(false);
    setElapsed(0);
    setGray(DEFAULT_WINDOW);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setOverlay(false);
    setTool("wl");
    setReport(null);
    setSimMode("guided");
    setStation(1);
    setDoorClosed(false);
    setAcceptance(INITIAL_ACCEPTANCE);
    setQuality(INITIAL_QUALITY);
    resetPacsTools();
  }

  function begin(mode: SimMode, id = caseId) {
    setCaseId(id);
    setGuideOpen(false);
    resetExam();
    setSimMode(mode);
    setStation(1);
    setProgressCase(id);
    setScreen("simulation");
    void armCasePlates(getCase(id));
  }

  async function expose(detail?: { breathHeld?: boolean }) {
    if (acquiring || shots.length >= 3 || !doorClosed || aecBlocksExposure(technique)) return;
    const draft = technique;
    const breathHeld = Boolean(detail?.breathHeld);
    const remaining = unremovedFieldMetals(acceptance, clinical);
    const metal = remaining.length > 0;
    setAcquiring(true);
    setPlateMissing(false);
    if (!casePlatesReady(clinical)) {
      const exam = examRef.current;
      await armCasePlates(clinical);
      if (exam !== examRef.current) return;
      if (!casePlatesReady(clinical)) {
        // Senza la lastra del caso il motore userebbe un altro distretto: l'esposizione non viene registrata.
        setAcquiring(false);
        setPlateMissing(true);
        return;
      }
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try {
        setUnremovedMetals(remaining.map((item) => item.id));
        const plate = renderPlateExposure(draft, Date.now(), metal, {
          breathCommandGiven: breathHeld,
          motionBlurFactor: breathHeld ? 0 : 1,
          hypoexpansion: (clinical.district ?? "torace") === "torace",
          subject: clinical,
        });
        const snapshot = plate?.technique ?? techniqueForExposure(draft, clinical);
        const latent = plate?.latent ?? renderLatent(snapshot, Date.now(), metal, clinical, breathHeld);
        const dosimetry = plate?.dosimetry ?? analyzeTechnique(snapshot, clinical).dosimetry;
        const shot: ExposureShot = {
          index: exposureCount + 1,
          technique: snapshot,
          dosimetry,
          latent,
          timestampLabel: formatClock(new Date()),
          source: plate ? "plate" : "drr",
          sourceLabel: plate?.sourceLabel ?? "MOD: DX · SALA RX 01",
          drlDapDGyCm2: plate?.drlDapDGyCm2,
          foreignMetal: metal,
          projectionMismatch: plate?.projectionMismatch,
          projectionUsed: plate?.projectionUsed,
          breathHeld,
          motionBlur: !breathHeld,
          gridCutoff: plate?.dosimetry.gridCutoff,
        };
        setShots((current) => [...current, shot]);
        setSelectedIndex(exposureCount);
        setExposureCount((count) => count + 1);
        setCumulativeDap((value) => value + dosimetry.dapDGyCm2);
        setGray(
          plate && clinical.district && clinical.district !== "torace"
            ? { windowWidth: 2500, windowLevel: 900, invert: false }
            : DEFAULT_WINDOW,
        );
        setZoom(1);
        setPanX(0);
        setPanY(0);
      } finally {
        setAcquiring(false);
      }
    }, 400);
  }

  function deliver() {
    const shot = shots[selectedIndex];
    const rejectsMissing = shots.some((item, index) => index !== selectedIndex && !item.rejectReason);
    if (!shot || quality.acceptable === null || report) return;
    if (shots.length > 1 && rejectsMissing) return;
    const rejected = shots
      .filter((item) => item !== shot && item.rejectReason)
      .map((item) => ({ technique: item.technique, reason: item.rejectReason as RejectReason }));
    const preview = analyzeTechnique(shot.technique);
    const chestExam = !clinical.district || clinical.district === "torace";
    const present = presentArtifacts(shot.technique, { ...preview, dosimetry: shot.dosimetry }, {
      chest: chestExam,
      breathHeld: shot.breathHeld,
      requiresGrid: clinical.requiresGrid,
    });
    const sawProblem =
      quality.artifacts !== "adeguato" || quality.density === "inadeguato" || quality.acceptable === false;
    const claims: ArtifactClaim[] = sawProblem ? present : ["none"];
    const di = Math.abs(shot.dosimetry.di);
    const practice = {
      ...practiceRecord(acceptance),
      breathCommandGiven: shots.some((item) => item.breathHeld),
      projectionMismatch: shots.some((item) => item.projectionMismatch),
      shotCount: shots.length,
      rejectReasons: shots.flatMap((item) => (item.rejectReason ? [item.rejectReason] : [])),
      correctiveAction: quality.correctiveAction,
      pacsTools: readPacsTools(),
      finalSnapshotDataUrl: snapshotLatent(shot, gray),
    };
    const conduct: ExamConduct = {
      mode: simMode,
      modalityOk: modalityRecognized(acceptance, expectedDistrict(clinical)),
      identityConfirmed: acceptance.identity,
      pregnancyHandled: acceptance.pregnancy,
      metalsCleared: !shot.foreignMetal,
      deliveredWithMetal: Boolean(shot.foreignMetal),
      metalRecognized: quality.artifacts === "inadeguato" || quality.artifacts === "subottimale",
      instructionGiven: acceptance.instruction === "posture",
      routineContactShield: acceptance.protection === "contact",
      acceptable: quality.acceptable,
      pathologyOk: quality.pathology === (clinical.expectedFinding ?? clinical.expectedPathology ?? "addensamento"),
      anatomyChecks: [quality.bone, quality.visceral, quality.landmarks, quality.vascular].filter(Boolean).length,
      quizOk: quality.quiz === (clinical.quizCorrect ?? "rule15"),
      qualityCoherent:
        (di > 3 ? quality.density !== "adeguato" : di <= 1 ? quality.density !== "inadeguato" : true) &&
        (shot.foreignMetal ? quality.artifacts !== "adeguato" : true),
      practice,
    };
    const evaluation = evaluateExam(
      shot.technique,
      shots.length,
      cumulativeDap,
      { adequate: quality.acceptable === true, claims },
      rejected,
      shot.source === "plate" ? shot.dosimetry : undefined,
      conduct,
      {
        durationSec: elapsed,
        doorClosed,
        profile: clinical.contextProfile ?? "ambulatoriale_standard",
        pregnancyScreeningRequired: clinical.pregnancyScreeningRequired === true,
        district: clinical.district,
        requiresGrid: clinical.requiresGrid,
        recommendedAEC: clinical.recommendedAEC,
        recommendedFocus: clinical.recommendedFocus,
        requiresBreathHold: clinical.requiresBreathHold,
        breathTarget: clinical.breathTarget,
        targetKvpRange: clinical.targetKvpRange,
        targetMasRange: clinical.targetMasRange,
        targetSidCm: clinical.targetSidCm,
        targetCollW: clinical.targetCollW,
        targetCollH: clinical.targetCollH,
        drlDap: clinical.drlDap,
        drlEsd: clinical.drlEsd,
        recommendedStation: clinical.recommendedStation,
        castTechnique: clinical.castTechnique,
        weightKg: clinical.weightKg,
        heightCm: clinical.heightCm,
        mobility: clinical.mobility,
        cooperation: clinical.cooperation,
      },
    );
    const savedAt = formatClock(new Date());
    const sessionCode = crypto.randomUUID();
    const next: Report = {
      evaluation,
      shot,
      shotCount: shots.length,
      cumulativeDap,
      durationSec: elapsed,
      caseTitle: `${clinical.id} — ${clinical.title}`,
      sessionCode,
      savedAt,
      caseId: clinical.id,
      technique: shot.technique,
      thumbnailId: practice.finalSnapshotDataUrl?.startsWith("data:image/") ? sessionCode : undefined,
    };
    const stored: Evaluation = {
      ...evaluation,
      practice: evaluation.practice ? { ...evaluation.practice, finalSnapshotDataUrl: undefined } : undefined,
    };
    const entry: SavedSession = {
      id: sessionCode,
      caseId: clinical.id,
      caseTitle: `${clinical.id} — ${clinical.title}`,
      score: evaluation.total,
      max: evaluation.max,
      shots: shots.length,
      cumulativeDap,
      savedAt,
      durationSec: elapsed,
      evaluation: stored,
      technique: shot.technique,
      thumbnailId: practice.finalSnapshotDataUrl?.startsWith("data:image/") ? sessionCode : undefined,
      rejects: shots
        .filter((item) => item !== shot && item.rejectReason)
        .map((item) => ({ shot: item.index, reason: item.rejectReason as string })),
      practice,
    };
    saveSessions([entry, ...sessions]);
    setProgressCase("");
    setReport(next);
    setScreen("report");
  }

  const viewProps = {
    gray,
    zoom,
    panX,
    panY,
    overlay,
    tool,
    onGray: (partial: Partial<GrayWindow>) => setGray((current) => ({ ...current, ...partial })),
    onView: (partial: { zoom?: number; panX?: number; panY?: number; overlay?: boolean; tool?: ViewerTool }) => {
      if (partial.zoom !== undefined) setZoom(partial.zoom);
      if (partial.panX !== undefined) setPanX(partial.panX);
      if (partial.panY !== undefined) setPanY(partial.panY);
      if (partial.overlay !== undefined) setOverlay(partial.overlay);
      if (partial.tool !== undefined) setTool(partial.tool);
    },
    onReset: () => {
      setGray(DEFAULT_WINDOW);
      setZoom(1);
      setPanX(0);
      setPanY(0);
    },
  };

  function leaveTo(view: DashView) {
    setDash(view);
    setScreen("dashboard");
  }

  /** Prova in corso: nessun aiuto accessibile fino alla consegna. */
  const examRunning = screen === "simulation" && simMode === "exam";

  const overlays = (
    <>
      {guideOpen && !examRunning ? <QuickGuideDialog onClose={() => setGuideOpen(false)} /> : null}
      {studioOpen ? <ImageStudioDialog onClose={() => setStudioOpen(false)} /> : null}
    </>
  );

  const shell = (node: ReactNode) => (
    <DashboardShell active={dash} onNavigate={leaveTo} onGuide={examRunning ? undefined : () => setGuideOpen(true)} onTeacher={() => setStudioOpen(true)}>
      {node}
      {overlays}
    </DashboardShell>
  );

  if (screen === "simulation") {
    return (
      <>
        <SimulationScreen
          clinical={clinical}
          mode={simMode}
          station={station}
          technique={technique}
          analysis={analysis}
          shots={shots}
          selectedIndex={selectedIndex}
          acquiring={acquiring}
          elapsedSec={elapsed}
          doorClosed={doorClosed}
          acceptance={acceptance}
          quality={quality}
          cumulativeDap={cumulativeDap}
          onTechnique={(partial) => setTechnique((current) => clampTechnique({ ...current, ...partial }))}
          onAcceptance={(partial) => setAcceptance((current) => ({ ...current, ...partial }))}
          onQuality={(partial) => setQuality((current) => ({ ...current, ...partial }))}
          onStation={setStation}
          onDoor={setDoorClosed}
          onSelectShot={setSelectedIndex}
          onResetView={viewProps.onReset}
          onReject={(index, reason) =>
            setShots((current) => current.map((item, i) => (i === index ? { ...item, rejectReason: reason } : item)))
          }
          onExpose={(detail) => void expose(detail)}
          onDeliver={deliver}
          onPauseChange={(paused) => {
            pausedRef.current = paused;
          }}
          onExit={() => {
            resetExam();
            setDash("library");
            setScreen("dashboard");
          }}
          {...viewProps}
        />
        {plateMissing ? (
          <p role="alert" className="fixed bottom-24 left-1/2 z-50 w-[min(92vw,460px)] -translate-x-1/2 rounded-2xl bg-white px-4 py-3 text-center text-[14px] text-[#141a18] shadow-lg">
            Radiografia del caso non disponibile. L&apos;esposizione non è stata registrata e il DAP non è variato: verificare la connessione e ripetere il comando.
          </p>
        ) : null}
        {overlays}
      </>
    );
  }

  if (screen === "report" && report) {
    return (
      <>
        <ReportView
          evaluation={report.evaluation}
          shot={report.shot}
          technique={report.technique}
          dosimetry={report.shot?.dosimetry ?? null}
          shotCount={report.shotCount}
          cumulativeDap={report.cumulativeDap}
          durationSec={report.durationSec}
          caseTitle={report.caseTitle}
          caseId={report.caseId}
          sessionCode={report.sessionCode}
          savedAt={report.savedAt}
          thumbnailId={report.thumbnailId}
          onLibrary={() => {
            resetExam();
            setDash("library");
            setScreen("dashboard");
          }}
          onRepeat={() => begin("guided", report.caseId)}
        />
        {overlays}
      </>
    );
  }

  return shell(
    <>
      {dash === "dashboard" ? (
        <TirocinioView
          practical={(() => {
            const last = sessions.find((item) => item.caseId === clinical.id);
            return last ? { score: last.score, max: last.max } : null;
          })()}
          onStartPractical={() => begin("guided")}
        />
      ) : null}
      {dash === "library" ? (
        <CaseLibrary
          clinical={clinical}
          completed={completed}
          completedIds={sessions.map((item) => item.caseId)}
          inProgress={progress === clinical.id}
          onStart={begin}
        />
      ) : null}
      {dash === "archive" ? (
        <ArchiveView
          sessions={sessions}
          onOpen={(session) => {
            const evaluation = evaluationFromArchive(session);
            setReport({
              evaluation,
              shot: null,
              shotCount: session.shots,
              cumulativeDap: session.cumulativeDap,
              durationSec: session.durationSec ?? 0,
              caseTitle: session.caseTitle,
              sessionCode: session.id || "archivio",
              savedAt: session.savedAt,
              caseId: session.caseId || CASES[0].id,
              technique: session.technique ?? null,
              thumbnailId: session.thumbnailId,
            });
            setScreen("report");
          }}
        />
      ) : null}
      {dash === "report" ? <ReportHub sessions={sessions} onOpenPractical={() => begin("guided")} /> : null}
      {dash === "bank" ? <CaseBankView /> : null}
      {dash === "settings" ? <SettingsView /> : null}
    </>,
  );
}
