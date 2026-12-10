import { metalStillOn, type Acceptance } from "@/components/sim/examSession";
import type { ClinicalCase, Technique } from "@/types/rx";

export function Teach({ tone = "now", text }: { tone?: "now" | "watch" | "ready"; text: string }) {
  const kicker = tone === "watch" ? "Se lasci così" : tone === "ready" ? "Puoi cambiare stazione" : "Perché lo fai";
  const skin =
    tone === "watch"
      ? "border-[#f0dfc4] bg-[#fdf3e3] text-[#7a4a0c]"
      : tone === "ready"
        ? "border-[#cfe0d8] bg-[#e6f1ec] text-[#1f3b33]"
        : "border-[#d5e4dc] bg-[#f4faf7] text-[#1f3b33]";
  return (
    <div className={`shrink-0 rounded-[20px] border px-4 py-3 ${skin}`}>
      <p className="text-[11px] font-semibold tracking-[0.06em] uppercase">{kicker}</p>
      <p className="mt-1 text-[13px] leading-relaxed">{text}</p>
    </div>
  );
}

export function acceptanceLesson(acceptance: Acceptance, clinical: ClinicalCase): { tone: "now" | "watch" | "ready"; text: string } {
  if (acceptance.modality && acceptance.modality !== "RX") {
    return {
      tone: "watch",
      text: "La TC, la RM o la medicina nucleare non rispondono a questa richiesta. Esporre un’altra metodica dà una lastra inutile e una dose che il quesito di polmonite non chiedeva.",
    };
  }
  if (acceptance.district && acceptance.district !== "TORACE") {
    return {
      tone: "watch",
      text: "Il dolore è toracico. Un ginocchio, un addome o un rachide non mostrano la polmonite: il paziente avrebbe preso dose sul distretto sbagliato.",
    };
  }
  if (!acceptance.modality || !acceptance.district) {
    return {
      tone: "now",
      text: "La richiesta parla di tosse, febbre e dolore toracico. Il quesito di polmonite si risponde con una radiografia del torace: metodica e distretto si leggono dalla clinica, non si indovinano.",
    };
  }
  if (!acceptance.identity) {
    return {
      tone: "now",
      text: "Fatti dire nome e data di nascita. Il braccialetto si legge, ma è il paziente a confermare di essere quella persona: altrimenti la lastra finisce nel fascicolo di un altro.",
    };
  }
  if (!acceptance.documents) {
    return {
      tone: "now",
      text: "Chiedi se esistono lastre precedenti. Un addensamento già noto cambia il significato di quello di oggi; senza storia giudichi un’immagine isolata.",
    };
  }
  if (!acceptance.tolerance) {
    return {
      tone: "now",
      text: "Chiedi se sta in piedi e se riesce a trattenere il respiro. Se non collabora, il PA in apnea non è eseguibile: si cambia proiezione prima di entrare, non a tubo acceso.",
    };
  }
  if (!acceptance.risMatch) {
    return {
      tone: "now",
      text: "Confronta la richiesta con la persona che hai davanti. Confermare la corrispondenza vuol dire: stesso paziente, stesso esame. Se qualcosa non torna, si ferma qui.",
    };
  }
  if (!acceptance.sideChecked) {
    return {
      tone: "now",
      text: "Il torace è bilaterale, ma il quesito è a destra. Segnare il lato ti obbliga a non dare per scontato il marker che metterai sulla lastra.",
    };
  }
  if (!acceptance.consentObtained) {
    return {
      tone: "now",
      text: "Il consenso è questo: ha capito che farai una radiografia del torace e accetta. Non è una voce da chiudere per sbloccare il pulsante.",
    };
  }
  if (!acceptance.pregnancyStatus) {
    return {
      tone: "now",
      text: /^f/i.test(clinical.sex.trim())
        ? "Registra lo screening. Una gravidanza possibile si discute prima del fascio, non dopo la lastra."
        : "Per questo paziente lo screening gravidanza non si applica. Registralo lo stesso: nel fascicolo deve restare che ci hai pensato.",
    };
  }
  if (metalStillOn(acceptance, clinical)) {
    return {
      tone: "watch",
      text: "Ha ancora addosso oggetti nel campo del torace. Catenina, bottoni o orologio possono coprire la base dove cerchi la polmonite. Si tolgono prima di posizionare.",
    };
  }
  if (!acceptance.protection) {
    return {
      tone: "now",
      text: "Sul torace dell’adulto non si mette piombo dentro il fascio. La protezione, qui, è collimare e non ripetere lo scatto. Le altre due voci coprono o non cambiano ciò che devi vedere.",
    };
  }
  if (acceptance.protection === "contact") {
    return {
      tone: "watch",
      text: "La schermatura dentro il campo copre il torace che devi leggere e non è la pratica di routine. La dose si riduce chiudendo il campo, non coprendo il polmone.",
    };
  }
  if (acceptance.protection === "apron") {
    return {
      tone: "watch",
      text: "Il camice fuori dal torace non modifica questa lastra. L’atto che protegge, in questo esame, è la collimazione sul volume polmonare.",
    };
  }
  if (!acceptance.instruction) {
    return {
      tone: "now",
      text: "Digli cosa dovrà fare in sala: spalle in avanti e apnea inspiratoria. Allo scatto non c’è tempo di spiegarlo, e senza quell’istruzione le basi escono mosse.",
    };
  }
  if (acceptance.instruction === "none") {
    return {
      tone: "watch",
      text: "Senza istruzione trattiene il respiro a caso o si muove. La lastra si ripete: è dose in più, non prudenza.",
    };
  }
  return {
    tone: "ready",
    text: "Accettazione coerente con la richiesta. In sala vedrai l’effetto di queste scelte: metalli rimossi, lato noto, paziente che sa come respirare.",
  };
}

export function roomLesson(technique: Technique): string {
  if (technique.decubitus === "SUPINO") {
    return "Il paziente è disteso. Anche se più avanti selezioni PA, il tubo è sopra e il detettore sotto: è un AP. Il cuore si ingrandisce e le basi possono restare fuori. Questo paziente cammina: la proiezione di riferimento è in piedi.";
  }
  if (technique.projection === "AP") {
    return "In AP il fascio entra da davanti e il cuore si allontana dal detettore, quindi sembra più grande. Per una polmonite in un deambulante il detettore sta davanti al petto e il tubo dietro: è il PA.";
  }
  if (technique.respiration === "ESP") {
    return "L’apnea espiratoria schiaccia i polmoni contro il diaframma. L’addensamento basale che stai cercando si confonde con l’addome. Si chiede un’inspirazione profonda, poi lo stop.";
  }
  if (technique.respiration === "LIBERO") {
    return "A respiro libero lo scatto prende il diaframma che sale. L’immagine esce mossa proprio alla base, dove la clinica mette la polmonite.";
  }
  if (technique.projection === "PA" && !technique.shouldersRolledForward) {
    return "In PA, se le spalle restano indietro, le scapole cadono sui polmoni e imitano un’opacità. Il paziente abbraccia il detettore e porta le spalle in avanti: le scapole escono dal campo polmonare.";
  }
  if (Math.abs(technique.patientRotationDeg) > 3) {
    return "È ruotato di lato. Le clavicole non sono più equidistanti dalle spinose: un’opacità può sembrare più estesa solo perché il torace è storto.";
  }
  if (technique.dff < 170) {
    return "Il tubo è vicino. Il cuore si ingrandisce e la penombra aumenta: a 100 cm un cuore normale può sembrare malato. Il torace PA dell’adulto si fa a 180 cm.";
  }
  if (Math.abs(technique.tubeAngulationCCDeg) > 3 || Math.abs(technique.tubeAngulationMLDeg) > 3) {
    return "Il tubo non è perpendicolare al detettore. Coste e reperi si deformano: in PACS non potrai fidarti dei confini che vedi.";
  }
  if (Math.abs(technique.centeringOffsetXCm) > 2 || Math.abs(technique.centeringOffsetYCm) > 2) {
    return "Il raggio centrale non è sul torace. Da una parte tagli il polmone, dall’altra includi collo o addome: dose senza informazione.";
  }
  if (technique.collW < 30 || technique.collH < 32) {
    return "Il campo è stretto. Senza apici o seni costofrenici non puoi dire se l’addensamento tocca il diaframma.";
  }
  if (technique.collW > 43 || technique.collH > 43) {
    return "Il campo è aperto oltre il torace. Irradi collo e addome senza aggiungere nulla sulla polmonite, e la dose sale.";
  }
  if (technique.markerSide === "none") {
    return "Manca il marker. Senza DX o SX non puoi affermare da che lato è l’addensamento: è un errore di lato, non un dettaglio grafico.";
  }
  if (technique.markerSide === "SX") {
    return "Hai marcato il sinistro. Il quesito è a destra: in PA il destro del paziente sta a sinistra della lastra, ed è lì che va il marker DX.";
  }
  return "Sala coerente con un torace PA: in piedi, spalle avanti, apnea inspiratoria, tubo a 180 cm, campo sul torace, marker DX. Esci e chiudi la porta. Lo scatto si comanda da fuori.";
}

export function consoleLesson(technique: Technique, doorClosed: boolean, breathHeld: boolean, shots: number): { tone: "now" | "watch" | "ready"; text: string } {
  if (!doorClosed) {
    return {
      tone: "watch",
      text: "La porta è aperta e il generatore non parte. Chi è ancora in sala starebbe nel fascio diffuso. Si esce, si chiude, e solo allora si parla al paziente dall’interfono.",
    };
  }
  if (technique.kvp < 100) {
    return {
      tone: "watch",
      text: `Sei a ${technique.kvp} kV. Sotto i 100 kV il mediastino dell’adulto non si penetra: per vedere attraverso il cuore alzi i mAs e la dose cresce. Il torace PA digitale sta di solito tra 110 e 125 kV.`,
    };
  }
  if (technique.kvp > 130) {
    return {
      tone: "watch",
      text: `${technique.kvp} kV appiattisce osso e polmone. Un addensamento poco denso sparisce nel grigio proprio quando ti serve vederlo.`,
    };
  }
  if (technique.exposureMode === "aec") {
    const { left, center, right } = technique.aecChambers;
    if (!left && !center && !right) {
      return {
        tone: "watch",
        text: "AEC senza camere: il generatore non sa quando fermare il fascio. Sul PA si accendono le due laterali, quelle che leggono il polmone, non la colonna.",
      };
    }
    if (center || left !== right) {
      return {
        tone: "watch",
        text: center
          ? "La camera centrale legge la colonna, più densa del polmone, e chiude tardi. L’immagine viene troppo nera e la dose sale. Per il PA lascia solo le camere laterali."
          : "Le due camere laterali vanno insieme: leggono i due polmoni. Una sola camera espone in modo asimmetrico e il lato non letto resta rumoroso.",
      };
    }
  }
  if (!technique.grid) {
    return {
      tone: "watch",
      text: "Senza griglia, a questi kV, la radiazione diffusa vela il polmone. Il contrasto crolla e l’addensamento si legge male. Sul torace adulto la griglia resta inserita.",
    };
  }
  if (technique.focal === "GROSSA") {
    return {
      tone: "watch",
      text: "Il fuoco grosso allarga la penombra sui piccoli vasi. Sul parenchima si usa il fuoco fine: è ciò che distingue un vaso da un piccolo nodulo.",
    };
  }
  if (technique.exposureMode === "manual" && technique.mas > 8) {
    return {
      tone: "watch",
      text: `${technique.mas} mAs manuali sono tanti per un torace digitale intorno ai 120 kV. Se l’immagine è scura, si rivede il kV, non si aggiunge dose.`,
    };
  }
  if (!breathHeld) {
    return {
      tone: "now",
      text:
        shots > 0
          ? "Hai già una lastra. Un altro scatto senza un difetto vero (movimento, campo tagliato, esposizione) è solo dose. Se ripeti, dai di nuovo l’apnea inspiratoria e scatta nella finestra in cui trattiene."
          : "Dall’interfono: inspiri a fondo e trattieni. Se scatti a respiro libero il diaframma si muove e le basi, dove cerchi la polmonite, escono mosse. Il comando dura pochi secondi: eroga dentro quella finestra.",
    };
  }
  return {
    tone: "ready",
    text: "Il paziente sta trattenendo il respiro e la tecnica è nel range del torace PA. È la finestra dello scatto: una sola esposizione, poi lo fai respirare.",
  };
}
