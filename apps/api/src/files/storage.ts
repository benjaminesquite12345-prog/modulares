import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { eq } from 'drizzle-orm';
import { fileBlobs, withSystem, withTenant, type Db } from '@modulares/db';

/**
 * Adaptador de almacenamiento de objetos. En producción los binarios van a S3;
 * la base de datos solo guarda metadatos y la clave. El driver `db` existe solo
 * para el entorno de revisión gratuito, que no tiene almacenamiento de objetos.
 */
export interface StorageAdapter {
  readonly provider: 'local' | 's3' | 'db';
  put(key: string, body: Buffer, mimeType: string): Promise<void>;
  /** URL temporal de descarga. Solo se llama tras validar permisos. */
  signedUrl(key: string, opts: { expiresInSeconds: number; fileName: string; mimeType: string }): Promise<string>;
}

/** Base de los almacenamientos servidos por la propia API con URL firmada (HMAC) y temporal. */
export abstract class SignedUrlStorage implements StorageAdapter {
  abstract readonly provider: 'local' | 'db';
  constructor(
    private readonly secret: string,
    private readonly publicBase: string,
  ) {}

  abstract put(key: string, body: Buffer, mimeType: string): Promise<void>;
  abstract read(key: string): Promise<Buffer>;

  async signedUrl(key: string, opts: { expiresInSeconds: number; fileName: string; mimeType: string }): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + opts.expiresInSeconds;
    const payload = Buffer.from(JSON.stringify({ k: key, e: exp, n: opts.fileName, m: opts.mimeType })).toString('base64url');
    return `${this.publicBase}/api/files/content/${payload}.${this.sign(payload)}`;
  }

  verify(token: string): { key: string; fileName: string; mimeType: string } | null {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = Buffer.from(this.sign(payload));
    const got = Buffer.from(sig);
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
    try {
      const d = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { k: string; e: number; n: string; m: string };
      if (d.e < Math.floor(Date.now() / 1000)) return null;
      return { key: d.k, fileName: d.n, mimeType: d.m };
    } catch {
      return null;
    }
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.secret).update(`file:${payload}`).digest('base64url');
  }
}

/** Disco local para desarrollo y pruebas. */
export class LocalStorage extends SignedUrlStorage {
  readonly provider = 'local' as const;
  constructor(
    private readonly root: string,
    secret: string,
    publicBase: string,
  ) {
    super(secret, publicBase);
  }

  private resolve(key: string): string {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Clave de almacenamiento no válida');
    return p;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const p = this.resolve(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body, { flag: 'wx' });
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }
}

/** Solo entorno de revisión: binarios en la tabla file_blobs, aislados por empresa. */
export class DbStorage extends SignedUrlStorage {
  readonly provider = 'db' as const;
  constructor(
    private readonly db: Db,
    secret: string,
    publicBase: string,
  ) {
    super(secret, publicBase);
  }

  async put(key: string, body: Buffer): Promise<void> {
    // La clave empieza por el id de la empresa (ver FilesService.upload).
    const companyId = key.split('/')[0]!;
    await withTenant(this.db, { companyId }, (tx) => tx.insert(fileBlobs).values({ storageKey: key, companyId, data: body }));
  }

  async read(key: string): Promise<Buffer> {
    // Se llama solo tras verificar la firma de la URL temporal.
    const [row] = await withSystem(this.db, (tx) => tx.select({ data: fileBlobs.data }).from(fileBlobs).where(eq(fileBlobs.storageKey, key)));
    if (!row) throw new Error('Archivo no encontrado en el almacenamiento');
    return row.data;
  }
}

/** S3 o compatible (MinIO en local). Pendiente de validar contra el proveedor de producción (Q-3). */
export class S3Storage implements StorageAdapter {
  readonly provider = 's3' as const;
  private readonly client: S3Client;
  constructor(
    private readonly bucket: string,
    opts: { endpoint?: string; region: string; accessKeyId: string; secretAccessKey: string },
  ) {
    this.client = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: Boolean(opts.endpoint),
      // Proveedores compatibles con S3 (Supabase, MinIO, R2) no siempre aceptan las sumas CRC nuevas del SDK.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  }

  async put(key: string, body: Buffer, mimeType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mimeType }));
  }

  signedUrl(key: string, opts: { expiresInSeconds: number; fileName: string; mimeType: string }): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentType: opts.mimeType,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(opts.fileName)}`,
      }),
      { expiresIn: opts.expiresInSeconds },
    );
  }
}

/** Detecta el tipo real por los primeros bytes; no se confía en lo que declara el navegador. */
const SKP_MAGIC = Buffer.concat([Buffer.from([0xff, 0xfe, 0xff, 0x0e]), Buffer.from('SketchUp Model', 'utf16le')]);

export function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.length >= 5 && buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  // SketchUp: FF FE FF 0E seguido de «SketchUp Model» en UTF-16LE (PRONOM fmt/1264 y siguientes).
  if (buf.length >= SKP_MAGIC.length && buf.subarray(0, SKP_MAGIC.length).equals(SKP_MAGIC)) return 'application/vnd.sketchup.skp';
  // glTF binario (GLB): «glTF» + versión 2 (especificación Khronos glTF 2.0, cabecera GLB).
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'glTF' && buf.readUInt32LE(4) === 2) return 'model/gltf-binary';
  return null;
}

export const EXTENSIONS: Record<string, string[]> = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'application/vnd.sketchup.skp': ['.skp'],
  'model/gltf-binary': ['.glb'],
};

/** Tipos que los navegadores no reconocen y envían como genéricos; se identifican por su contenido. */
export const GENERIC_DECLARED: Record<string, string[]> = {
  'application/vnd.sketchup.skp': ['', 'application/octet-stream', 'application/vnd.sketchup.skp'],
  'model/gltf-binary': ['', 'application/octet-stream', 'model/gltf-binary'],
};
