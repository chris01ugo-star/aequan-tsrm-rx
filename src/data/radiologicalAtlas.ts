import type { BodyDistrict, Technique } from "@/types/rx";
import { ATLAS_SHAPES, shapeAnchor } from "@/data/atlasShapes";

/** Vista dell'atlante. L'obliqua è una proiezione didattica, non un valore del generatore. */
export type AtlasProjection = "PA" | "AP" | "LL" | "OBLIQUA";

export type AtlasCategory = "osseo" | "parenchima_visceri" | "vascolare_mediastino" | "criterio_correttezza";

/**
 * Geometria normalizzata 0..100 rispetto all'immagine sorgente (JPEG o frame DRR).
 * Il viewer la porta sul frame quadrato insieme a zoom e pan.
 */
export type AtlasShape =
  | { type: "polygon"; points: Array<[number, number]> }
  | { type: "ellipse"; cx: number; cy: number; rx: number; ry: number; rotation?: number }
  | { type: "path"; d: string };

export type AtlasEntry = {
  id: string;
  district: BodyDistrict;
  projection: AtlasProjection;
  label: string;
  /** 0..1 dal bordo sinistro dell'immagine sorgente. È il centro della callout. */
  x: number;
  /** 0..1 dal bordo superiore dell'immagine sorgente. */
  y: number;
  /** Raggio normalizzato, usato solo se manca la sagoma vettoriale. */
  radius?: number;
  shape?: AtlasShape;
  category: AtlasCategory;
  clinicalNote: string;
  /** Parametro che degrada per primo la lettura di questa struttura. */
  artifactSensitivity: string;
};

export const ATLAS_CATEGORY_LABEL: Record<AtlasCategory, string> = {
  osseo: "Osso",
  parenchima_visceri: "Parenchima e visceri",
  vascolare_mediastino: "Vasi e mediastino",
  criterio_correttezza: "Criterio proiettivo",
};

type Row = [
  id: string,
  district: BodyDistrict,
  projection: AtlasProjection,
  label: string,
  x: number,
  y: number,
  category: AtlasCategory,
  clinicalNote: string,
  artifactSensitivity: string,
  radius?: number,
];

function entry(row: Row): AtlasEntry {
  const [id, district, projection, label, x, y, category, clinicalNote, artifactSensitivity, radius] = row;
  const shape = ATLAS_SHAPES[id];
  const anchor = shape ? shapeAnchor(shape) : { x, y };
  return { id, district, projection, label, x: anchor.x, y: anchor.y, category, clinicalNote, artifactSensitivity, radius, shape };
}

const ROWS: Row[] = [
  ["tx-pa-apici", "torace", "PA", "Apici polmonari", 0.36, 0.16, "parenchima_visceri", "Sopra le clavicole, simmetrici. Un apice tagliato non esclude un piccolo pneumotorace.", "collimazione", 0.06],
  ["tx-pa-clavicole", "torace", "PA", "Capi mediali delle clavicole", 0.5, 0.24, "criterio_correttezza", "Equidistanti dai processi spinosi: è il criterio di rotazione del PA, entro ±3°.", "rotazione", 0.05],
  ["tx-pa-scapole", "torace", "PA", "Scapole fuori dai campi", 0.22, 0.34, "criterio_correttezza", "Con le spalle ruotate in avanti i margini mediali si proiettano all'esterno del parenchima.", "rotazione", 0.045],
  ["tx-pa-mediastino", "torace", "PA", "Mediastino", 0.5, 0.42, "vascolare_mediastino", "A 110–125 kVp la colonna e i vasi retrocardiaci restano leggibili, senza chiudere i campi.", "kVp", 0.07],
  ["tx-pa-cuore", "torace", "PA", "Silhouette cardiaca", 0.58, 0.55, "vascolare_mediastino", "In PA il cuore è vicino al detettore. Una DFF ridotta o una proiezione AP ne determinano l'ingrandimento.", "DFF", 0.08],
  ["tx-pa-diaframma", "torace", "PA", "Emidiaframma destro", 0.62, 0.7, "parenchima_visceri", "In inspirio profondo scende e libera le basi. In espirazione la silhouette cardiaca appare ampliata.", "respiro", 0.06],
  ["tx-pa-seni", "torace", "PA", "Seni costo-frenici", 0.68, 0.78, "parenchima_visceri", "Angoli acuti e visibili fino in basso. Il respiro libero ne sfuma i margini e un campo insufficiente li esclude.", "respiro", 0.05],
  ["tx-ll-sterno", "torace", "LL", "Sterno", 0.72, 0.32, "osseo", "Profilo anteriore. Se non è di taglio, il paziente è ruotato rispetto al laterale puro.", "rotazione", 0.04],
  ["tx-ll-colonna", "torace", "LL", "Colonna dorsale", 0.36, 0.46, "osseo", "I corpi devono intravedersi dietro il cuore: è necessaria una tensione elevata.", "kVp", 0.06],
  ["tx-ll-seni", "torace", "LL", "Seni posteriori", 0.55, 0.76, "parenchima_visceri", "Il piccolo versamento si legge qui. L'espirazione ne riduce l'ampiezza e il movimento ne compromette la definizione.", "respiro", 0.05],
  ["tx-ll-cuore", "torace", "LL", "Profilo cardiaco posteriore", 0.48, 0.58, "vascolare_mediastino", "Si giudica solo se i seni posteriori e la colonna sono inclusi.", "DFF", 0.06],

  ["add-ap-diaframma", "addome", "AP", "Cupole diaframmatiche", 0.5, 0.16, "parenchima_visceri", "Vanno incluse per cercare l'aria libera. In espirio il diaframma sale.", "respiro", 0.07],
  ["add-ap-gas", "addome", "AP", "Distribuzione dei gas", 0.42, 0.46, "parenchima_visceri", "I livelli e le anse si leggono con contrasto dei tessuti molli, non con la tensione elevata impiegata nel torace.", "kVp", 0.08],
  ["add-ap-psoas", "addome", "AP", "Margini dello psoas", 0.4, 0.58, "parenchima_visceri", "Scompaiono per primi se manca la griglia: la radiazione diffusa addominale ne riduce il contrasto.", "griglia", 0.05],
  ["add-ap-creste", "addome", "AP", "Creste iliache", 0.5, 0.74, "osseo", "Repero caudale. Insieme al diaframma definiscono l'inclusione dell'addome diretto.", "collimazione", 0.06],
  ["add-ap-sinfisi", "addome", "AP", "Sinfisi pubica", 0.5, 0.9, "criterio_correttezza", "Limite inferiore del campo. La sua esclusione impone la ripetizione.", "collimazione", 0.04],
  ["add-ll-aria", "addome", "LL", "Aria libera sotto il diaframma", 0.62, 0.2, "parenchima_visceri", "Si cerca tra diaframma e fegato, a paziente fermo. L'artefatto cinetico può simularla o mascherarla.", "respiro", 0.05],
  ["add-ll-livelli", "addome", "LL", "Livelli idroaerei", 0.55, 0.48, "parenchima_visceri", "Interfacce orizzontali. Una rotazione le sovrappone alle anse piene.", "rotazione", 0.06],

  ["ra-ap-peduncoli", "rachide", "AP", "Peduncoli L1–L5", 0.5, 0.42, "osseo", "Simmetrici rispetto alla linea mediana. L'asimmetria indica in primo luogo una rotazione del paziente.", "rotazione", 0.07],
  ["ra-ap-corpi", "rachide", "AP", "Corpi vertebrali", 0.5, 0.5, "osseo", "Altezza e limitanti sono valutabili se la griglia riduce la radiazione diffusa addominale.", "griglia", 0.06],
  ["ra-ap-trasversi", "rachide", "AP", "Processi trasversi", 0.34, 0.48, "osseo", "Devono restare nel campo, senza aprirlo fino alle creste se il quesito è lombare.", "collimazione", 0.045],
  ["ra-ap-creste", "rachide", "AP", "Creste iliache", 0.5, 0.78, "criterio_correttezza", "Repero per L4–L5. Servono incluse quando il tratto è lombosacrale.", "collimazione", 0.06],
  ["ra-ll-dischi", "rachide", "LL", "Spazi discali", 0.48, 0.46, "osseo", "Si aprono se il fascio è parallelo al piatto. Un'angolazione errata ne determina la sovrapposizione.", "rotazione", 0.05],
  ["ra-ll-forami", "rachide", "LL", "Forami di coniugazione", 0.42, 0.4, "osseo", "Visibili solo sul laterale vero. Pochi gradi di obliquità li sovrappongono.", "rotazione", 0.045],
  ["ra-ll-sacro", "rachide", "LL", "Sacro e promontorio", 0.58, 0.74, "osseo", "Spesso sottoesposti se i mAs sono quelli del torace o se manca la griglia.", "griglia", 0.05],

  ["sp-ap-testa", "spalla", "AP", "Testa omerale e glenoide", 0.64, 0.48, "osseo", "La testa si proietta sulla glena. In extrarotazione il trochite esce di profilo.", "rotazione", 0.07],
  ["sp-ap-clavicola", "spalla", "AP", "Clavicola distale", 0.46, 0.3, "osseo", "Va inclusa insieme all'acromion. Una tensione eccessiva ne riduce il contrasto rispetto al parenchima polmonare.", "kVp", 0.05],
  ["sp-ap-spazio", "spalla", "AP", "Spazio gleno-omerale", 0.6, 0.46, "criterio_correttezza", "Rima articolare leggibile, senza mosso. Lo spessore del cingolo scapolare richiede la griglia.", "griglia", 0.04],
  ["sp-ap-acromion", "spalla", "AP", "Acromion", 0.58, 0.26, "osseo", "Limite craniale del campo. La sua esclusione impedisce la valutazione dell'articolazione acromion-claveare.", "collimazione", 0.04],
  ["sp-ob-glena", "spalla", "OBLIQUA", "Glena en face", 0.55, 0.48, "osseo", "Nella Grashey la glena è di fronte e lo spazio articolare si apre.", "rotazione", 0.05],
  ["sp-ob-testa", "spalla", "OBLIQUA", "Testa omerale in obliqua", 0.66, 0.5, "osseo", "Si giudica la centratura sulla cavità, non la sovrapposizione del PA.", "rotazione", 0.06],

  ["po-pa-radio", "polso", "PA", "Radio distale", 0.46, 0.38, "osseo", "Corticali nette. La macchia focale grossa e una DFF ridotta ne sfumano i margini.", "penombra", 0.05],
  ["po-pa-ulna", "polso", "PA", "Ulna distale", 0.6, 0.4, "osseo", "Stiloide inclusa. La collimazione resta limitata al carpo e al radio-ulna distale.", "collimazione", 0.04],
  ["po-pa-scafoide", "polso", "PA", "Scafoide", 0.42, 0.55, "osseo", "Osso sottile: perde definizione per primo in presenza di penombra, movimento o griglia non indicata.", "penombra", 0.04],
  ["po-pa-carpo", "polso", "PA", "Fila del carpo", 0.5, 0.62, "osseo", "Interlinee visibili a 50–55 kVp. Una tensione eccessiva ne riduce il contrasto.", "kVp", 0.05],
  ["po-pa-campo", "polso", "PA", "Campo sul polso", 0.5, 0.7, "criterio_correttezza", "Radio, ulna e carpo dentro, dita non obbligatorie. Fuori griglia.", "griglia", 0.06],
  ["po-ll-allineamento", "polso", "LL", "Allineamento radio-lunato", 0.5, 0.42, "criterio_correttezza", "Radio, semilunare e capitato sulla stessa linea. L'obliquità altera l'allineamento.", "rotazione", 0.045],
  ["po-ll-semilunare", "polso", "LL", "Semilunare", 0.52, 0.55, "osseo", "Si legge di profilo. Il movimento dell'arto ne compromette la definizione.", "respiro", 0.035],
  ["po-ob-scafoide", "polso", "OBLIQUA", "Scafoide in obliqua", 0.44, 0.52, "osseo", "L'obliqua lo allunga e lo stacca dal capitato. Pochi gradi in più lo sovrappongono.", "rotazione", 0.04],
  ["po-ob-trapezio", "polso", "OBLIQUA", "Trapezio", 0.38, 0.64, "osseo", "Si cerca verso il primo metacarpo. Un campo eccedente ne riduce il contrasto per radiazione diffusa.", "collimazione", 0.035],

  ["fe-ap-testa", "femore", "AP", "Testa e collo", 0.46, 0.22, "osseo", "Segmento prossimale. La rima e il collo si leggono supini, senza far caricare l'arto.", "rotazione", 0.06],
  ["fe-ap-trocanteri", "femore", "AP", "Trocanteri", 0.36, 0.32, "osseo", "Il grande trocantere di profilo conferma l'AP. Una rotazione del piede lo nasconde.", "rotazione", 0.04],
  ["fe-ap-diafisi", "femore", "AP", "Diafisi e corticali", 0.48, 0.58, "osseo", "Due corticali continue. In assenza di griglia la radiazione diffusa ne riduce il contrasto.", "griglia", 0.05],
  ["fe-ap-inclusione", "femore", "AP", "Inclusione del segmento", 0.5, 0.78, "criterio_correttezza", "Anca o ginocchio nel campo secondo il tratto. Un campo eccedente irradia il bacino senza beneficio.", "collimazione", 0.06],
  ["fe-ll-collo", "femore", "LL", "Collo in laterale", 0.48, 0.26, "osseo", "Il collo si proietta senza l'obliquità dell'otturatore. È una vista a sé, non l'AP distale.", "rotazione", 0.05],
  ["fe-ll-corticali", "femore", "LL", "Corticali laterali", 0.55, 0.55, "osseo", "Il mezzo di sintesi si giudica di profilo. Il movimento della coscia ne sdoppia il profilo.", "respiro", 0.045],
  ["fe-ob-profilo", "femore", "OBLIQUA", "Profilo obliquo della diafisi", 0.5, 0.5, "osseo", "Mostra la corticale non vista sull'AP. Non sostituisce il laterale del collo.", "rotazione", 0.05],

  ["pi-ap-falangi", "piede", "AP", "Falangi", 0.5, 0.22, "osseo", "Inclusione distale. Una tensione eccessiva ne riduce il contrasto.", "kVp", 0.05],
  ["pi-ap-metatarsi", "piede", "AP", "Metatarsi", 0.5, 0.52, "osseo", "Corticali e spazi intermetatarsali. La macchia focale fine limita la penombra che ne sfumerebbe i margini.", "penombra", 0.05],
  ["pi-ap-tarso", "piede", "AP", "Tarso", 0.5, 0.74, "osseo", "Spessore maggiore rispetto alle falangi: con mAs insufficienti aumenta il rumore quantico.", "dose", 0.05],
  ["pi-ap-campo", "piede", "AP", "Collimazione del piede", 0.5, 0.62, "criterio_correttezza", "Fuori griglia, manuale. La griglia incrementerebbe la dose senza beneficio.", "griglia", 0.07],
  ["pi-ob-quinto", "piede", "OBLIQUA", "Base del quinto metatarso", 0.28, 0.6, "osseo", "Sede tipica di frattura da avulsione. L'AP la sovrappone.", "rotazione", 0.04],
  ["pi-ob-cuboide", "piede", "OBLIQUA", "Cuboide", 0.36, 0.7, "osseo", "Si stacca dal tarso in obliqua. Una rotazione eccessiva lo sovrappone al calcagno.", "rotazione", 0.04],
  ["pi-ll-astragalo", "piede", "LL", "Astragalo", 0.55, 0.46, "osseo", "Cupola di profilo. Un piede non di taglio la ovalizza.", "rotazione", 0.045],
  ["pi-ll-calcagno", "piede", "LL", "Calcagno", 0.4, 0.72, "osseo", "Corticale plantare continua. L'artefatto cinetico può simularne l'interruzione.", "respiro", 0.05],

  ["ca-ap-mortaio", "caviglia", "AP", "Mortaio tibio-astragalico", 0.5, 0.52, "osseo", "Tibia, perone e astragalo. Lo spazio articolare deve risultare simmetrico.", "rotazione", 0.055],
  ["ca-ap-malleoli", "caviglia", "AP", "Malleoli", 0.36, 0.62, "osseo", "Entrambi nel campo. La penombra del fuoco grosso ne perde il margine.", "penombra", 0.04],
  ["ca-ap-rima", "caviglia", "AP", "Rima articolare", 0.5, 0.58, "criterio_correttezza", "A 55–62 kVp resta aperta. Tensione elevata e griglia non sono indicate.", "kVp", 0.04],
  ["ca-ll-astragalo", "caviglia", "LL", "Cupola astragalica", 0.52, 0.5, "osseo", "Di profilo nel laterale vero. È il criterio per non chiamare obliqua un laterale.", "rotazione", 0.045],
  ["ca-ll-calcagno", "caviglia", "LL", "Calcagno", 0.4, 0.74, "osseo", "Tuberosità inclusa. Un campo centrato troppo in alto la esclude.", "collimazione", 0.05],
  ["ca-ob-seno", "caviglia", "OBLIQUA", "Seno del tarso", 0.48, 0.6, "osseo", "Si apre nell'obliqua. Sull'AP è sovrapposto.", "rotazione", 0.04],
  ["ca-ob-malleolo", "caviglia", "OBLIQUA", "Malleolo libero", 0.38, 0.56, "osseo", "L'obliqua stacca un malleolo dalla tibia. L'angolo è corretto quando non si osserva sovrapposizione.", "rotazione", 0.04],
];

export const RADIOLOGICAL_ATLAS: AtlasEntry[] = ROWS.map(entry);

const ORDER: AtlasProjection[] = ["PA", "AP", "LL", "OBLIQUA"];

export function atlasViews(district: BodyDistrict): AtlasProjection[] {
  const present = new Set(RADIOLOGICAL_ATLAS.filter((item) => item.district === district).map((item) => item.projection));
  return ORDER.filter((view) => present.has(view));
}

export function atlasProjectionOf(technique: Pick<Technique, "projection" | "patientRotationDeg">): AtlasProjection {
  if (Math.abs(technique.patientRotationDeg) >= 10) return "OBLIQUA";
  if (technique.projection === "LL") return "LL";
  if (technique.projection === "AP") return "AP";
  return "PA";
}

export function atlasEntries(district: BodyDistrict, projection: AtlasProjection): AtlasEntry[] {
  const exact = RADIOLOGICAL_ATLAS.filter((item) => item.district === district && item.projection === projection);
  if (exact.length > 0) return exact;
  const views = atlasViews(district);
  const fallback = views[0];
  if (!fallback) return [];
  return RADIOLOGICAL_ATLAS.filter((item) => item.district === district && item.projection === fallback);
}
