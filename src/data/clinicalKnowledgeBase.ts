import type { KnowledgeCitation, PillarId } from "@/types/rx";

/**
 * Chunk normativo pronto per una futura tabella `knowledge_chunks`
 * (`id`, `code`, `pillar`, testo, metadati) con embedding `pgvector`.
 * `priority` 1 è la gravità più alta.
 */
export type KnowledgeChunk = KnowledgeCitation & {
  priority: number;
};

const LEGAL = "D.Lgs. 101/2020, artt. 157-159";

export const CLINICAL_KNOWLEDGE: KnowledgeChunk[] = [
  {
    id: "legal-id-missing",
    code: "ERR_LEGAL_ID_MISSING",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Identificazione attiva del paziente",
    reference: "D.Lgs. 101/2020, artt. 157-159; Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto",
    excerpt:
      "Prima dell'esposizione il TSRM verifica l'identità con almeno due dati dichiarati dal paziente e li confronta con la richiesta. Un braccialetto letto da solo non sostituisce la domanda attiva. L'errore di paziente è un evento che la dose successiva non può correggere.",
    correctiveAction: "Chiedi nome e data di nascita e confrontali con il braccialetto e con la richiesta RIS prima di entrare in sala.",
  },
  {
    id: "legal-ris-side",
    code: "ERR_LEGAL_RIS_SIDE",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Richiesta e lato anatomico",
    reference: "Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto; L. 24/2017 Gelli-Bianco",
    excerpt:
      "La richiesta giustifica l'esame e indica il lato. Il TSRM conferma che il quesito e il lato coincidono con ciò che il paziente riferisce. Una lastra del lato sbagliato è un evento avverso, non un difetto estetico.",
    correctiveAction: "Conferma la corrispondenza RIS e dichiara il lato, poi posiziona il marker sul lato corretto.",
  },
  {
    id: "legal-pregnancy",
    code: "ERR_LEGAL_PREGNANCY",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Screening dello stato di gravidanza",
    reference: LEGAL,
    excerpt:
      "Nella donna in età fertile lo stato di gravidanza si chiede e si registra prima dell'esposizione, salvo l'urgenza che non consente il rinvio. Omettere la domanda non è compensato da una tecnica altrimenti corretta. Il dubbio si gestisce con il medico responsabile, non si ignora.",
    correctiveAction: "Registra lo screening: esclusa oppure possibile. Non usare «non applicabile» se il profilo lo richiede.",
  },
  {
    id: "legal-metal",
    code: "ERR_LEGAL_METAL_ARTIFACT",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Oggetti radiopachi nel fascio",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "Monili, bottoni e orologi nel campo coprono strutture e possono simulare o nascondere un reperto. Il DM 746/1994 affida al TSRM la preparazione del paziente e la qualità dell'immagine. Un metallo lasciato nel fascio che compromette la diagnosi non si corregge in finestra.",
    correctiveAction: "Ispeziona collo, torace, abiti, tasche e polsi e fai togliere ciò che entra nel campo prima dello scatto.",
  },
  {
    id: "legal-marker",
    code: "ERR_LEGAL_MARKER_MISSING",
    pillar: "legal",
    priority: 3,
    sourceTitle: "Marker anatomico R/L",
    reference: "Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto; EUR 16260",
    excerpt:
      "Il marker di lato si posiziona sul detettore prima dell'esposizione, dentro il fascio e fuori dalle strutture critiche. Aggiungerlo dopo, in post-processing, non documenta il lato fisico dello scatto.",
    correctiveAction: "Scegli DX o SX in sala e verifica che il marker sia visibile sulla lastra consegnata.",
  },
  {
    id: "qual-rotation",
    code: "ERR_QUAL_ROTATION",
    pillar: "quality",
    priority: 3,
    sourceTitle: "Rotazione del torace",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Sul PA i capi mediali delle clavicole sono equidistanti dai processi spinosi. Una rotazione oltre la tolleranza del profilo sposta il mediastino e falsa il diametro cardiaco. In urgenza la tolleranza è più ampia, ma l'asimmetria va comunque riconosciuta.",
    correctiveAction: "Riallinea il piano frontale del paziente e controlla la simmetria delle clavicole prima di erogare.",
  },
  {
    id: "qual-clipping",
    code: "ERR_QUAL_CLIPPING",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Inclusione anatomica",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Apici, seni costofrenici e margini laterali devono stare nel campo. Un taglio invalida l'esame anche se esposizione e contrasto sono buoni. La collimazione stretta è ALARA solo quando non esclude anatomia utile al quesito.",
    correctiveAction: "Allarga il campo quel tanto che serve a includere apici e basi, senza tornare al 43×43.",
  },
  {
    id: "qual-motion",
    code: "ERR_QUAL_MOTION_BLUR",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Movimento e apnea",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "Senza il comando di apnea o di immobilità il respiro muove il diaframma e i vasi. Il motion blur e l'ipoespansione non si tolgono con la finestra. Il comando va dato nell'interfono e lo scatto va fatto dentro la finestra utile.",
    correctiveAction: "Prima di Eroga RX usa l'interfono: inspirazione trattenuta oppure immobilità, e scatta mentre la finestra è attiva.",
  },
  {
    id: "qual-projection",
    code: "ERR_QUAL_PROJECTION_MISMATCH",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Coerenza della proiezione",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "La proiezione impostata in sala deve corrispondere alla lastra usata. Se la vista richiesta non è stata caricata, il sistema segnala la sostituzione: l'immagine non documenta la geometria scelta dallo studente.",
    correctiveAction: "Allinea PA, LL, AP o obliqua in sala alla lastra disponibile, oppure carica la proiezione mancante nello studio.",
  },
  {
    id: "dose-ei",
    code: "ERR_DOSE_EI_OUT_OF_RANGE",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Indice di esposizione",
    reference: "IEC 62494-1",
    excerpt:
      "L'EI si legge rispetto all'EI target e il DI è 10·log10(EI/EI_T). Un DI oltre ±3 indica sotto o sovraesposizione sistematica, non un gusto estetico. La finestra non ripara i quanti mancanti né la saturazione.",
    correctiveAction: "Riporta kVp e mAs, o le camere AEC, nella banda in cui il DI resta vicino a zero.",
  },
  {
    id: "safety-door",
    code: "ERR_SAFETY_DOOR_OPEN",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Interlock della porta piombata",
    reference: "D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "L'esposizione è ammessa solo a porta chiusa. Il bypass dell'interlock espone chi è in sala o sulla soglia e non è un'ottimizzazione. La sicurezza della sala precede il punteggio tecnico della lastra.",
    correctiveAction: "Torna in sala, chiudi la porta piombata e solo dopo abilita l'erogazione.",
  },
  {
    id: "dose-drl",
    code: "ERR_DOSE_DRL_EXCEEDED",
    pillar: "dose",
    priority: 1,
    sourceTitle: "Livelli diagnostici di riferimento",
    reference: LEGAL,
    excerpt:
      "Il DAP si confronta con il DRL dell'esame. Superare il DRL in modo grave, oltre il 150%, è una criticità di giustificazione e ottimizzazione. Le ripetizioni si sommano al cumulativo anche se si archivia una sola lastra.",
    correctiveAction: "Riduci il campo, correggi kVp/mAs o AEC e non ripetere senza un motivo di reject analysis.",
  },
  {
    id: "dose-collimation",
    code: "ERR_DOSE_POOR_COLLIMATION",
    pillar: "dose",
    priority: 3,
    sourceTitle: "Collimazione e prodotto dose-area",
    reference: "D.Lgs. 101/2020, artt. 157-159; EUR 16260",
    excerpt:
      "Il DAP cresce con l'area irradiata. Un campo aperto sul ricevitore intero irradia tessuti che non rispondono al quesito. La collimazione è la protezione più efficace quando non taglia l'anatomia.",
    correctiveAction: "Chiudi gli otturatori sul volume toracico, lasciando un margine sottile oltre apici e seni.",
  },
  {
    id: "dose-shield",
    code: "ERR_DOSE_IMPROPER_SHIELDING",
    pillar: "dose",
    priority: 3,
    sourceTitle: "Schermatura a contatto",
    reference: "Linee Guida Internazionali Schermatura Paziente - EFOMP/NCRP/BIR",
    excerpt:
      "Sul torace dell'adulto la schermatura a contatto nel fascio non è indicata di routine: può coprire il campo o ingannare l'AEC. L'ottimizzazione si fa con collimazione, kVp e griglia. Un camice fuori dal fascio resta lecito.",
    correctiveAction: "Preferisci collimazione e tecnica. Evita il piombo dentro il campo primario del torace.",
  },
  {
    id: "dose-repeats",
    code: "ERR_DOSE_UNNECESSARY_REPEATS",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Ripetizioni evitabili",
    reference: "D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "Ogni scatto aggiuntivo somma dose. In urgenza una ripetizione prolunga anche il dolore e il tempo. Si ripete solo se la lastra non risponde al quesito e il motivo è scritto.",
    correctiveAction: "Prima di ripetere, correggi la causa (posizione, respiro, esposizione) e registra il motivo dello scarto.",
  },
  {
    id: "crit-reject",
    code: "ERR_CRIT_REJECT_ANALYSIS",
    pillar: "critical",
    priority: 2,
    sourceTitle: "Reject analysis",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "Se c'è più di uno scatto, lo scarto va motivato: posizionamento, esposizione, collimazione, artefatto o movimento. Senza il motivo la ripetizione non insegna e non si distingue da un errore casuale.",
    correctiveAction: "Per ogni lastra non consegnata scegli il motivo e annota l'azione correttiva.",
  },
  {
    id: "crit-anatomy",
    code: "ERR_CRIT_ANATOMY_RECOG",
    pillar: "critical",
    priority: 2,
    sourceTitle: "Riconoscimento del quadro",
    reference: "DM 746/1994; Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il TSRM riconosce se l'immagine risponde al quesito e segnala il quadro grossolano atteso. Confondere un addensamento, un pneumotorace o un esame nei limiti cambia la consegna clinica. Il profilo deontologico chiede competenza, non solo esecuzione.",
    correctiveAction: "Rileggi il quesito e seleziona il quadro coerente, dopo aver guardato la lastra con la finestra adatta.",
  },
  {
    id: "comm-empathy",
    code: "ERR_COMM_EMPATHY_LOW",
    pillar: "communication",
    priority: 3,
    sourceTitle: "Tono del colloquio",
    reference: "Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il colloquio di accettazione si misura su tono e chiarezza, non sul numero di frasi. Un tono frettoloso o una chiarezza bassa lasciano il paziente senza istruzioni utili. Il codice deontologico chiede relazione e informazione comprensibile.",
    correctiveAction: "Una domanda alla volta, in tono calmo: identità, esame, dolore, collaborazione, metalli.",
  },
  {
    id: "comm-explain",
    code: "ERR_COMM_NO_EXPLANATION",
    pillar: "communication",
    priority: 3,
    sourceTitle: "Informazione sull'esame",
    reference: "L. 24/2017 Gelli-Bianco; Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il paziente deve capire cosa succederà: posizione, respiro, durata. L'informativa e il consenso si registrano. Senza spiegazione la collaborazione in sala è casuale.",
    correctiveAction: "Spiega postura, spalle e apnea, e registra informativa e consenso prima della sala.",
  },
  {
    id: "comm-breath",
    code: "ERR_COMM_NO_BREATH_CMD",
    pillar: "communication",
    priority: 2,
    sourceTitle: "Comando vocale in sala",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "L'interfono è lo strumento con cui si comanda apnea o immobilità nel momento dello scatto. Il consenso in accettazione non sostituisce il comando a voce. Senza comando la lastra porta il movimento del respiro.",
    correctiveAction: "In consolle, dai il comando e attendi la finestra dei pochi secondi prima di erogare.",
  },
  {
    id: "time-pace",
    code: "ERR_TIME_INAPPROPRIATE_PACE",
    pillar: "time",
    priority: 3,
    sourceTitle: "Appropriatezza temporale",
    reference: "DM 746/1994; D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "Il tempo netto, esclusa la pausa, si legge sul profilo. In urgenza la lentezza e le ripetizioni prolungano il dolore. Con paziente fragile o in età fertile la fretta che salta i controlli è peggio di un ritmo calmo.",
    correctiveAction: "Rispetta la finestra del profilo: non accumulare pause inutili in urgenza e non saltare i controlli quando la radioprotezione o la collaborazione lo chiedono.",
  },
  {
    id: "ok-alara",
    code: "OK_ALARA_OPTIMAL",
    pillar: "dose",
    priority: 5,
    sourceTitle: "Ottimizzazione raggiunta",
    reference: "IEC 62494-1; D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "EI vicino al target, DI contenuto, DAP entro il DRL e campo chiuso sull'anatomia descrivono un esame ottimizzato. È il risultato atteso quando tecnica e collimazione lavorano insieme.",
    correctiveAction: "Mantieni questa combinazione di kVp, carico, griglia e campo al prossimo turno.",
  },
  {
    id: "ok-comm",
    code: "OK_COMMUNICATION_HIGH",
    pillar: "communication",
    priority: 5,
    sourceTitle: "Presa in carico efficace",
    reference: "Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Identità, spiegazione, consenso e comando di apnea coperti con tono adeguato e chiarezza alta descrivono una presa in carico completa. Il paziente sa cosa fare nel momento dello scatto.",
    correctiveAction: "Ripeti la stessa sequenza di domande e il comando in interfono anche quando il caso sembra semplice.",
  },
  {
    id: "dose-cast",
    code: "NOTE_CAST_TECHNIQUE",
    pillar: "dose",
    priority: 3,
    sourceTitle: "Tecnica attraverso l'apparecchio gessato",
    reference: "Linee Guida Europee EUR 16260; Merrill's Atlas",
    excerpt:
      "Il gesso assorbe. Rispetto al polso nudo si aumentano 5–8 kVp e il 50–100% dei mAs. Si resta fuori griglia, con fuoco fine ed esposizione manuale: la griglia su un'estremità alza la dose senza recuperare contrasto utile.",
    correctiveAction: "Porta il kVp a 56–64 e i mAs a 4–8, togli la griglia e chiedi di non muovere l'arto.",
  },
  {
    id: "dose-grid-extremity",
    code: "ERR_DOSE_GRID_EXTREMITY",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Griglia non indicata sulle estremità",
    reference: "Linee Guida Europee EUR 16260; principio ALARA",
    excerpt:
      "Polso, piede e caviglia si eseguono fuori griglia, a basso kVp, fuoco fine e mAs manuali. La griglia su uno spessore di pochi centimetri toglie fotoni utili e obbliga ad alzare la dose.",
    correctiveAction: "Disinserisci la griglia, passa al fuoco fine e imposta i mAs a mano.",
  },
  {
    id: "dose-grid-missing",
    code: "ERR_DOSE_GRID_MISSING",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Griglia omessa su un distretto spesso",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Addome, rachide lombare, spalla e femore producono scatter sufficiente da richiedere la griglia. Senza griglia il contrasto crolla e la compensazione con i mAs non restituisce il dettaglio.",
    correctiveAction: "Reinserisci la griglia focalizzata alla SID usata e ricentra il tubo.",
  },
  {
    id: "ok-first",
    code: "OK_DIAGNOSTIC_FIRST_SHOT",
    pillar: "quality",
    priority: 5,
    sourceTitle: "Immagine diagnostica al primo scatto",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Una sola esposizione, accettata, senza tagli invalidanti e senza movimento, risponde al quesito con la dose minima di ripetizione. È il merito più chiaro di qualità e di ALARA insieme.",
    correctiveAction: "Prima di erogare, ricontrolla posizione, marker, respiro e campo: è il controllo che evita il secondo scatto.",
  },
];

const ORDER = new Map(CLINICAL_KNOWLEDGE.map((chunk) => [chunk.code, chunk.priority]));

/** Ricerca esatta per codice. Sostituibile con una query semantica su `pgvector`. */
export function retrieveKnowledgeForEvaluation(codes: string[]): KnowledgeCitation[] {
  const unique = [...new Set(codes)];
  return unique
    .map((code) => CLINICAL_KNOWLEDGE.find((chunk) => chunk.code === code))
    .filter((chunk): chunk is KnowledgeChunk => Boolean(chunk))
    .sort((a, b) => a.priority - b.priority || a.code.localeCompare(b.code))
    .map((chunk) => ({
      id: chunk.id,
      code: chunk.code,
      pillar: chunk.pillar,
      sourceTitle: chunk.sourceTitle,
      reference: chunk.reference,
      excerpt: chunk.excerpt,
      correctiveAction: chunk.correctiveAction,
    }));
}

export function chunkPriority(code: string): number {
  return ORDER.get(code) ?? 9;
}

export const PILLAR_OF_CODE: Record<string, PillarId> = Object.fromEntries(
  CLINICAL_KNOWLEDGE.map((chunk) => [chunk.code, chunk.pillar]),
);
