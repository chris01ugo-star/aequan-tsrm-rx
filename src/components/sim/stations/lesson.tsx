import { expectedDistrict, metalStillOn, pregnancyApplicable, type Acceptance } from "@/components/sim/examSession";
import { getCase } from "@/data/cases";
import { caseTargets, districtTeaching } from "@/data/districtTeaching";
import { formatNum } from "@/lib/number";
import { gridCutoff, toRoomGeometry } from "@/lib/rxGeometry";
import type { ClinicalCase, Technique } from "@/types/rx";

export function Teach({ tone = "now", text }: { tone?: "now" | "watch" | "ready"; text: string }) {
  const mark = tone === "watch" ? "bg-[#e8a33d]" : "bg-[#1d5c4b]";
  const color = tone === "watch" ? "text-[#7a4a0c]" : "text-[#24312c]";
  return (
    <p className={`flex shrink-0 items-start gap-3 text-[14px] leading-snug ${color}`}>
      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${mark}`} />
      <span>{text}</span>
    </p>
  );
}

type Lesson = { tone: "now" | "watch" | "ready"; text: string };

const DISTRICT_NAME: Record<NonNullable<Acceptance["district"]>, string> = {
  TORACE: "torace",
  GINOCCHIO: "ginocchio",
  ADDOME: "addome",
  RACHIDE: "rachide",
  SPALLA: "spalla",
  POLSO: "polso",
  FEMORE: "femore",
  PIEDE: "piede",
  CAVIGLIA: "caviglia",
};

const range = ([low, high]: [number, number], digits = 0) => `${formatNum(low, digits)}–${formatNum(high, digits)}`;

const joinViews = (views: string[]) => views.map((view) => (view === "OBLIQUA" ? "obliqua" : view)).join(", ");

export function acceptanceLesson(acceptance: Acceptance, clinical: ClinicalCase): Lesson {
  const district = districtTeaching(clinical);
  const { side } = caseTargets(clinical);
  const expected = expectedDistrict(clinical);
  if (acceptance.modality && acceptance.modality !== "RX") {
    return {
      tone: "watch",
      text: `La richiesta riporta: «${clinical.indication}». L'indagine prescritta è la radiologia convenzionale; una metodica diversa non risponde al quesito nei termini richiesti e, se impiega radiazioni ionizzanti, comporta una dose non giustificata.`,
    };
  }
  if (acceptance.district && acceptance.district !== expected) {
    return {
      tone: "watch",
      text: `Il distretto selezionato (${DISTRICT_NAME[acceptance.district]}) non corrisponde al quesito: «${clinical.indication}». L'esposizione di un distretto estraneo alla richiesta produce dose senza beneficio diagnostico e obbliga a ripetere l'esame.`,
    };
  }
  if (!acceptance.modality || !acceptance.district) {
    return {
      tone: "now",
      text: `Metodica e distretto si desumono dalla richiesta: «${clinical.indication}». La coerenza tra quesito, metodica e distretto è il presupposto della giustificazione dell'esposizione.`,
    };
  }
  if (!acceptance.identity) {
    return {
      tone: "now",
      text: "Eseguire l'identificazione attiva: il paziente dichiara nome, cognome e data di nascita, da confrontare con richiesta e braccialetto. L'omissione espone al rischio di irradiare la persona errata e di archiviare l'esame in un altro fascicolo.",
    };
  }
  if (!acceptance.documents) {
    return {
      tone: "now",
      text: `Acquisire gli esami precedenti ${district.of}. Il confronto distingue i reperti già noti da quelli di nuova insorgenza e può evitare un'esposizione non necessaria.`,
    };
  }
  if (!acceptance.tolerance) {
    return {
      tone: "now",
      text: `Valutare dolore, mobilità e collaborazione. ${district.respiration}. Se il paziente non può garantire queste condizioni, la tecnica va adattata prima dell'ingresso in sala: un artefatto cinetico impone la ripetizione e raddoppia la dose.`,
    };
  }
  if (!acceptance.risMatch) {
    return {
      tone: "now",
      text: "Verificare la corrispondenza tra richiesta RIS, paziente ed esame. Una discordanza sospende la procedura: l'esposizione non è giustificata finché la richiesta non viene chiarita.",
    };
  }
  if (!acceptance.sideChecked) {
    return {
      tone: "now",
      text: side
        ? `La richiesta indica il lato ${side === "DX" ? "destro" : "sinistro"}. La verifica del lato prima dell'ingresso in sala determina la scelta del marker piombato e previene l'errore di lateralità.`
        : `La richiesta non specifica il lato. Accertarlo con il paziente e registrarlo prima dell'ingresso in sala: un'immagine ${district.of} priva di lateralità certa non è refertabile in sicurezza.`,
    };
  }
  if (!acceptance.consentObtained) {
    return {
      tone: "now",
      text: `Fornire l'informativa sulla radiografia ${district.of} e registrare il consenso. Un paziente informato collabora al posizionamento e riduce la probabilità di ripetizioni.`,
    };
  }
  if (!acceptance.pregnancyStatus) {
    return {
      tone: "now",
      text: pregnancyApplicable(clinical)
        ? "Registrare lo stato di gravidanza prima dell'esposizione. Una gravidanza possibile modifica la valutazione di giustificazione e ottimizzazione e va condivisa con il medico radiologo."
        : "Lo screening di gravidanza non è applicabile a questo profilo. La registrazione documenta comunque che la verifica è stata eseguita.",
    };
  }
  if (metalStillOn(acceptance, clinical)) {
    return {
      tone: "watch",
      text: `Individuare gli oggetti metallici compresi nel fascio. L'elevato numero atomico produce un artefatto radiopaco che può sovrapporsi a ${district.overlap}. Gli oggetti esterni al campo non modificano l'immagine e possono rimanere in sede.`,
    };
  }
  if (!acceptance.protection) {
    return {
      tone: "now",
      text: `Selezionare la misura di radioprotezione. ${sentence(district.on)} la dose si riduce con la collimazione del fascio, con parametri ottimizzati e con un'unica esposizione diagnostica, secondo il principio ALARA.`,
    };
  }
  if (acceptance.protection === "contact") {
    return {
      tone: "watch",
      text: `La schermatura a contatto nel campo può coprire ${district.overlap}, altera la lettura dell'AEC e può imporre la ripetizione. La riduzione della dose si ottiene con la collimazione del fascio.`,
    };
  }
  if (acceptance.protection === "apron") {
    return {
      tone: "watch",
      text: `Un camice esterno al campo non modifica l'immagine e incide in misura trascurabile sulla dose, dovuta quasi interamente al fascio primario e alla diffusione interna. La misura efficace ${district.on} è la collimazione, che riduce volume irradiato, DAP e radiazione diffusa.`,
    };
  }
  if (!acceptance.instruction) {
    return {
      tone: "now",
      text: `${district.instruction} prima dell'ingresso in sala. Senza istruzioni preventive aumenta il rischio di artefatto cinetico: ${district.motion}.`,
    };
  }
  if (acceptance.instruction === "none") {
    return {
      tone: "watch",
      text: `In assenza di istruzioni il paziente non può mantenere la posizione al momento dell'esposizione: ${district.motion}. La ripetizione comporta dose aggiuntiva senza beneficio.`,
    };
  }
  return {
    tone: "ready",
    text: `Accettazione coerente con la richiesta ${district.of}: identità, lateralità, consenso, metalli e istruzioni sono verificati. È possibile procedere al posizionamento in sala.`,
  };
}

export function roomLesson(technique: Technique, clinical?: ClinicalCase): string {
  const source = clinical ?? getCase("");
  const district = districtTeaching(source);
  const { guide, views, side } = caseTargets(source);
  const reference = views[0] ?? "PA";
  const rotation = Math.abs(technique.patientRotationDeg);

  if (guide.decubitus !== "ANY" && technique.decubitus !== guide.decubitus) {
    return `${district.decubitus}. Il decubito impostato non corrisponde a quello di riferimento per questo caso.`;
  }
  if (guide.chest && technique.projection === "AP") {
    return "In proiezione AP il cuore è più distante dal detettore e subisce un ingrandimento geometrico che può simulare una cardiomegalia. Nel paziente deambulante la proiezione di riferimento è la PA in ortostatismo, con la parete toracica anteriore a contatto del detettore.";
  }
  if (!views.includes(technique.projection)) {
    return `Per questo caso ${district.of} sono previste le incidenze ${joinViews(views)}. Una proiezione differente modifica i rapporti di sovrapposizione e non documenta le strutture richieste: ${district.include}.`;
  }
  if (guide.respiration !== "ANY" && technique.respiration !== guide.respiration) {
    return technique.respiration === "LIBERO"
      ? `In respiro libero ${district.motion}. ${district.respiration}.`
      : `${district.respiration}. La fase respiratoria impostata non corrisponde a quella di riferimento.`;
  }
  if (guide.chest && technique.projection === "PA" && !technique.shouldersRolledForward) {
    return "Senza antiversione delle spalle i margini mediali delle scapole si sovrappongono ai campi polmonari e possono simulare un'opacità. L'antiversione le proietta all'esterno del parenchima.";
  }
  if (rotation > guide.rotationDeg) {
    return rotation >= 10 && views.includes("OBLIQUA")
      ? `Con una rotazione di ${formatNum(rotation, 0)}° l'incidenza corrisponde all'obliqua, prevista dal caso come proiezione complementare. Per la proiezione ${reference} riportare la rotazione entro ±${guide.rotationDeg}°: oltre tale limite ${district.rotation}.`
      : `Rotazione di ${formatNum(rotation, 0)}°, oltre la tolleranza di ±${guide.rotationDeg}°: ${district.rotation}.`;
  }
  if (technique.dff < guide.sidCm[0]) {
    return `DFF di ${formatNum(technique.dff, 0)} cm, inferiore al riferimento di ${range(guide.sidCm)} cm. La riduzione della distanza aumenta ingrandimento geometrico, penombra e dose cutanea, che cresce con l'inverso del quadrato della distanza.`;
  }
  if (technique.dff > guide.sidCm[1]) {
    return `DFF di ${formatNum(technique.dff, 0)} cm, superiore al riferimento di ${range(guide.sidCm)} cm. La fluenza al detettore si riduce con il quadrato della distanza: a parità di mAs l'EI diminuisce e aumenta il rumore quantico.`;
  }
  if (Math.abs(technique.tubeAngulationCCDeg) > 3 || Math.abs(technique.tubeAngulationMLDeg) > 3) {
    return `Il raggio centrale non è perpendicolare al detettore. L'angolazione produce distorsione geometrica di ${district.include} e, con griglia inserita, può determinare grid cutoff.`;
  }
  if (Math.abs(technique.centeringOffsetXCm) > guide.centerCm || Math.abs(technique.centeringOffsetYCm) > guide.centerCm) {
    return `Il raggio centrale va posizionato ${district.centring}. Il decentramento rischia di escludere ${district.include} e di irradiare ${district.excess} senza beneficio diagnostico.`;
  }
  if (technique.collW < guide.collWCm[0] || technique.collH < guide.collHCm[0]) {
    return `Campo di ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm, insufficiente a includere ${district.include}. Il riferimento è ${range(guide.collWCm)}×${range(guide.collHCm)} cm: un taglio anatomico impone la ripetizione dell'esposizione.`;
  }
  if (technique.collW > guide.collWCm[1] || technique.collH > guide.collHCm[1]) {
    return `Campo di ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm, eccedente il distretto (riferimento ${range(guide.collWCm)}×${range(guide.collHCm)} cm). L'ampliamento irradia ${district.excess}, incrementa il DAP e aumenta la radiazione diffusa, con riduzione del contrasto.`;
  }
  if (technique.markerSide === "none") {
    return "Il marker piombato è assente. Senza indicazione di lateralità nel campo esposto il lato anatomico non è documentato e l'immagine espone a un errore di lato in fase di refertazione.";
  }
  if (side && technique.markerSide !== side) {
    return `Il marker impostato è ${technique.markerSide}, mentre la richiesta riguarda il lato ${side === "DX" ? "destro" : "sinistro"}. Un marker discordante genera un errore di lateralità: verificare il lato con il paziente e correggere.`;
  }
  return `Posizionamento coerente con la radiografia ${district.of}: proiezione ${technique.projection}, DFF ${formatNum(technique.dff, 0)} cm, campo ${formatNum(technique.collW, 0)}×${formatNum(technique.collH, 0)} cm, marker ${technique.markerSide}. Uscire dalla sala e chiudere la porta: l'esposizione si comanda dalla consolle schermata.`;
}

export function consoleLesson(
  technique: Technique,
  clinical: ClinicalCase,
  doorClosed: boolean,
  breathHeld: boolean,
  shots: number,
): Lesson {
  const district = districtTeaching(clinical);
  const { guide, kvp, mas, grid, aec, fineFocus } = caseTargets(clinical);
  if (!doorClosed) {
    return {
      tone: "watch",
      text: "Porta aperta: l'interlock inibisce il generatore. La chiusura della porta schermata protegge operatore e accompagnatori dalla radiazione diffusa; solo in seguito si impartisce il comando al paziente tramite interfono.",
    };
  }
  if (technique.kvp < kvp[0]) {
    return {
      tone: "watch",
      text: `Tensione di ${formatNum(technique.kvp, 0)} kVp, inferiore al riferimento di ${range(kvp)} kVp ${district.on}: ${district.lowKvp}.`,
    };
  }
  if (technique.kvp > kvp[1]) {
    return {
      tone: "watch",
      text: `Tensione di ${formatNum(technique.kvp, 0)} kVp, superiore al riferimento di ${range(kvp)} kVp ${district.on}: ${district.highKvp}.`,
    };
  }
  if (technique.exposureMode === "aec") {
    const { left, center, right } = technique.aecChambers;
    if (!aec) {
      return {
        tone: "watch",
        text: `L'esposimetro automatico non è indicato ${district.on}: il distretto non copre in modo uniforme le camere di ionizzazione, che ricevono fascio diretto e interrompono l'esposizione in anticipo. L'immagine risulta sottoesposta; impostare i mAs in modalità manuale.`,
      };
    }
    if (!left && !center && !right) {
      return {
        tone: "watch",
        text: "AEC attiva senza camere selezionate: il generatore non dispone di un segnale di terminazione e l'esposizione è inibita. Selezionare le camere corrispondenti al distretto in esame.",
      };
    }
    if (guide.chest && (center || left !== right)) {
      return {
        tone: "watch",
        text: center
          ? "La camera centrale misura la regione mediastinica, più attenuante del parenchima: l'esposizione termina in ritardo, i campi polmonari risultano sovraesposti e il DAP aumenta. Nel torace PA si selezionano le due camere laterali."
          : "Una sola camera laterale regola l'esposizione su un unico emitorace: il controlaterale può risultare sotto o sovraesposto. Nel torace PA si selezionano entrambe le camere laterali.",
      };
    }
    if (!guide.chest && !center) {
      return {
        tone: "watch",
        text: `Le camere laterali non sono coperte in modo uniforme dal distretto e possono ricevere fascio diretto, con terminazione anticipata e sottoesposizione. ${sentence(district.on)} la camera centrale misura la regione di interesse.`,
      };
    }
  }
  if (grid && !technique.grid) {
    return {
      tone: "watch",
      text: `Griglia non inserita: ${district.grid}. ${sentence(district.on)} la griglia antidiffusione è indicata; l'incremento di mAs è giustificato dal recupero di contrasto.`,
    };
  }
  if (!grid && technique.grid) {
    return {
      tone: "watch",
      text: `Griglia inserita: ${district.grid}. ${sentence(district.on)} l'esposizione si esegue fuori griglia.`,
    };
  }
  const cutoff = gridCutoff(toRoomGeometry(technique));
  if (grid && cutoff.factor > 0.2) {
    const focal = technique.gridMode === "focused_180" ? 180 : 100;
    return {
      tone: "watch",
      text: cutoff.defocus
        ? `Griglia focalizzata a ${focal} cm impiegata a DFF ${formatNum(technique.dff, 0)} cm: la divergenza del fascio non corrisponde all'inclinazione delle lamelle, che assorbono radiazione primaria ai bordi del campo (grid cutoff). La focale della griglia deve corrispondere alla DFF.`
        : "L'inclinazione medio-laterale del tubo rispetto alle lamelle determina un grid cutoff asimmetrico: un lato dell'immagine risulta sottoesposto. Riallineare il raggio centrale alla griglia.",
    };
  }
  if (fineFocus && technique.focal === "GROSSA") {
    return {
      tone: "watch",
      text: `Macchia focale grossa: ${district.focus}. ${sentence(district.on)} è indicata la macchia focale fine, che riduce la penombra Ug a parità di geometria.`,
    };
  }
  if (technique.exposureMode === "manual" && technique.mas > mas[1]) {
    return {
      tone: "watch",
      text: `Carico di ${formatNum(technique.mas, 1)} mAs, superiore al riferimento di ${range(mas, 1)} mAs. EI, ESD e DAP crescono in proporzione ai mAs: oltre il valore necessario il rumore non si riduce in modo diagnosticamente utile e si configura dose creep.`,
    };
  }
  if (technique.exposureMode === "manual" && technique.mas < mas[0]) {
    return {
      tone: "watch",
      text: `Carico di ${formatNum(technique.mas, 1)} mAs, inferiore al riferimento di ${range(mas, 1)} mAs. La fluenza al detettore è insufficiente: EI e DI diminuiscono e il rumore quantico maschera il dettaglio ${district.of}.`,
    };
  }
  if (!breathHeld) {
    const command =
      guide.respiration === "INSP"
        ? "il comando «Inspirare e trattenere il respiro»"
        : guide.respiration === "ESP"
          ? "il comando «Mantenere l'immobilità», con la fase espiratoria già impostata in sala"
          : "il comando «Mantenere l'immobilità»";
    return {
      tone: "now",
      text:
        shots > 0
          ? `Un'acquisizione è già disponibile. Una nuova esposizione è giustificata soltanto da un difetto documentato (movimento, taglio anatomico, esposizione inadeguata), poiché il DAP si somma. In caso di ripetizione impartire ${command} ed esporre entro la finestra utile.`
          : `Impartire tramite interfono ${command}, quindi esporre entro la finestra utile di pochi secondi. In assenza del comando ${district.motion}.`,
    };
  }
  return {
    tone: "ready",
    text: `Paziente immobile e parametri coerenti con il riferimento ${district.of} (${range(kvp)} kVp). Eseguire una singola esposizione entro la finestra utile, quindi autorizzare la ripresa del respiro.`,
  };
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
