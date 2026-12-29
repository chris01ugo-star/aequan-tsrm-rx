-- Schema AEQUAN per Neon Postgres. Idempotente: si può rieseguire senza perdere dati.
-- Eseguito da `npm run db:migrate`, che separa le istruzioni sul punto e virgola:
-- non inserire funzioni, blocchi DO o stringhe che ne contengano uno.

-- pgvector serve soltanto a rag_chunks.embedding. Su Neon l'estensione si attiva per singolo
-- database e per singolo branch: se la migrazione si ferma qui, eseguire questa istruzione
-- dall'SQL Editor sul branch interessato (con il ruolo proprietario) e ripetere la migrazione.
CREATE EXTENSION IF NOT EXISTS vector;

-- Catalogo delle lastre didattiche. I file risiedono nel bucket privato.
CREATE TABLE IF NOT EXISTS rx_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Chiave opaca images/<id>.webp: compare nell'URL firmato, quindi non contiene nomi o cartelle.
  storage_key TEXT UNIQUE NOT NULL,
  -- Percorso leggibile della cartella del docente, con separatore '/'. Vuoto per la radice.
  folder_path TEXT NOT NULL,
  -- Solo lato server: può contenere la diagnosi, quindi non va mai restituito al client.
  original_filename TEXT NOT NULL,
  -- Codice del caso (pseudoId, per esempio PT-AEQ-01).
  case_code TEXT NULL,
  -- Anno di corso, appello e modalità, ricavati dal percorso (IMG 2 ANNO/1 appello/RM/...).
  year SMALLINT NULL,
  session TEXT NULL,
  modality TEXT NULL,
  district TEXT NULL,
  projection TEXT NULL,
  mime_type TEXT NOT NULL,
  width INT,
  height INT,
  -- Profondità del file originale (per esempio '16-bit'). Il WebP è sempre a 8 bit.
  bit_depth TEXT NULL,
  original_bytes BIGINT,
  compressed_bytes BIGINT,
  -- Impronta del file originale: rende ripetibile il caricamento senza duplicati.
  sha256 TEXT UNIQUE NOT NULL,
  -- duplicate_sources elenca le altre posizioni dello stesso file nell'archivio: solo lato server.
  metadata JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per le tabelle create prima dell'introduzione di queste colonne.
ALTER TABLE rx_images ADD COLUMN IF NOT EXISTS year SMALLINT;
ALTER TABLE rx_images ADD COLUMN IF NOT EXISTS session TEXT;
ALTER TABLE rx_images ADD COLUMN IF NOT EXISTS modality TEXT;

CREATE INDEX IF NOT EXISTS rx_images_modality_idx ON rx_images (modality);
CREATE INDEX IF NOT EXISTS rx_images_year_idx ON rx_images (year);
CREATE INDEX IF NOT EXISTS rx_images_folder_path_idx ON rx_images (folder_path);
CREATE INDEX IF NOT EXISTS rx_images_case_code_idx ON rx_images (case_code);

-- Documenti per il futuro RAG (PDF, Word, slide). Tabelle predisposte, ancora vuote.
CREATE TABLE IF NOT EXISTS rag_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  source_filename TEXT,
  storage_key TEXT,
  doc_type TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rag_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES rag_documents (id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  content TEXT NOT NULL,
  -- 1536 è provvisorio: confermare la dimensione in base al modello di embedding scelto,
  -- prima di inserire i primi vettori.
  embedding vector(1536),
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rag_chunks_document_id_idx ON rag_chunks (document_id);
