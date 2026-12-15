// Тестэд зориулсан R2-ийн орлуулагч (D133): санах ойд объект хадгална, дуудлагыг тоолно (Class A/B зардлыг хэмжихэд).
import type { R2Bucket, R2Object, R2ObjectBody } from '../src/storage/r2';

export interface MemoryR2 extends R2Bucket {
  objects: Map<string, { bytes: Uint8Array; contentType: string | undefined; etag: string }>;
  calls: { put: number; get: number; delete: number };
  /** Дараагийн `put` алдаа шиднэ (R2 унасан үеийг шалгахад) */
  failNextPut: boolean;
}

export function createMemoryR2(): MemoryR2 {
  let version = 0;
  const bucket: MemoryR2 = {
    objects: new Map(),
    calls: { put: 0, get: 0, delete: 0 },
    failNextPut: false,
    put: async (key, value, options) => {
      bucket.calls.put += 1;
      if (bucket.failNextPut) {
        bucket.failNextPut = false;
        throw new Error('R2 is down');
      }
      const bytes = value instanceof Uint8Array ? value.slice() : new Uint8Array(value.slice(0));
      version += 1;
      const etag = `"etag-${version}"`;
      bucket.objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType, etag });
      return { key, size: bytes.length, httpEtag: etag } satisfies R2Object;
    },
    get: async (key) => {
      bucket.calls.get += 1;
      const stored = bucket.objects.get(key);
      if (stored === undefined) return null;
      const { bytes, etag } = stored;
      return {
        key,
        size: bytes.length,
        httpEtag: etag,
        body: new Response(bytes.slice()).body!,
        arrayBuffer: async () => bytes.slice().buffer,
      } satisfies R2ObjectBody;
    },
    delete: async (keys) => {
      bucket.calls.delete += 1;
      for (const key of Array.isArray(keys) ? keys : [keys]) bucket.objects.delete(key);
    },
  };
  return bucket;
}
