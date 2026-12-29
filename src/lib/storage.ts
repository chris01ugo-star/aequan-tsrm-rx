import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type Storage = { client: S3Client; bucket: string };

let cached: Storage | null = null;

/** Letta alla prima richiesta, mai all'import: la build funziona anche senza variabili. */
function getStorage(): Storage | null {
  if (cached) return cached;
  const endpoint = process.env.AWS_ENDPOINT_URL_S3?.trim();
  const region = process.env.AWS_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.S3_BUCKET?.trim();
  if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket) return null;
  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    // Neon Storage accetta soltanto URL nella forma endpoint/bucket/chiave.
    forcePathStyle: true,
    // I checksum aggiuntivi dell'SDK sono un'estensione di AWS, non garantita dai servizi compatibili.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  cached = { client, bucket };
  return cached;
}

function requireStorage(): Storage {
  const storage = getStorage();
  if (!storage) throw new Error("Archivio immagini non configurato");
  return storage;
}

export function isStorageConfigured(): boolean {
  return getStorage() !== null;
}

/**
 * Solo `images/<uuid>.webp`, con l'UUID di rx_images.id. La chiave compare nell'URL firmato:
 * cartelle e nomi originali rivelerebbero la diagnosi in modalità esame.
 */
const STORAGE_KEY = /^images\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;

export function imageStorageKey(id: string): string {
  const storageKey = `images/${id}.webp`;
  assertStorageKey(storageKey);
  return storageKey;
}

export function assertStorageKey(storageKey: string): void {
  if (!STORAGE_KEY.test(storageKey)) throw new Error("Chiave di archivio non valida");
}

/** URL di lettura temporaneo. La chiave deve provenire dal database, mai dal client. */
export async function createSignedImageUrl(storageKey: string, expiresInSeconds = 900): Promise<string> {
  assertStorageKey(storageKey);
  const { client, bucket } = requireStorage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: storageKey }), { expiresIn: expiresInSeconds });
}

/** Contenuto dell'oggetto, senza caricarlo per intero in memoria. La chiave deve provenire dal database. */
export async function openObject(storageKey: string): Promise<{ body: ReadableStream; bytes: number | undefined }> {
  assertStorageKey(storageKey);
  const { client, bucket } = requireStorage();
  const { Body, ContentLength } = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
  if (!Body) throw new Error("Oggetto senza contenuto");
  return { body: Body.transformToWebStream(), bytes: ContentLength };
}

export async function uploadBuffer(storageKey: string, body: Uint8Array, contentType: string): Promise<void> {
  assertStorageKey(storageKey);
  const { client, bucket } = requireStorage();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: storageKey, Body: body, ContentType: contentType }));
}

export async function deleteObject(storageKey: string): Promise<void> {
  assertStorageKey(storageKey);
  const { client, bucket } = requireStorage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }));
}

/** Verifica credenziali e bucket prima di un caricamento massivo. */
export async function checkBucket(): Promise<void> {
  const { client, bucket } = requireStorage();
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
}
