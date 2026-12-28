import { formatNum } from "@/lib/number";
import { defectsOf, rejectLabel } from "@/lib/rejectAnalysis";
import { computeRoomMetrics, toRoomGeometry } from "@/lib/rxGeometry";
import { DRL_CHEST_PA } from "@/lib/rxPhysics";
import type { ExamContext } from "@/lib/osceEvaluation";
import type { Analysis, Dosimetry, ExamConduct, Finding, GeometryEvidence, ScoreSection, Technique } from "@/types/rx";
import { clampScore, drlBand as band, exposurePoints, round1, signed, type RejectedExposure } from "@/lib/eval/review";

function kvpPoints(kvp: number): { points: number; findings: Finding[] } {
  if (kvp >= 110 && kvp <= 125) {
    return {
      points: 3.5,
      findings: [
        {
          level: "ok",
          text: `kVp ${formatNum(kvp, 0)}: scala dei grigi lunga, penetrazione mediastinica adeguata al torace adulto (riferimento 110–125).`,
        },
      ],
    };
  }
  if (kvp >= 104 && kvp <= 129) {
    return {
      points: 2.6,
      findings: [
        {
          level: "warn",
          text: `kVp ${formatNum(kvp, 0)} accettabile ma esterno all'intervallo di riferimento 110–125. Il contrasto del torace non è quello di riferimento.`,
        },
      ],
    };
  }
  if (kvp < 96) {
    return {
      points: 0.4,
      findings: [
        {
          level: "error",
          text: `kVp ${formatNum(kvp, 0)} troppo basso: contrasto elevato e scarsa penetrazione del mediastino e dello spazio retrocardiaco. Il parenchima retrocardiaco e i contorni cardiaci perdono dettaglio; il compenso con i mAs incrementa la dose.`,
        },
      ],
    };
  }
  if (kvp > 134) {
    return {
      points: 0.3,
      findings: [
        {
          level: "error",
          text: `kVp ${formatNum(kvp, 0)} eccessivo: il contrasto del soggetto si riduce e gli addensamenti tenui perdono risalto; a mAs invariati la fluenza al detettore cresce in misura più che proporzionale alla tensione.`,
        },
      ],
    };
  }
  return {
    points: 1.4,
    findings: [
      {
        level: "warn",
        text: `kVp ${formatNum(kvp, 0)} esterno all'intervallo 110–125 kVp: penetrazione del mediastino e scala di contrasto non corrispondono al riferimento.`,
      },
    ],
  };
}

function aecFindings(technique: Technique): Finding[] {
  if (technique.exposureMode !== "aec") return [];
  const { left, center, right } = technique.aecChambers;
  const laterals = left && right && !center;
  const centerOnly = center && !left && !right;
  if (laterals) {
    return [
      {
        level: "ok",
        text: "AEC sulle camere laterali DX e SX: la terminazione legge il parenchima, non il mediastino. È la selezione standard del torace PA.",
      },
    ];
  }
  if (centerOnly) {
    return [
      {
        level: "error",
        text: "AEC con la sola camera centrale: la soglia è raggiunta sul mediastino e la colonna, e i campi polmonari restano sovraesposti.",
      },
    ];
  }
  return [
    {
      level: "warn",
      text: "Selezione AEC incompleta o mista. Sul torace PA le camere laterali, senza la centrale, sono la configurazione di riferimento.",
    },
  ];
}

function fits(value: number, range: [number, number] | undefined, slack = 0): boolean {
  if (!range) return true;
  return value >= range[0] - slack && value <= range[1] + slack;
}

/**
 * L'Item D assegna i punti con la tabella del torace anche agli altri distretti: il livello
 * resta quello del punteggio, il testo riporta il riferimento del caso e dichiara la scala usata.
 */
function districtItemDText(technique: Technique, context: ExamContext, level: Finding["level"]): Finding {
  const range = context.targetKvpRange;
  const kvp = formatNum(technique.kvp, 0);
  const scale = "Il punteggio dell'Item D è calcolato sulla tabella di esposizione del torace.";
  if (!range) return { level, text: `kVp ${kvp}. ${scale}` };
  const reference = `riferimento del distretto ${formatNum(range[0], 0)}–${formatNum(range[1], 0)}`;
  const effect =
    technique.kvp < range[0]
      ? `inferiore al ${reference}: la penetrazione si riduce e il compenso con i mAs incrementa la dose.`
      : technique.kvp > range[1]
        ? `superiore al ${reference}: il contrasto tra osso e parti molli si riduce.`
        : `compreso nel ${reference}: penetrazione e contrasto adeguati.`;
  return { level, text: `kVp ${kvp}, ${effect} ${scale}` };
}

function districtItemDGrid(technique: Technique, context: ExamContext, level: Finding["level"]): Finding {
  const inserted = technique.gridMode !== "none";
  const text = context.requiresGrid
    ? inserted
      ? "Griglia inserita, indicata per lo spessore del distretto: radiazione diffusa ridotta. Verificare la corrispondenza tra focale e DFF, per evitare il grid cutoff."
      : "Griglia non inserita: lo spessore del distretto genera radiazione diffusa che riduce il contrasto."
    : inserted
      ? "Griglia inserita su un distretto di spessore ridotto: incremento di dose senza guadagno di contrasto."
      : "Esposizione fuori griglia, appropriata allo spessore ridotto del distretto.";
  return { level, text };
}

/**
 * Due rubriche di acquisizione, una sola eseguita per le sezioni visibili.
 * kVp, griglia e fuoco della rubrica toracica si calcolano sempre: l'Item D li legge
 * anche sugli altri distretti. Posizione, dose e testo immagine del torace
 * si calcolano solo se l'esame è un torace; altrimenti le produce la rubrica di distretto.
 */
export function scoreAcquisition(
  technique: Technique,
  analysis: Analysis,
  shotCount: number,
  cumulativeDap: number,
  conduct: ExamConduct,
  examContext: ExamContext,
  chestExam: boolean,
): {
  image: ScoreSection;
  positioning: ScoreSection;
  dose: ScoreSection;
  kvp: { points: number; findings: Finding[] };
  gridPoints: number;
  gridFindings: Finding[];
  focalPoints: number;
} {
  const { dosimetry, geometry, collimation, faults } = analysis;
  const kvp = kvpPoints(technique.kvp);
  const gridFindings: Finding[] = [];
  let gridPoints = 1.5;
  const cutoff = geometry.gridCutoff;
  if (technique.gridMode === "none") {
    gridPoints = technique.kvp > 85 ? 0.2 : 0.8;
    gridFindings.push({
      level: technique.kvp > 85 ? "error" : "warn",
      text:
        technique.kvp > 85
          ? "Griglia rimossa con kVp alto: la radiazione diffusa non è controllata e il contrasto del torace si riduce."
          : "Griglia rimossa: a bassa tensione la radiazione diffusa è minore, ma il torace PA dell'adulto richiede una griglia focalizzata.",
    });
  } else if (cutoff > 0.2) {
    gridPoints = 0.25;
    const why =
      geometry.gridCutoffAsymmetry !== 0
        ? "disallineamento trasversale rispetto alle lamelle"
        : technique.gridMode === "focused_100"
          ? "griglia focalizzata a 100 cm usata fuori fuoco"
          : "griglia focalizzata a 180 cm usata sotto i 140 cm di DFF";
    gridFindings.push({
      level: "error",
      text: `Grid cutoff (fattore ${formatNum(cutoff, 2)}): ${why}. Bande di attenuazione periferica e perdita di uniformità.`,
    });
  } else if (technique.gridMode === "focused_180" && technique.dff >= 160) {
    gridFindings.push({
      level: "ok",
      text: `Griglia focalizzata 180 cm, rapporto 12:1, Bucky ×${formatNum(dosimetry.buckyFactor, 0)}. DFF ${formatNum(technique.dff, 0)} cm compresa nell'intervallo focale: radiazione diffusa ridotta, cutoff assente.`,
    });
  } else if (technique.gridMode === "focused_100") {
    gridPoints = 0.9;
    gridFindings.push({
      level: "warn",
      text: "Griglia focalizzata 100 cm, rapporto 10:1. È a fuoco solo vicino a 100 cm e non è la griglia del teleradiografo a 180 cm.",
    });
  } else {
    gridPoints = 1;
    gridFindings.push({
      level: "warn",
      text: `Griglia ${technique.gridMode === "focused_180" ? "180 cm" : "inserita"} senza cutoff evidente, ma la DFF non è quella di fuoco del torace eretto.`,
    });
  }

  const focalFindings: Finding[] = [];
  let focalPoints = 1;
  if (technique.focal === "FINE") {
    focalFindings.push({
      level: "ok",
      text: "Macchia focale fine 0,6 mm: penombra geometrica trascurabile alla DFF del torace.",
    });
  } else if (technique.dff >= 170) {
    focalPoints = 0.6;
    focalFindings.push({
      level: "warn",
      text: "Macchia focale grossa 1,2 mm. A DFF lunga la penombra è contenuta, ma sul torace si preferisce il fuoco fine.",
    });
  } else {
    focalPoints = 0.3;
    focalFindings.push({
      level: "error",
      text: "Fuoco grosso e DFF breve: la penombra (Ug = f · OID / SOD) riduce la definizione dei contorni vascolari e dei margini delle lesioni.",
    });
  }

  if (!chestExam) {
    return {
      image: districtImage(technique, dosimetry, conduct, examContext),
      positioning: districtPosition(technique, conduct, examContext),
      dose: districtDose(technique, dosimetry, shotCount, cumulativeDap, examContext),
      kvp: { points: kvp.points, findings: [districtItemDText(technique, examContext, kvp.findings[0].level)] },
      gridPoints,
      gridFindings: [districtItemDGrid(technique, examContext, gridFindings[0].level)],
      focalPoints,
    };
  }

  const exposure = exposurePoints(dosimetry.ei, dosimetry.di);
  const sharpFindings: Finding[] = [];
  let sharpPoints = 1;
  if (technique.respiration === "LIBERO") {
    sharpPoints -= 0.85;
    sharpFindings.push({
      level: "error",
      text: "Respiro libero: artefatto cinetico su diaframma e basi. Seni costofrenici e trama vascolare perdono nitidezza.",
    });
  } else {
    sharpFindings.push({
      level: "ok",
      text: "Assenza di artefatto cinetico respiratorio: l'apnea immobilizza diaframma e strutture vascolari.",
    });
  }
  if (faults.includes("penumbra")) {
    sharpPoints -= 0.35;
    sharpFindings.push({
      level: "error",
      text: "Sfocatura geometrica da macchia focale grossa a distanza ridotta.",
    });
  }

  const imageFindings = [
    ...kvp.findings,
    ...exposure.findings,
    ...aecFindings(technique),
    ...gridFindings,
    ...focalFindings,
    ...sharpFindings,
  ];
  if (
    kvp.points >= 3 &&
    exposure.points >= 3 &&
    technique.gridMode === "focused_180" &&
    cutoff <= 0.2 &&
    technique.respiration !== "LIBERO"
  ) {
    imageFindings.push({
      level: "ok",
      text: "La qualità dell'immagine consente di valutare anche alterazioni parenchimali tenui, purché comprese nel campo.",
    });
  }

  const image: ScoreSection = {
    id: "image",
    title: "Parametri di acquisizione e qualità dell'immagine",
    max: 10,
    score: clampScore(
      kvp.points + exposure.points + gridPoints + focalPoints + sharpPoints,
      10,
    ),
    findings: imageFindings,
    lines: [
      { label: "kVp e penetrazione", points: round1(kvp.points), max: 3.5 },
      { label: "Esposizione ed EI", points: round1(exposure.points), max: 3 },
      { label: "Griglia", points: round1(gridPoints), max: 1.5 },
      { label: "Macchia focale", points: round1(focalPoints), max: 1 },
      { label: "Nitidezza", points: round1(Math.max(0, sharpPoints)), max: 1 },
    ],
  };

  const positionFindings: Finding[] = [];
  let projectionPoints = 2;
  if (technique.projection === "LL" || geometry.beam === "LL") {
    projectionPoints = 0.3;
    positionFindings.push({
      level: "error",
      text: "Proiezione laterale: non è l'incidenza di riferimento per il quesito. La laterale integra la PA nella localizzazione dei reperti, ma non la sostituisce.",
    });
  } else if (technique.projection === "PA" && technique.decubitus === "SUPINO") {
    projectionPoints = 0.4;
    positionFindings.push({
      level: "error",
      text: "È selezionato PA ma il paziente è supino. In clinostatismo il fascio è una AP da tavolo: la silhouette cardiaca si ingrandisce (falsa cardiomegalia) e le clavicole si orizzontalizzano.",
    });
  } else if (geometry.beam === "AP") {
    projectionPoints = 0.6;
    positionFindings.push({
      level: "error",
      text: "Proiezione AP: il cuore è lontano dal detettore. L'ingrandimento geometrico simula una cardiomegalia e non è l'incidenza standard di questo caso.",
    });
  } else {
    positionFindings.push({
      level: "ok",
      text: "PA in ortostatismo: incidenza coerente con il quesito. Il cuore è vicino al detettore.",
    });
  }

  let decubitusPoints = 1;
  if (technique.decubitus === "SUPINO") {
    decubitusPoints = 0.2;
    positionFindings.push({
      level: "error",
      text: "Decubito supino. Per il torace standard e per valutare un piccolo versamento o l'espansione delle basi serve l'ortostatismo, salvo che il paziente non collabori.",
    });
  } else {
    positionFindings.push({
      level: "ok",
      text: "Ortostatismo: diaframma in posizione fisiologica, seni costofrenici valutabili.",
    });
  }

  let breathPoints = 1.5;
  if (technique.respiration === "INSP") {
    positionFindings.push({
      level: "ok",
      text: "Apnea inspiratoria profonda: campi polmonari espansi, circa nove archi costali posteriori, cuore non artificiosamente trasverso.",
    });
  } else if (technique.respiration === "ESP") {
    breathPoints = 0.4;
    positionFindings.push({
      level: "error",
      text: "Apnea espiratoria: i polmoni sono poveri di volume, le basi si affollano e il cuore appare più largo. Il riferimento è l'inspirazione profonda, che espande il parenchima e ne aumenta il contrasto.",
    });
  } else {
    breathPoints = 0.15;
    positionFindings.push({
      level: "error",
      text: "Respiro libero al posto dell'apnea inspiratoria. Oltre al mosso, l'espansione è incompleta.",
    });
  }

  if (technique.dff < 150 && geometry.beam === "PA") {
    positionFindings.push({
      level: "error",
      text: `DFF ${formatNum(technique.dff, 0)} cm: sotto i 150 cm la silhouette cardiaca si ingrandisce anche in PA. Il riferimento del torace eretto è 180 cm.`,
    });
    projectionPoints = Math.max(0.4, projectionPoints - 0.6);
  }

  const rotation = technique.patientRotationDeg;
  let rotationPoints = 1;
  if (Math.abs(rotation) <= 3) {
    positionFindings.push({
      level: "ok",
      text: `Rotazione assiale ${signed(rotation, 0)}°: entro ±3°. I capi mediali delle clavicole restano simmetrici rispetto ai processi spinosi (EUR 16260).`,
    });
  } else if (Math.abs(rotation) <= 8) {
    rotationPoints = 0.4;
    positionFindings.push({
      level: "warn",
      text: `Rotazione assiale ${signed(rotation, 0)}°: oltre ±3°. Asimmetria dei capi mediali delle clavicole rispetto ai processi spinosi.`,
    });
  } else {
    rotationPoints = 0.1;
    positionFindings.push({
      level: "error",
      text: `Rotazione assiale ${signed(rotation, 0)}°: obliquità evidente. Il mediastino e la silhouette cardiaca non sono più frontali.`,
    });
  }

  let shoulderPoints = 0.5;
  if (geometry.beam === "LL") {
    shoulderPoints = 0.3;
    positionFindings.push({
      level: "warn",
      text: "In laterale il criterio delle scapole fuori dai campi polmonari del PA non è valutabile su questa incidenza.",
    });
  } else if (technique.shouldersRolledForward) {
    positionFindings.push({
      level: "ok",
      text: "Spalle ruotate in avanti: le scapole si proiettano fuori dai campi polmonari.",
    });
  } else {
    shoulderPoints = 0;
    positionFindings.push({
      level: "error",
      text: "Spalle non ruotate in avanti: i margini mediali delle scapole si sovrappongono ai campi polmonari superiori.",
    });
  }

  let markerPoints = 0.5;
  if (technique.markerSide === "DX") {
    positionFindings.push({
      level: "ok",
      text: "Marker radiopaco DX presente nel campo esposto: il lato anatomico è identificabile.",
    });
  } else if (technique.markerSide === "SX") {
    markerPoints = 0.25;
    positionFindings.push({
      level: "warn",
      text: "Marker SX presente. Il lato è marcato, ma il riferimento del caso prevede il marker DX.",
    });
  } else {
    markerPoints = 0;
    positionFindings.push({
      level: "error",
      text: "Marker anatomico assente: il radiogramma non identifica il lato del paziente (EUR 16260).",
    });
  }

  const clipCount =
    Number(collimation.clipsApices) +
    Number(collimation.clipsBases) +
    Number(collimation.clipsLateral);
  const wide = collimation.excessW > 5.5 || collimation.excessH > 8;
  let collPoints = 1.5;
  if (clipCount >= 2) {
    collPoints = 0;
    positionFindings.push({
      level: "error",
      text: "Il campo esclude più reperi obbligatori (apici, seni costo-frenici o pareti laterali). EUR 16260 richiede l'inclusione completa.",
    });
  } else if (clipCount === 1) {
    collPoints = 0.35;
    const what = collimation.clipsApices
      ? "gli apici"
      : collimation.clipsBases
        ? "i seni costo-frenici"
        : "le pareti laterali";
    positionFindings.push({
      level: "error",
      text: `Il fascio taglia ${what}. Sul torace PA vanno inclusi apici, seni costo-frenici e profilo cutaneo laterale.`,
    });
  } else if (wide) {
    collPoints = 0.9;
    positionFindings.push({
      level: "warn",
      text: `Campo ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm più ampio dell'anatomia (${formatNum(collimation.anatomyW, 0)}×${formatNum(collimation.anatomyH, 0)} cm). Nessun taglio, ma il DAP sale con l'area.`,
    });
  } else {
    positionFindings.push({
      level: "ok",
      text: `Collimazione ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm: apici e seni costo-frenici inclusi.`,
    });
  }

  const positioning: ScoreSection = {
    id: "position",
    title: "Posizionamento e centratura anatomica",
    max: 8,
    score: clampScore(
      projectionPoints +
        decubitusPoints +
        breathPoints +
        collPoints +
        rotationPoints +
        shoulderPoints +
        markerPoints,
      8,
    ),
    findings: positionFindings,
    lines: [
      { label: "Proiezione", points: round1(projectionPoints), max: 2 },
      { label: "Decubito", points: round1(decubitusPoints), max: 1 },
      { label: "Respiro", points: round1(breathPoints), max: 1.5 },
      { label: "Inclusione del campo", points: round1(collPoints), max: 1.5 },
      { label: "Simmetria ±3°", points: round1(rotationPoints), max: 1 },
      { label: "Antiversione delle spalle", points: round1(shoulderPoints), max: 0.5 },
      { label: "Marker", points: round1(markerPoints), max: 0.5 },
    ],
  };

  const doseRatioEsd = dosimetry.esdMgy / DRL_CHEST_PA.esdMgy;
  const doseRatioDap = dosimetry.dapDGyCm2 / DRL_CHEST_PA.dapDGyCm2;
  let esdPoints = band(doseRatioEsd, 2.5);
  let dapPoints = band(doseRatioDap, 2.5);
  const doseFindings: Finding[] = [];

  if (dosimetry.esdMgy <= DRL_CHEST_PA.esdMgy) {
    doseFindings.push({
      level: "ok",
      text: `ESD ${formatNum(dosimetry.esdMgy, 3)} mGy, sotto il DRL di 0,30 mGy.`,
    });
  } else {
    doseFindings.push({
      level: "error",
      text: `ESD ${formatNum(dosimetry.esdMgy, 3)} mGy supera il DRL di 0,30 mGy (${formatNum(doseRatioEsd * 100, 0)}%). Ridurre i mAs o aumentare la DFF.`,
    });
  }
  if (dosimetry.dapDGyCm2 <= DRL_CHEST_PA.dapDGyCm2) {
    doseFindings.push({
      level: "ok",
      text: `DAP ${formatNum(dosimetry.dapDGyCm2, 2)} dGy·cm², sotto il DRL di 1,60 dGy·cm² (16 cGy·cm²).`,
    });
  } else {
    doseFindings.push({
      level: "error",
      text: `DAP ${formatNum(dosimetry.dapDGyCm2, 2)} dGy·cm² sopra il DRL di 1,60. Il prodotto dose-area sale con mAs, con 1/DFF² e con l'area di collimazione.`,
    });
  }

  if (dosimetry.ei < 120) {
    esdPoints *= 0.45;
    dapPoints *= 0.45;
    doseFindings.push({
      level: "error",
      text: "Dose numerica bassa ma immagine non diagnostica. Il principio ALARA richiede la dose minima compatibile con la risposta al quesito, non la sottoesposizione.",
    });
  }

  let optim = 2;
  if (technique.dff < 150) {
    optim -= 0.8;
    doseFindings.push({
      level: "error",
      text: `DFF ${formatNum(technique.dff, 0)} cm: la dose cresce con il quadrato inverso della distanza. Sul torace eretto resta 180 cm.`,
    });
  } else if (technique.dff < 170) {
    optim -= 0.35;
    doseFindings.push({
      level: "warn",
      text: `DFF ${formatNum(technique.dff, 0)} cm, sotto i 180 cm di riferimento. Margine di ottimizzazione ancora disponibile.`,
    });
  } else {
    doseFindings.push({
      level: "ok",
      text: `DFF ${formatNum(technique.dff, 0)} cm coerente con il torace in ortostatismo.`,
    });
  }
  if (wide) {
    optim -= 0.5;
    doseFindings.push({
      level: "warn",
      text: "Collimazione eccedente: l'ampliamento del campo incrementa DAP e radiazione diffusa senza aggiungere informazione diagnostica.",
    });
  }
  if (shotCount > 1) {
    const penalty = Math.min(1.1, (shotCount - 1) * 0.45);
    optim -= penalty;
    doseFindings.push({
      level: shotCount > 2 ? "error" : "warn",
      text: `${shotCount} esposizioni in sessione. Il DAP cumulativo è ${formatNum(cumulativeDap, 2)} dGy·cm²: le ripetizioni si sommano anche quando si consegna una sola immagine.`,
    });
  } else {
    doseFindings.push({
      level: "ok",
      text: "Esposizione singola: assenza di dose da ripetizione.",
    });
  }

  const dose: ScoreSection = {
    id: "dose",
    title: "Ottimizzazione della dose e principio ALARA",
    max: 7,
    score: clampScore(esdPoints + dapPoints + optim, 7),
    findings: doseFindings,
    lines: [
      { label: "ESD rispetto al DRL", points: round1(esdPoints), max: 2.5 },
      { label: "DAP rispetto al DRL", points: round1(dapPoints), max: 2.5 },
      { label: "Ottimizzazione", points: round1(Math.max(0, optim)), max: 2 },
    ],
  };
  return { image, positioning, dose, kvp, gridPoints, gridFindings, focalPoints };
}

function districtImage(
  technique: Technique,
  dosimetry: Dosimetry,
  conduct: ExamConduct,
  examContext: ExamContext,
): ScoreSection {
  const findings: Finding[] = [];
  const range = examContext.targetKvpRange;
  const kvp = technique.kvp;
  let kvpScore = 0.4;
  if (range && kvp >= range[0] && kvp <= range[1]) {
    kvpScore = 3.5;
    findings.push({ level: "ok", text: `kVp ${formatNum(kvp, 0)} dentro ${range[0]}–${range[1]} per questo distretto.` });
  } else if (range && fits(kvp, range, 8)) {
    kvpScore = 2.6;
    findings.push({ level: "warn", text: `kVp ${formatNum(kvp, 0)} vicino ma fuori da ${range[0]}–${range[1]}.` });
  } else {
    findings.push({
      level: "error",
      text: `kVp ${formatNum(kvp, 0)} distante dal riferimento ${range ? `${range[0]}–${range[1]}` : "del distretto"}. Penetrazione e scala di contrasto non sono adeguate a questo esame.`,
    });
  }
  const exposure = exposurePoints(dosimetry.ei, dosimetry.di, true);
  findings.push(...exposure.findings);
  let gridPoints = 1.5;
  if (examContext.requiresGrid) {
    if (technique.gridMode === "none") {
      gridPoints = 0.2;
      findings.push({ level: "error", text: "Griglia rimossa: su questo spessore la radiazione diffusa riduce il contrasto." });
    } else {
      findings.push({ level: "ok", text: "Griglia inserita, come richiesto dallo spessore del distretto." });
    }
  } else if (technique.gridMode === "none") {
    findings.push({ level: "ok", text: "Fuori griglia: corretto per polso, piede e caviglia. L'inserimento incrementerebbe la dose senza beneficio." });
  } else {
    gridPoints = 0.2;
    findings.push({ level: "error", text: "Griglia su un'estremità: incremento di dose non giustificato da un guadagno di contrasto." });
  }
  let focalPoints = 1;
  if (examContext.recommendedFocus === "fine") {
    if (technique.focal === "FINE") findings.push({ level: "ok", text: "Fuoco fine: penombra contenuta sull'estremità." });
    else {
      focalPoints = 0.3;
      findings.push({ level: "error", text: "Fuoco grosso su un segmento sottile: la penombra sfoca le corticali." });
    }
  } else if (technique.focal === "FINE") {
    focalPoints = 0.8;
    findings.push({ level: "ok", text: "Fuoco fine accettabile anche dove il riferimento è il fuoco grosso." });
  } else {
    findings.push({ level: "ok", text: "Fuoco grosso coerente con lo spessore del distretto." });
  }
  const held = conduct.practice?.breathCommandGiven === true;
  let sharpPoints = 1;
  if (held) {
    findings.push({
      level: "ok",
      text: examContext.requiresBreathHold === false ? "Comando di immobilità impartito: assenza di artefatto cinetico." : "Comando di apnea impartito prima dell'esposizione.",
    });
  } else {
    sharpPoints = 0.15;
    findings.push({
      level: "error",
      text:
        examContext.requiresBreathHold === false
          ? "Manca il comando «non muova l'arto»: sull'estremità compare un motion blur direzionale."
          : "Manca il comando di apnea: motion blur sul distretto.",
    });
  }
  if (examContext.recommendedAEC === false && technique.exposureMode === "aec") {
    findings.push({ level: "error", text: "AEC su un'estremità: le camere non coperte in modo uniforme determinano una terminazione inattendibile; è indicato il controllo manuale." });
  } else if (examContext.recommendedAEC === false) {
    findings.push({ level: "ok", text: "Esposizione manuale, indicata su questo distretto." });
  } else if (technique.exposureMode === "aec") {
    findings.push({ level: "ok", text: "AEC attiva. Su addome, rachide e spalla la camera centrale è una scelta valida." });
  }
  return {
    id: "image",
    title: "Parametri di acquisizione e qualità dell'immagine",
    max: 10,
    score: clampScore(kvpScore + exposure.points + gridPoints + focalPoints + sharpPoints, 10),
    findings,
    lines: [
      { label: "kVp e penetrazione", points: round1(kvpScore), max: 3.5 },
      { label: "Esposizione ed EI", points: round1(exposure.points), max: 3 },
      { label: "Griglia", points: round1(gridPoints), max: 1.5 },
      { label: "Macchia focale", points: round1(focalPoints), max: 1 },
      { label: "Nitidezza", points: round1(Math.max(0, sharpPoints)), max: 1 },
    ],
  };
}

function districtPosition(technique: Technique, conduct: ExamConduct, examContext: ExamContext): ScoreSection {
  const findings: Finding[] = [];
  const projectionPoints = conduct.practice?.projectionMismatch ? 0.6 : 2;
  findings.push({
    level: conduct.practice?.projectionMismatch ? "warn" : "ok",
    text: conduct.practice?.projectionMismatch
      ? "La proiezione impostata non è tra quelle previste dal caso: è stata resa disponibile un'immagine di altra incidenza."
      : `Proiezione ${technique.projection} coerente con le incidenze previste dal caso.`,
  });
  const table = examContext.recommendedStation === "tavolo";
  let decubitusPoints = 1;
  if (table && technique.decubitus !== "SUPINO" && (examContext.district === "femore" || examContext.district === "addome")) {
    decubitusPoints = 0.4;
    findings.push({ level: "warn", text: "Il riferimento del caso è il decubito supino sul tavolo, che garantisce stabilità e distribuzione uniforme dello spessore." });
  } else {
    findings.push({
      level: "ok",
      text: table ? "Stazione al tavolo coerente con il distretto." : "Stazione allo stativo coerente con il distretto.",
    });
  }
  const held = conduct.practice?.breathCommandGiven === true;
  const breathPoints = held ? 1.5 : 0.15;
  findings.push({
    level: held ? "ok" : "error",
    text: held
      ? examContext.breathTarget === "ESP"
        ? "Comando vocale registrato. Per addome e rachide la fase di riferimento è l'apnea espiratoria."
        : "Immobilità richiesta al paziente prima dell'esposizione."
      : "Nessun comando vocale valido prima dell'esposizione: rischio di artefatto cinetico.",
  });
  const collOk = fits(technique.collW, examContext.targetCollW, 2) && fits(technique.collH, examContext.targetCollH, 2);
  const collWide =
    examContext.targetCollW !== undefined &&
    examContext.targetCollH !== undefined &&
    (technique.collW > examContext.targetCollW[1] + 8 || technique.collH > examContext.targetCollH[1] + 8);
  const collPoints = collOk ? 1.5 : collWide ? 0.7 : 0.9;
  findings.push({
    level: collOk ? "ok" : "warn",
    text: collOk
      ? `Collimazione ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm, coerente con il campo di riferimento del distretto.`
      : `Campo ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm, esterno al riferimento di collimazione: rischio di taglio anatomico o incremento del DAP.`,
  });
  const rotation = Math.abs(technique.patientRotationDeg);
  const rotationPoints = rotation <= 5 ? 1 : rotation <= 10 ? 0.4 : 0.1;
  findings.push({
    level: rotation <= 5 ? "ok" : rotation <= 10 ? "warn" : "error",
    text: `Rotazione ${signed(technique.patientRotationDeg, 0)}°. Oltre 10° l'incidenza corrisponde a un'obliqua, se prevista dal caso.`,
  });
  const shoulderPoints = 0.5;
  findings.push({ level: "ok", text: "Criterio di antiversione delle spalle non applicabile a questo distretto." });
  let markerPoints = 0.5;
  if (technique.markerSide === "none") {
    markerPoints = 0;
    findings.push({ level: "error", text: "Marker anatomico assente: il lato non è identificabile (EUR 16260)." });
  } else {
    findings.push({ level: "ok", text: `Marker ${technique.markerSide} nel campo.` });
  }
  return {
    id: "position",
    title: "Posizionamento e centratura anatomica",
    max: 8,
    score: clampScore(projectionPoints + decubitusPoints + breathPoints + collPoints + rotationPoints + shoulderPoints + markerPoints, 8),
    findings,
    lines: [
      { label: "Proiezione", points: round1(projectionPoints), max: 2 },
      { label: "Decubito", points: round1(decubitusPoints), max: 1 },
      { label: "Respiro", points: round1(breathPoints), max: 1.5 },
      { label: "Inclusione del campo", points: round1(collPoints), max: 1.5 },
      { label: "Simmetria ±3°", points: round1(rotationPoints), max: 1 },
      { label: "Criterio specifico del torace (non applicabile)", points: round1(shoulderPoints), max: 0.5 },
      { label: "Marker", points: round1(markerPoints), max: 0.5 },
    ],
  };
}

function districtDose(
  technique: Technique,
  dosimetry: Dosimetry,
  shotCount: number,
  cumulativeDap: number,
  examContext: ExamContext,
): ScoreSection {
  const drlDap = examContext.drlDap ?? DRL_CHEST_PA.dapDGyCm2;
  const drlEsd = examContext.drlEsd ?? DRL_CHEST_PA.esdMgy;
  const doseRatioEsd = dosimetry.esdMgy / drlEsd;
  const doseRatioDap = dosimetry.dapDGyCm2 / drlDap;
  let esdPoints = band(doseRatioEsd, 2.5);
  let dapPoints = band(doseRatioDap, 2.5);
  const findings: Finding[] = [];
  findings.push({
    level: dosimetry.esdMgy <= drlEsd ? "ok" : "error",
    text: `ESD ${formatNum(dosimetry.esdMgy, 3)} mGy rispetto al DRL di ${formatNum(drlEsd, 2)} mGy del distretto.`,
  });
  findings.push({
    level: dosimetry.dapDGyCm2 <= drlDap ? "ok" : "error",
    text: `DAP ${formatNum(dosimetry.dapDGyCm2, 2)} dGy·cm² rispetto al DRL di ${formatNum(drlDap, 2)} dGy·cm².`,
  });
  if (dosimetry.di < -3) {
    esdPoints *= 0.45;
    dapPoints *= 0.45;
    findings.push({ level: "error", text: "Dose numerica bassa ma immagine non diagnostica. Il principio ALARA non equivale alla sottoesposizione." });
  }
  let optim = 2;
  const sid = examContext.targetSidCm;
  if (sid && (technique.dff < sid[0] - 5 || technique.dff > sid[1] + 15)) {
    optim -= 0.5;
    findings.push({ level: "warn", text: `DFF ${formatNum(technique.dff, 0)} cm fuori da ${sid[0]}–${sid[1]} cm.` });
  } else if (sid) {
    findings.push({ level: "ok", text: `DFF ${formatNum(technique.dff, 0)} cm nel riferimento ${sid[0]}–${sid[1]} cm.` });
  }
  if (examContext.requiresGrid === false && technique.gridMode !== "none") {
    optim -= 0.8;
    findings.push({ level: "error", text: "Griglia su un'estremità: la dose aumenta senza miglioramento del contrasto." });
  } else if (examContext.requiresGrid === true && technique.gridMode === "none") {
    optim -= 0.8;
    findings.push({ level: "error", text: "Griglia omessa su un distretto spesso: il contrasto si riduce e il compenso con i mAs incrementa la dose." });
  } else if (examContext.requiresGrid === false && technique.focal === "FINE" && technique.exposureMode === "manual") {
    findings.push({ level: "ok", text: "Tecnica ottimizzata per l'estremità: fuori griglia, macchia focale fine, controllo manuale." });
  }
  if (shotCount > 1) {
    optim -= Math.min(1.1, (shotCount - 1) * 0.45);
    findings.push({
      level: shotCount > 2 ? "error" : "warn",
      text: `${shotCount} esposizioni. DAP cumulativo ${formatNum(cumulativeDap, 2)} dGy·cm².`,
    });
  }
  return {
    id: "dose",
    title: "Ottimizzazione della dose e principio ALARA",
    max: 7,
    score: clampScore(esdPoints + dapPoints + optim, 7),
    findings,
    lines: [
      { label: "ESD rispetto al DRL", points: round1(esdPoints), max: 2.5 },
      { label: "DAP rispetto al DRL", points: round1(dapPoints), max: 2.5 },
      { label: "Ottimizzazione", points: round1(Math.max(0, optim)), max: 2 },
    ],
  };
}

function districtEvidence(
  technique: Technique,
  analysis: Analysis,
  rejected: RejectedExposure[],
  district: ExamContext,
): GeometryEvidence[] {
  const rows: GeometryEvidence[] = [];
  const range = district.targetKvpRange;
  rows.push({
    cause: `kVp ${formatNum(technique.kvp, 0)}`,
    evidence: range ? `Riferimento del distretto: ${range[0]}–${range[1]} kVp.` : "kVp valutato sul riferimento del caso.",
  });
  rows.push({
    cause: `DI ${signed(analysis.dosimetry.di, 1)}`,
    evidence: "Il DI è calcolato rispetto ai valori di riferimento del distretto.",
  });
  rows.push({
    cause: technique.gridMode === "none" ? "Griglia fuori" : "Griglia inserita",
    evidence: district.requiresGrid
      ? "Questo distretto richiede la griglia."
      : "Questo distretto si esegue fuori griglia.",
  });
  rows.push({
    cause: `Campo ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm`,
    evidence: "La collimazione è valutata sul campo di riferimento del distretto.",
  });
  for (const item of rejected) {
    const coherent = defectsOf(item.technique, district.district && district.district !== "torace" ? district : undefined).includes(item.reason);
    rows.push({
      cause: `Esposizione scartata · ${rejectLabel(item.reason)}`,
      evidence: coherent
        ? "Il motivo di rifiuto corrisponde a un difetto misurato su quell'esposizione."
        : "Il motivo di rifiuto non corrisponde ai difetti misurati su quell'esposizione.",
    });
  }
  rows.push({
    cause: technique.markerSide === "none" ? "Marker assente" : `Marker ${technique.markerSide}`,
    evidence: technique.markerSide === "none" ? "Lato non identificabile." : `Marker ${technique.markerSide} nel campo.`,
  });
  return rows;
}

export function buildGeometryEvidence(
  technique: Technique,
  analysis: Analysis,
  rejected: RejectedExposure[] = [],
  district?: ExamContext,
): GeometryEvidence[] {
  if (district && district.district && district.district !== "torace") {
    return districtEvidence(technique, analysis, rejected, district);
  }
  const state = toRoomGeometry(technique);
  const metrics = computeRoomMetrics(state);
  const rows: GeometryEvidence[] = [];
  const rotation = technique.patientRotationDeg;

  rows.push({
    cause: `Rotazione paziente ${signed(rotation, 0)}°`,
    evidence:
      Math.abs(rotation) <= 3
        ? "Capi mediali delle clavicole simmetrici rispetto ai processi spinosi."
        : "Asimmetria dei capi mediali delle clavicole rispetto ai processi spinosi.",
  });
  rows.push({
    cause: technique.shouldersRolledForward
      ? "Spalle ruotate in avanti"
      : "Spalle non ruotate in avanti",
    evidence: technique.shouldersRolledForward
      ? "Scapole proiettate fuori dai campi polmonari."
      : "Margini mediali delle scapole sovrapposti ai campi polmonari superiori.",
  });
  rows.push({
    cause: `Centratura X ${signed(technique.centeringOffsetXCm, 1)} cm, Y ${signed(technique.centeringOffsetYCm, 1)} cm`,
    evidence: analysis.collimation.clipsApices
      ? "Apici polmonari tagliati dal bordo craniale del campo."
      : analysis.collimation.clipsBases
        ? "Seni costo-frenici tagliati dal bordo caudale del campo."
        : analysis.collimation.clipsLateral
          ? "Profilo laterale del torace fuori dal campo luminoso."
          : "Apici e seni costo-frenici restano dentro il campo, con il torace traslato rispetto al centro del detettore.",
  });
  if (Math.abs(technique.tubeAngulationCCDeg) >= 2) {
    rows.push({
      cause: `Angolazione tubo CC ${signed(technique.tubeAngulationCCDeg, 0)}°`,
      evidence:
        technique.tubeAngulationCCDeg > 0
          ? "Clavicole proiettate cranialmente rispetto agli apici (aspetto lordotico)."
          : "Clavicole proiettate caudalmente sugli apici polmonari.",
    });
  } else {
    rows.push({
      cause: "Angolazione tubo CC 0°",
      evidence: "Clavicole in rapporto fisiologico con gli apici, senza lordosi indotta dal tubo.",
    });
  }
  if (metrics.gridCutoff.factor > 0.2) {
    rows.push({
      cause: metrics.gridCutoff.transverse
        ? `Inclinazione ML ${signed(technique.tubeAngulationMLDeg, 0)}° con griglia inserita`
        : `DFF ${formatNum(technique.dff, 0)} cm fuori fuoco della griglia`,
      evidence: "Grid cutoff: bande chiare di attenuazione ai bordi del campo.",
    });
  } else if (technique.gridMode === "none") {
    rows.push({
      cause: "Griglia rimossa",
      evidence: "Nessun grid cutoff. La radiazione diffusa raggiunge il detettore.",
    });
  } else {
    rows.push({
      cause: `Griglia ${technique.gridMode === "focused_180" ? "focalizzata 180 cm" : "focalizzata 100 cm"} a fuoco`,
      evidence: "Campo uniforme, senza attenuazione periferica da defocalizzazione.",
    });
  }
  rows.push({
    cause: `DI ${signed(analysis.dosimetry.di, 1)}`,
    evidence:
      analysis.dosimetry.di > 3
        ? "Sovraesposizione / dose creep rispetto all'EI target (IEC 62494-1)."
        : analysis.dosimetry.di < -3
          ? "Sottoesposizione: rumore quantico sul detettore."
          : analysis.dosimetry.di >= -1 && analysis.dosimetry.di <= 1
            ? "Esposizione dentro la banda ottimale −1 … +1."
            : "Esposizione fuori dalla banda ottimale, ancora lontana dalle soglie ±3.",
  });
  rows.push({
    cause:
      technique.kvp >= 110 && technique.kvp <= 125
        ? `Alto voltaggio ${formatNum(technique.kvp, 0)} kVp`
        : `kVp ${formatNum(technique.kvp, 0)}`,
    evidence:
      technique.kvp >= 110 && technique.kvp <= 125
        ? "Contrasto osseo ridotto: colonna dorsale, vasi retrocardiaci e parenchima restano leggibili."
        : technique.kvp < 96
          ? "Basso voltaggio: coste molto radiopache e mediastino poco penetrato."
          : "Contrasto intermedio rispetto alla tecnica toracica ad alto voltaggio (110–125 kVp).",
  });
  if (technique.exposureMode === "aec") {
    const { left, center, right } = technique.aecChambers;
    const centerOnly = center && !left && !right;
    rows.push({
      cause: centerOnly
        ? "AEC: sola camera centrale"
        : `AEC: camere ${[right ? "DX" : "", center ? "C" : "", left ? "SX" : ""].filter(Boolean).join("+") || "nessuna"}`,
      evidence: centerOnly
        ? "Terminazione sul mediastino: mAs elevati e campi polmonari sovraesposti."
        : left && right && !center
          ? "Terminazione sulle camere polmonari laterali, fluenza vicina al target se la centratura è sul torace."
          : "Selezione delle camere diversa dallo standard DX+SX del torace PA.",
    });
  } else {
    rows.push({
      cause: `mAs manuali ${formatNum(technique.mas, 1)}`,
      evidence: "Nessuna terminazione automatica: il DI misura direttamente la scelta dei mAs.",
    });
  }
  for (const item of rejected) {
    const coherent = defectsOf(item.technique, district?.district && district.district !== "torace" ? district : undefined).includes(item.reason);
    rows.push({
      cause: `Esposizione scartata · ${rejectLabel(item.reason)}`,
      evidence: coherent
        ? "Il motivo di rifiuto corrisponde a un difetto misurato su quell'esposizione."
        : "Il motivo di rifiuto non corrisponde ai difetti misurati su quell'esposizione.",
    });
  }
  rows.push({
    cause: technique.markerSide === "none" ? "Marker assente" : `Marker ${technique.markerSide}`,
    evidence:
      technique.markerSide === "none"
        ? "Lato anatomico non identificabile sull'immagine."
        : `Marker radiopaco ${technique.markerSide} visibile nell'angolo del campo esposto.`,
  });
  return rows;
}
