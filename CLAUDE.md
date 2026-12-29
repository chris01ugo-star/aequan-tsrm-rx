# AEQUAN: regole vincolanti di sviluppo

Simulatore didattico di tecnica radiografica convenzionale per il Corso di Laurea in Tecniche di Radiologia Medica, per Immagini e Radioterapia (TSRM). Le regole seguenti valgono per ogni modifica al repository.

@AGENTS.md

## Stack

- **Next.js 16 (App Router)** e **React 19**. Prima di usare un'API di Next.js, consultare la guida pertinente in `node_modules/next/dist/docs/`.
- **TypeScript in modalità `strict`**, con alias `@/*` verso `src/*`. Non introdurre `any` né `@ts-ignore` per aggirare un errore di tipo.
- **Tailwind CSS 4**. Riutilizzare i pulsanti e le schede di `src/components/ui/buttons.ts`.
- **Three.js** con modelli GLB compressi **Draco** (decoder in `public/draco/`).
- **Persistenza nel browser:** `localStorage` per sessioni, avanzamento e ripassi; IndexedDB per le immagini.
- **Persistenza sul server:** Neon Postgres (`src/lib/db.ts`, schema in `db/schema.sql`) e bucket privato S3-compatibile (`src/lib/storage.ts`) per il catalogo delle lastre. Senza variabili d'ambiente le route rispondono 503 e la build non fallisce.
- **Evoluzione prevista, non ancora presente nel codice:** Auth e RAG con pgvector (tabelle `rag_*` predisposte ma vuote). Non presupporne l'esistenza e non anticiparne le dipendenze senza richiesta esplicita.

## Struttura

| Percorso | Contenuto |
| --- | --- |
| `app/` | Layout, pagina unica e route `api/patient-chat` (OpenAI con fallback locale) e `api/tutor-debrief` (risposta locale) |
| `src/components/console/RxConsole.tsx` | Stato della sessione e navigazione tra dashboard, simulazione e referto |
| `src/components/sim/` | Simulazione: accettazione, sala 3D, consolle, qualità (`stations/`) |
| `src/components/atlas/` | Atlante 3D e laboratorio dei parametri |
| `src/components/valutazione/`, `src/components/flashcards/` | Percorso di tirocinio e ripasso SM-2 |
| `src/components/report/` | Referto e pilastri |
| `src/data/` | Casi, flashcard, base di conoscenza clinica, cataloghi anatomici |
| `src/lib/` | Fisica (`rxPhysics.ts`), geometria (`rxGeometry.ts`), valutazione (`evaluation.ts`, `osceEvaluation.ts`, `eval/`), archivi locali |
| `src/types/rx.ts` | Tipi di dominio condivisi |
| `scripts/` | Esportazione dei modelli 3D da Blender, migrazione del database, conversione e caricamento delle lastre |
| `app/api/images/` | Catalogo delle lastre, file sulla stessa origine (`[id]/file`) e URL firmati temporanei |

I distretti sono otto (`BodyDistrict`): torace, addome, rachide, spalla, polso, femore, piede, caviglia. Testi, soglie e controlli devono dipendere dal distretto del caso: non presupporre il torace.

## Registro linguistico e pedagogico

- Italiano tecnico-accademico formale, da Corso di Laurea TSRM, in ogni testo visibile allo studente.
- Terminologia radiologica rigorosa: kVp, mAs, DFF, EI, DI, DAP, collimazione, proiezioni PA/AP/LL, reperi anatomici, criteri di correttezza, artefatti radiopachi, principio ALARA.
- Sono esclusi toni informali, colloquialismi e frasi generiche da chatbot.
- Ogni feedback esplicita il nesso causa-effetto fisico-clinico: gesto o parametro, effetto fisico, conseguenza sull'immagine o sulla dose.
  - Non ammesso: «Attenzione ai kV, riprova!»
  - Corretto: «Una tensione di 80 kVp nel torace PA riduce la penetrazione del mediastino; il compenso con i mAs incrementa il DAP.»
- Parte dei testi esistenti precede questa regola. Adeguarli quando rientrano nel task, senza riscritture estese non richieste.

## Invarianti cliniche e didattiche

1. **Anti-spoiler assoluto in modalità `exam`** (`SimMode` in `src/types/rx.ts`). Durante la prova non sono ammessi suggerimenti tecnici, accesso all'atlante o parametri ottimali. Ogni nuovo aiuto, guida, tooltip o risposta AI deve essere condizionato a `mode === "guided"`; il riscontro si mostra soltanto dopo la consegna.
2. **Perimetro d'uso.** AEQUAN è un simulatore didattico di tecnica esecutiva radiografica. Non è un dispositivo medico e non formula diagnosi cliniche su pazienti reali. Nessun testo o funzione può suggerire il contrario.
3. **Asset anatomici 3D Z-Anatomy.** Sono ammesse solo mesh sotto licenza **CC BY-SA 4.0**. È vietato in modo assoluto qualsiasi asset NC (Non-Commercial). Mantenere le attribuzioni in `public/models/anatomy/LICENSE.md` e nell'atlante, e le esclusioni in `scripts/export_anatomy_districts.py`.

## Architettura della valutazione

- Il punteggio numerico (sei pilastri, EI/DI, collimazione, Never Event) è calcolato **esclusivamente dal motore deterministico**: `src/lib/evaluation.ts`, `src/lib/osceEvaluation.ts`, `src/lib/eval/` e `src/lib/rxPhysics.ts`.
- L'AI/RAG produce soltanto commento didattico motivato, **con citazione della fonte documentale**. Non calcola, modifica o sovrascrive punteggi, esiti e Never Event.
- In assenza di una fonte pertinente, il commento lo dichiara e non inventa riferimenti.

## Protezione del lavoro condiviso

- Non stravolgere struttura o logica core dei file seguenti senza richiesta esplicita:
  - `src/components/sim/stations/StationAcceptance.tsx`
  - `src/components/sim/stations/MetalInspectionPanel.tsx`
  - `src/components/sim/stations/StationRoom.tsx`
  - `src/components/sim/stations/lesson.tsx`
  - `src/components/sim/Room3DViewport.tsx`
- Quando si collega un'API AI esterna, mantenere sempre un fallback locale funzionante (oggi `localPatientResponse` e `deterministicDebrief`). Errore, timeout o chiave assente non devono interrompere la simulazione.
- Le chiavi API restano sul server: mai nel codice client né nel repository.
- Non modificare chiavi o formato dei dati in `localStorage` e IndexedDB senza preservare la lettura dei dati già salvati.

## Verifica obbligatoria

Prima di chiudere ogni task eseguire entrambi i comandi, con zero errori:

```bash
npx tsc --noEmit
npm run build
```

In un clone appena creato eseguire prima `npx next typegen`: genera i tipi globali di Next.js (per esempio `LayoutProps`), senza i quali `tsc` segnala un errore in `app/layout.tsx`.

Riportare l'esito effettivo. Non dichiarare concluso un task con un errore aperto.
