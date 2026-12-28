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
      "Prima dell'esposizione il TSRM verifica l'identità con almeno due dati dichiarati dal paziente e li confronta con la richiesta. La sola lettura del braccialetto non sostituisce la domanda attiva. Un errore di identificazione determina un'esposizione priva di giustificazione.",
    correctiveAction: "Richiedere nome e data di nascita e confrontarli con braccialetto e richiesta RIS prima dell'ingresso in sala: la verifica previene un'esposizione priva di giustificazione.",
  },
  {
    id: "legal-ris-side",
    code: "ERR_LEGAL_RIS_SIDE",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Richiesta e lato anatomico",
    reference: "Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto; L. 24/2017 Gelli-Bianco",
    excerpt:
      "La richiesta giustifica l'esame e indica il lato. Il TSRM conferma che il quesito e il lato coincidono con ciò che il paziente riferisce. L'acquisizione del lato errato costituisce un evento avverso.",
    correctiveAction: "Verificare la corrispondenza della richiesta RIS, registrare il lato e posizionare il marker piombato sul lato corretto.",
  },
  {
    id: "legal-pregnancy",
    code: "ERR_LEGAL_PREGNANCY",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Screening dello stato di gravidanza",
    reference: LEGAL,
    excerpt:
      "Nella donna in età fertile lo stato di gravidanza si chiede e si registra prima dell'esposizione, salvo l'urgenza che non consente il rinvio. Omettere la domanda non è compensato da una tecnica altrimenti corretta. In caso di dubbio la decisione è condivisa con il medico responsabile.",
    correctiveAction: "Registrare l'esito dello screening (gravidanza esclusa o possibile). La voce «non applicabile» non è ammessa quando il profilo richiede la verifica.",
  },
  {
    id: "legal-metal",
    code: "ERR_LEGAL_METAL_ARTIFACT",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Oggetti radiopachi nel fascio",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "Monili, bottoni e orologi nel campo coprono strutture e possono simulare o nascondere un reperto. Il DM 746/1994 affida al TSRM la preparazione del paziente e la qualità dell'immagine. L'artefatto prodotto da un metallo nel fascio non è correggibile con la finestratura.",
    correctiveAction: "Ispezionare le regioni comprese nel campo di esposizione e far rimuovere gli oggetti metallici prima dell'esposizione: l'artefatto radiopaco non è correggibile in post-elaborazione.",
  },
  {
    id: "legal-marker",
    code: "ERR_LEGAL_MARKER_MISSING",
    pillar: "legal",
    priority: 3,
    sourceTitle: "Marker anatomico R/L",
    reference: "Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto; EUR 16260",
    excerpt:
      "Il marker di lato si posiziona sul detettore prima dell'esposizione, dentro il fascio e fuori dalle strutture critiche. Aggiungerlo dopo, in post-processing, non documenta la lateralità effettiva dell'esposizione.",
    correctiveAction: "Impostare il marker DX o SX in sala e verificarne la proiezione nel campo dell'immagine consegnata.",
  },
  {
    id: "qual-rotation",
    code: "ERR_QUAL_ROTATION",
    pillar: "quality",
    priority: 3,
    sourceTitle: "Rotazione e simmetria anatomica",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "La simmetria dei reperi documenta l'assenza di rotazione; nel torace PA i capi mediali delle clavicole risultano equidistanti dai processi spinosi. Una rotazione oltre la tolleranza del profilo altera i rapporti di sovrapposizione e può simulare o mascherare un reperto. In urgenza la tolleranza è più ampia, ma l'asimmetria va riconosciuta.",
    correctiveAction: "Riallineare il paziente al detettore e verificare la simmetria dei reperi del distretto prima dell'esposizione: la rotazione altera i rapporti di sovrapposizione.",
  },
  {
    id: "qual-clipping",
    code: "ERR_QUAL_CLIPPING",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Inclusione anatomica",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "I reperi del distretto devono essere compresi nel campo; nel torace, apici, seni costofrenici e margini laterali. Un taglio anatomico invalida l'esame anche con esposizione e contrasto adeguati. La collimazione stretta risponde al principio ALARA soltanto se non esclude anatomia utile al quesito.",
    correctiveAction: "Ampliare il campo quanto necessario a includere i reperi del distretto, senza aprirlo alla massima ampiezza: il DAP cresce con l'area irradiata.",
  },
  {
    id: "qual-motion",
    code: "ERR_QUAL_MOTION_BLUR",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Movimento e apnea",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "In assenza del comando di apnea o di immobilità, il movimento respiratorio o dell'arto riduce la nitidezza dei margini. L'artefatto cinetico non è correggibile con la finestratura. Il comando si impartisce tramite interfono e l'esposizione avviene entro la finestra utile.",
    correctiveAction: "Impartire il comando di apnea o di immobilità tramite interfono ed esporre entro la finestra utile: si evita la perdita di nitidezza da artefatto cinetico.",
  },
  {
    id: "qual-projection",
    code: "ERR_QUAL_PROJECTION_MISMATCH",
    pillar: "quality",
    priority: 2,
    sourceTitle: "Coerenza della proiezione",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "La proiezione impostata in sala deve corrispondere all'immagine acquisita. Se l'incidenza selezionata non è prevista dal caso, l'immagine disponibile non documenta la geometria impostata.",
    correctiveAction: "Selezionare in sala una delle incidenze previste dal caso; se la proiezione necessaria non è disponibile, il docente può caricarla nello Studio Casi.",
  },
  {
    id: "dose-ei",
    code: "ERR_DOSE_EI_OUT_OF_RANGE",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Indice di esposizione",
    reference: "IEC 62494-1",
    excerpt:
      "L'EI si legge rispetto all'EI target e il DI è 10·log10(EI/EI_T). Un DI oltre ±3 indica sotto o sovraesposizione significativa. La finestratura non compensa la carenza di fotoni né la saturazione del detettore.",
    correctiveAction: "Correggere kVp, mAs o camere AEC fino a riportare il DI in prossimità di zero: un DI positivo indica fluenza e dose eccedenti, un DI negativo un incremento del rumore quantico.",
  },
  {
    id: "safety-door",
    code: "ERR_SAFETY_DOOR_OPEN",
    pillar: "legal",
    priority: 1,
    sourceTitle: "Interlock della porta piombata",
    reference: "D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "L'esposizione è ammessa solo a porta chiusa. L'esclusione dell'interlock espone le persone presenti in sala o sulla soglia alla radiazione diffusa. La sicurezza della sala è prioritaria rispetto alla qualità tecnica dell'immagine.",
    correctiveAction: "Chiudere la porta schermata prima di abilitare l'esposizione: si evita l'irradiazione di operatore e accompagnatori da parte della radiazione diffusa.",
  },
  {
    id: "dose-drl",
    code: "ERR_DOSE_DRL_EXCEEDED",
    pillar: "dose",
    priority: 1,
    sourceTitle: "Livelli diagnostici di riferimento",
    reference: LEGAL,
    excerpt:
      "Il DAP si confronta con il DRL dell'esame. Superare il DRL in modo grave, oltre il 150%, è una criticità di giustificazione e ottimizzazione. Le ripetizioni si sommano al DAP cumulativo anche se si archivia una sola immagine.",
    correctiveAction: "Ridurre il campo, ottimizzare kVp, mAs o AEC e limitare le ripetizioni ai casi motivati: il DAP dipende da area irradiata, fluenza e numero di esposizioni.",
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
    correctiveAction: "Limitare la collimazione al distretto in esame, con un margine minimo oltre i reperi da includere: si riducono DAP e radiazione diffusa e migliora il contrasto.",
  },
  {
    id: "dose-shield",
    code: "ERR_DOSE_IMPROPER_SHIELDING",
    pillar: "dose",
    priority: 3,
    sourceTitle: "Schermatura a contatto",
    reference: "Linee Guida Internazionali Schermatura Paziente - EFOMP/NCRP/BIR",
    excerpt:
      "La schermatura a contatto nel fascio non è indicata di routine: può coprire l'anatomia in esame o alterare la terminazione dell'AEC. L'ottimizzazione si ottiene con collimazione, parametri di esposizione e uso appropriato della griglia. Una protezione esterna al fascio è ammessa.",
    correctiveAction: "Privilegiare collimazione e ottimizzazione dei parametri; evitare materiale piombato nel fascio primario, che può coprire l'anatomia e alterare la risposta dell'AEC.",
  },
  {
    id: "dose-repeats",
    code: "ERR_DOSE_UNNECESSARY_REPEATS",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Ripetizioni evitabili",
    reference: "D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "Ogni esposizione aggiuntiva incrementa la dose. In urgenza la ripetizione prolunga anche tempi e dolore. È giustificata soltanto se l'immagine non risponde al quesito e il motivo è registrato.",
    correctiveAction: "Identificare e correggere la causa del difetto (posizione, respiro, esposizione) prima della ripetizione e registrare il motivo dello scarto.",
  },
  {
    id: "crit-reject",
    code: "ERR_CRIT_REJECT_ANALYSIS",
    pillar: "critical",
    priority: 2,
    sourceTitle: "Reject analysis",
    reference: "Linee Guida Europee EUR 16260; DM 746/1994",
    excerpt:
      "In presenza di più esposizioni lo scarto va motivato: posizionamento, esposizione, collimazione, artefatto o movimento. In assenza di motivazione non è possibile distinguere un errore sistematico da uno occasionale né impostare una correzione.",
    correctiveAction: "Registrare per ogni immagine non consegnata il motivo dello scarto e l'azione correttiva.",
  },
  {
    id: "crit-anatomy",
    code: "ERR_CRIT_ANATOMY_RECOG",
    pillar: "critical",
    priority: 2,
    sourceTitle: "Riconoscimento del quadro",
    reference: "DM 746/1994; Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il TSRM riconosce se l'immagine risponde al quesito e segnala il quadro grossolano atteso. Un riconoscimento errato modifica le informazioni trasmesse al medico radiologo. Il profilo deontologico richiede competenza valutativa, oltre che esecutiva.",
    correctiveAction: "Riesaminare il quesito e valutare l'immagine con finestratura adeguata prima di selezionare il quadro radiologico.",
  },
  {
    id: "comm-empathy",
    code: "ERR_COMM_EMPATHY_LOW",
    pillar: "communication",
    priority: 3,
    sourceTitle: "Tono del colloquio",
    reference: "Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il colloquio di accettazione si valuta per tono e chiarezza. Una comunicazione frettolosa o poco chiara priva il paziente di istruzioni utili e aumenta il rischio di artefatto cinetico. Il codice deontologico richiede un'informazione comprensibile.",
    correctiveAction: "Formulare una domanda alla volta, con tono calmo e lessico comprensibile: identità, esame, dolore, collaborazione, oggetti metallici.",
  },
  {
    id: "comm-explain",
    code: "ERR_COMM_NO_EXPLANATION",
    pillar: "communication",
    priority: 3,
    sourceTitle: "Informazione sull'esame",
    reference: "L. 24/2017 Gelli-Bianco; Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Il paziente deve conoscere posizione, comando respiratorio e durata dell'esame. Informativa e consenso si registrano. In assenza di spiegazioni la collaborazione in sala non è prevedibile.",
    correctiveAction: "Illustrare postura, immobilità e comando respiratorio previsti, quindi registrare informativa e consenso prima dell'ingresso in sala.",
  },
  {
    id: "comm-breath",
    code: "ERR_COMM_NO_BREATH_CMD",
    pillar: "communication",
    priority: 2,
    sourceTitle: "Comando vocale in sala",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "L'interfono è lo strumento con cui si comanda apnea o immobilità al momento dell'esposizione. Il consenso acquisito in accettazione non sostituisce il comando vocale. In sua assenza l'immagine può presentare un artefatto cinetico.",
    correctiveAction: "Impartire il comando dalla consolle ed esporre entro la finestra utile di pochi secondi, mentre il paziente mantiene l'immobilità.",
  },
  {
    id: "time-pace",
    code: "ERR_TIME_INAPPROPRIATE_PACE",
    pillar: "time",
    priority: 3,
    sourceTitle: "Appropriatezza temporale",
    reference: "DM 746/1994; D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "Il tempo netto, escluse le pause, si interpreta in base al profilo. In urgenza ritardi e ripetizioni prolungano il dolore. Nel paziente fragile o in età fertile l'omissione dei controlli per rapidità è più critica di un'esecuzione lenta.",
    correctiveAction: "Adeguare i tempi al profilo: in urgenza limitare le attese, nel paziente fragile o in età fertile completare tutte le verifiche.",
  },
  {
    id: "ok-alara",
    code: "OK_ALARA_OPTIMAL",
    pillar: "dose",
    priority: 5,
    sourceTitle: "Ottimizzazione raggiunta",
    reference: "IEC 62494-1; D.Lgs. 101/2020, artt. 157-159",
    excerpt:
      "EI vicino al target, DI contenuto, DAP entro il DRL e campo limitato all'anatomia descrivono un esame ottimizzato, esito della coerenza tra parametri di esposizione e collimazione.",
    correctiveAction: "Mantenere questa combinazione di kVp, carico, griglia e collimazione negli esami con caratteristiche analoghe.",
  },
  {
    id: "ok-comm",
    code: "OK_COMMUNICATION_HIGH",
    pillar: "communication",
    priority: 5,
    sourceTitle: "Presa in carico efficace",
    reference: "Codice Deontologico FNO TSRM e PSTRP",
    excerpt:
      "Identità, spiegazione, consenso e comando di apnea coperti con tono adeguato e chiarezza alta descrivono una presa in carico completa. Il paziente conosce il comportamento da mantenere durante l'esposizione.",
    correctiveAction: "Applicare la stessa sequenza di domande e il comando tramite interfono anche negli esami a bassa complessità.",
  },
  {
    id: "dose-cast",
    code: "NOTE_CAST_TECHNIQUE",
    pillar: "dose",
    priority: 3,
    sourceTitle: "Tecnica attraverso l'apparecchio gessato",
    reference: "Linee Guida Europee EUR 16260; Merrill's Atlas",
    excerpt:
      "L'apparecchio gessato aumenta l'attenuazione. Rispetto al polso privo di immobilizzazione si incrementano 5–8 kVp e il 50–100% dei mAs. L'esposizione resta fuori griglia, con macchia focale fine e controllo manuale: la griglia su un'estremità incrementa la dose senza un recupero utile di contrasto.",
    correctiveAction: "Impostare 56–64 kVp e 4–8 mAs, fuori griglia, e richiedere l'immobilità dell'arto: l'incremento compensa l'attenuazione del gesso.",
  },
  {
    id: "dose-grid-extremity",
    code: "ERR_DOSE_GRID_EXTREMITY",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Griglia non indicata sulle estremità",
    reference: "Linee Guida Europee EUR 16260; principio ALARA",
    excerpt:
      "Polso, piede e caviglia si eseguono fuori griglia, a tensione contenuta, con macchia focale fine e mAs manuali. Su uno spessore di pochi centimetri la griglia assorbe fotoni primari e impone un incremento di dose.",
    correctiveAction: "Disinserire la griglia, selezionare la macchia focale fine e impostare i mAs in modalità manuale.",
  },
  {
    id: "dose-grid-missing",
    code: "ERR_DOSE_GRID_MISSING",
    pillar: "dose",
    priority: 2,
    sourceTitle: "Griglia omessa su un distretto spesso",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Addome, rachide lombare, spalla e femore generano una quota di radiazione diffusa tale da richiedere la griglia. In sua assenza il contrasto si riduce e l'incremento dei mAs non recupera il dettaglio.",
    correctiveAction: "Inserire la griglia focalizzata alla DFF impiegata e centrare il tubo sull'asse: si riduce la radiazione diffusa senza introdurre grid cutoff.",
  },
  {
    id: "ok-first",
    code: "OK_DIAGNOSTIC_FIRST_SHOT",
    pillar: "quality",
    priority: 5,
    sourceTitle: "Immagine diagnostica alla prima esposizione",
    reference: "Linee Guida Europee EUR 16260",
    excerpt:
      "Una sola esposizione, accettata, senza tagli invalidanti e senza movimento, risponde al quesito senza dose da ripetizione e soddisfa insieme i requisiti di qualità e il principio ALARA.",
    correctiveAction: "Mantenere il controllo preliminare di posizione, marker, fase respiratoria e collimazione prima di ogni esposizione.",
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
