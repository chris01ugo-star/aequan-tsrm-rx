import { districtGuide, presetForDistrict, referenceGridMode, type DistrictGuide } from "@/data/anatomyPresets";
import type { BodyDistrict, ClinicalCase, GridMode, MarkerSide } from "@/types/rx";

/**
 * Lessico didattico per distretto. I valori numerici non stanno qui:
 * arrivano dai metadati del caso o, in assenza, dal preset del distretto.
 */
export type DistrictTeaching = {
  /** «del torace», «della spalla». */
  of: string;
  /** «sul torace», «sulla spalla». */
  on: string;
  /** Strutture da includere nel campo. */
  include: string;
  /** Punto di ingresso del raggio centrale. */
  centring: string;
  /** Tessuti irradiati senza beneficio da un campo eccedente. */
  excess: string;
  /** Strutture su cui un metallo produce un artefatto radiopaco. */
  overlap: string;
  rotation: string;
  motion: string;
  lowKvp: string;
  highKvp: string;
  /** Effetto della griglia: presente se il distretto la richiede, assente se è un'estremità. */
  grid: string;
  focus: string;
  decubitus: string;
  respiration: string;
  /** Istruzione da impartire prima dell'ingresso in sala. */
  instruction: string;
};

const TEACHING: Record<BodyDistrict, DistrictTeaching> = {
  torace: {
    of: "del torace",
    on: "sul torace",
    include: "apici polmonari, seni costofrenici e profili laterali della gabbia toracica",
    centring: "sulla linea mediana, a livello di T7 (angolo inferiore delle scapole)",
    excess: "collo e addome superiore",
    overlap: "apici, campi polmonari e basi",
    rotation: "le estremità mediali delle clavicole non risultano equidistanti dai processi spinosi e la diversa trasparenza dei due emitoraci può simulare un addensamento",
    motion: "il movimento del diaframma sfuma i seni costofrenici e la trama vascolare delle basi",
    lowKvp: "il mediastino e la regione retrocardiaca non vengono penetrati; il compenso con i mAs incrementa ESD e DAP",
    highKvp: "il contrasto del parenchima si riduce e gli addensamenti tenui perdono risalto",
    grid: "alla tensione impiegata la radiazione diffusa vela il parenchima e riduce il contrasto degli addensamenti",
    focus: "la penombra geometrica cancella i piccoli vasi e i margini delle lesioni fini",
    decubitus: "In clinostatismo il fascio attraversa il torace in senso antero-posteriore: la silhouette cardiaca subisce un ingrandimento geometrico e i livelli liquidi non sono valutabili",
    respiration: "L'inspirazione profonda abbassa il diaframma, espande le basi e aumenta il contrasto naturale aria-tessuti",
    instruction: "Illustrare la postura, l'antiversione delle spalle e l'apnea inspiratoria",
  },
  addome: {
    of: "dell'addome",
    on: "sull'addome",
    include: "le strutture comprese tra le cupole diaframmatiche e la sinfisi pubica",
    centring: "sulla linea mediana, a livello delle creste iliache",
    excess: "basi polmonari e radice delle cosce",
    overlap: "anse intestinali, livelli idroaerei e pelvi",
    rotation: "ali iliache e processi spinosi risultano asimmetrici e la distribuzione del gas intestinale diventa di difficile lettura",
    motion: "il movimento diaframmatico sfuma i profili delle anse e i margini dei livelli idroaerei",
    lowKvp: "lo spessore addominale non viene penetrato: aumentano rumore quantico e carico in mAs, quindi la dose cutanea",
    highKvp: "il contrasto tra gas, tessuti molli e margini renali si riduce, anche per l'aumento della radiazione diffusa",
    grid: "lo spessore irradiato genera una quota elevata di radiazione diffusa, che riduce il contrasto dei tessuti molli",
    focus: "il carico termico richiesto dallo spessore addominale non è sostenibile dalla macchia focale fine a tempi brevi",
    decubitus: "Il diretto addominale di riferimento si acquisisce in decubito supino: lo spessore si distribuisce in modo uniforme e il paziente dolente mantiene l'immobilità",
    respiration: "L'apnea espiratoria solleva il diaframma e riduce lo spessore addominale, quindi diminuisce la radiazione diffusa e la compressione delle anse",
    instruction: "Illustrare il decubito supino, l'immobilità e l'apnea espiratoria",
  },
  rachide: {
    of: "del rachide lombosacrale",
    on: "sul rachide lombosacrale",
    include: "corpi vertebrali lombari, spazi discali e passaggio lombosacrale",
    centring: "sulla linea mediana, a livello delle creste iliache",
    excess: "fianchi e organi pelvici",
    overlap: "corpi vertebrali, peduncoli e articolazioni sacroiliache",
    rotation: "i processi spinosi si allontanano dalla linea mediana e i peduncoli appaiono asimmetrici, simulando un'alterazione dell'allineamento",
    motion: "il movimento respiratorio sfuma le limitanti somatiche e gli spazi discali",
    lowKvp: "i corpi vertebrali non vengono penetrati; il compenso con i mAs incrementa la dose agli organi pelvici",
    highKvp: "il contrasto osseo si riduce e trabecolatura e limitanti somatiche perdono definizione",
    grid: "lo spessore lombare genera una quota elevata di radiazione diffusa, che vela limitanti e spazi discali",
    focus: "il carico termico richiesto dallo spessore lombare non è sostenibile dalla macchia focale fine a tempi brevi",
    decubitus: "In decubito supino, con anche e ginocchia flesse, la lordosi lombare si riduce e gli spazi discali risultano più paralleli al fascio",
    respiration: "L'apnea espiratoria riduce lo spessore addominale anteposto al rachide e arresta il movimento",
    instruction: "Illustrare il decubito supino, l'immobilità e l'apnea espiratoria",
  },
  spalla: {
    of: "della spalla",
    on: "sulla spalla",
    include: "testa omerale, glena, acromion e clavicola distale",
    centring: "in corrispondenza del processo coracoideo",
    excess: "collo, tiroide ed emitorace adiacente",
    overlap: "clavicola, articolazione acromion-claveare e testa omerale",
    rotation: "il rapporto tra testa omerale e glena si modifica e la sovrapposizione può simulare o mascherare una lussazione",
    motion: "l'atto respiratorio trascina il cingolo scapolare e sfuma il profilo della testa omerale",
    lowKvp: "la testa omerale sovrapposta alla glena non viene penetrata e aumenta il carico in mAs",
    highKvp: "il contrasto osseo si riduce e le rime di frattura sottili perdono risalto",
    grid: "lo spessore del cingolo scapolare genera radiazione diffusa, che riduce il contrasto della trabecolatura",
    focus: "la scelta della macchia focale va commisurata allo spessore del cingolo e al tempo di esposizione",
    decubitus: "In ortostatismo la spalla traumatica si accosta al detettore senza carico sull'arto e senza mobilizzazioni dolorose",
    respiration: "Una breve sospensione del respiro stabilizza il cingolo scapolare durante l'esposizione",
    instruction: "Illustrare l'accostamento della spalla al detettore, l'immobilità dell'arto e la breve apnea",
  },
  polso: {
    of: "del polso",
    on: "sul polso",
    include: "radio e ulna distali, carpo e basi metacarpali",
    centring: "al centro del carpo, tra i processi stiloidei",
    excess: "avambraccio prossimale e dita",
    overlap: "radio distale, carpo e interlinee articolari",
    rotation: "radio e ulna distali si sovrappongono e l'allineamento articolare non è più valutabile",
    motion: "il movimento dell'arto sfuma le corticali e può nascondere una rima di frattura composta",
    lowKvp: "la corticale non viene penetrata in modo sufficiente e l'esposizione richiede più mAs",
    highKvp: "il contrasto tra corticale, trabecolatura e parti molli si riduce",
    grid: "lo spessore ridotto genera poca radiazione diffusa: la griglia assorbirebbe fascio primario e imporrebbe più mAs, quindi più dose, senza un guadagno di contrasto",
    focus: "la penombra geometrica sfuma trabecolatura e rime di frattura sottili",
    decubitus: "L'arto si appoggia direttamente sul detettore: la distanza oggetto-detettore ridotta limita ingrandimento e penombra",
    respiration: "Il respiro non influenza il distretto: il requisito è l'immobilità dell'arto",
    instruction: "Illustrare l'appoggio del polso sul detettore e l'immobilità dell'arto",
  },
  femore: {
    of: "del femore",
    on: "sul femore",
    include: "il segmento femorale in esame e l'articolazione adiacente",
    centring: "sull'asse diafisario, al centro del segmento in esame",
    excess: "bacino e arto controlaterale",
    overlap: "diafisi, regione trocanterica ed eventuali mezzi di sintesi",
    rotation: "collo e trocanteri si proiettano in modo anomalo e l'asse diafisario non è più valutabile",
    motion: "il movimento della coscia sfuma le corticali e il profilo dei mezzi di sintesi",
    lowKvp: "lo spessore della coscia non viene penetrato e aumenta il carico in mAs",
    highKvp: "il contrasto tra corticale, canale midollare e parti molli si riduce",
    grid: "lo spessore della coscia genera radiazione diffusa, che riduce il contrasto di corticali e canale midollare",
    focus: "il carico termico richiesto dallo spessore della coscia va compensato con la macchia focale adeguata",
    decubitus: "Il decubito supino evita il carico sull'arto traumatizzato e mantiene stabile il segmento in esame",
    respiration: "Il respiro non influenza il distretto: il requisito è l'immobilità dell'arto",
    instruction: "Illustrare il decubito supino, l'assenza di carico e l'immobilità della coscia",
  },
  piede: {
    of: "del piede",
    on: "sul piede",
    include: "falangi, metatarsi e tarso",
    centring: "alla base del terzo metatarso",
    excess: "gamba e arto controlaterale",
    overlap: "metatarsi, falangi e articolazione di Lisfranc",
    rotation: "i metatarsi si sovrappongono e gli spazi intermetatarsali non sono più valutabili",
    motion: "il movimento dell'avampiede sfuma le corticali e può nascondere una rima di frattura composta",
    lowKvp: "il tarso non viene penetrato in modo sufficiente e l'esposizione richiede più mAs",
    highKvp: "il contrasto delle falangi e delle corticali metatarsali si riduce",
    grid: "lo spessore ridotto genera poca radiazione diffusa: la griglia assorbirebbe fascio primario e imporrebbe più mAs, quindi più dose, senza un guadagno di contrasto",
    focus: "la penombra geometrica sfuma trabecolatura e rime di frattura sottili",
    decubitus: "La pianta del piede si appoggia sul detettore: la distanza oggetto-detettore ridotta limita ingrandimento e penombra",
    respiration: "Il respiro non influenza il distretto: il requisito è l'immobilità dell'arto",
    instruction: "Illustrare l'appoggio del piede sul detettore e l'immobilità dell'arto",
  },
  caviglia: {
    of: "della caviglia",
    on: "sulla caviglia",
    include: "malleoli, mortasa tibio-tarsica e astragalo",
    centring: "al punto medio tra i malleoli",
    excess: "gamba prossimale e avampiede",
    overlap: "malleoli, mortasa e sindesmosi",
    rotation: "la mortasa non si apre in modo simmetrico e lo spazio articolare può apparire falsamente ampliato o ridotto",
    motion: "il movimento dell'arto sfuma i profili malleolari e può nascondere una rima di frattura composta",
    lowKvp: "la regione astragalica non viene penetrata in modo sufficiente e l'esposizione richiede più mAs",
    highKvp: "il contrasto delle corticali malleolari si riduce",
    grid: "lo spessore ridotto genera poca radiazione diffusa: la griglia assorbirebbe fascio primario e imporrebbe più mAs, quindi più dose, senza un guadagno di contrasto",
    focus: "la penombra geometrica sfuma trabecolatura e rime di frattura sottili",
    decubitus: "L'arto si appoggia sul detettore senza carico: la distanza oggetto-detettore ridotta limita ingrandimento e penombra",
    respiration: "Il respiro non influenza il distretto: il requisito è l'immobilità dell'arto",
    instruction: "Illustrare l'appoggio della caviglia sul detettore, l'assenza di carico e l'immobilità",
  },
};

export function districtOf(clinical?: Pick<ClinicalCase, "district"> | null): BodyDistrict {
  return clinical?.district ?? "torace";
}

export function districtTeaching(clinical?: Pick<ClinicalCase, "district"> | null): DistrictTeaching {
  return TEACHING[districtOf(clinical)];
}

export type CaseTargets = {
  guide: DistrictGuide;
  kvp: [number, number];
  mas: [number, number];
  grid: boolean;
  /** Focale della griglia di riferimento, o assente. */
  gridMode: GridMode;
  aec: boolean;
  fineFocus: boolean;
  /** Incidenze previste, nell'ordine del caso. */
  views: string[];
  /** Lato riportato dalla richiesta, se presente. */
  side: Exclude<MarkerSide, "none"> | null;
};

/** Riferimenti del torace PA adulto, usati quando il caso non riporta i propri. */
const CHEST_KVP: [number, number] = [110, 125];
const CHEST_MAS: [number, number] = [1.5, 8];

/** Intervallo di kVp del caso; senza, quello del torace o il valore del preset ±5%. */
export function referenceKvp(source: { district?: BodyDistrict; targetKvpRange?: [number, number] }): [number, number] {
  if (source.targetKvpRange) return source.targetKvpRange;
  if (districtOf(source) === "torace") return CHEST_KVP;
  const { refKv } = presetForDistrict(source.district);
  return [Math.round(refKv * 0.95), Math.round(refKv * 1.05)];
}

function requestedSide(clinical: ClinicalCase): CaseTargets["side"] {
  const text = `${clinical.title} ${clinical.indication} ${clinical.history}`;
  if (/\bdestr[oa]\b/i.test(text)) return "DX";
  if (/\bsinistr[oa]\b/i.test(text)) return "SX";
  return null;
}

/** Riferimenti tecnici del caso. Da mostrare solo in modalità guidata o dopo la consegna. */
export function caseTargets(clinical: ClinicalCase): CaseTargets {
  const views = clinical.builtInImages ? Object.keys(clinical.builtInImages) : ["PA", "LL"];
  return {
    guide: districtGuide(clinical),
    kvp: referenceKvp(clinical),
    mas: clinical.targetMasRange ?? CHEST_MAS,
    grid: referenceGridMode(clinical) !== "none",
    gridMode: referenceGridMode(clinical),
    aec: clinical.recommendedAEC ?? true,
    fineFocus: clinical.recommendedFocus !== "grosso",
    views,
    side: requestedSide(clinical),
  };
}
