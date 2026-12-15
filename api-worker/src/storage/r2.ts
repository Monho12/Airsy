// R2 (Cloudflare-ийн файлын сан, S3 шиг)-ийн бидний хэрэглэдэг хэсэг. `@cloudflare/workers-types`-гүй — `db/d1.ts`-тэй
// ижил арга: зөвхөн дуудаж буй method-уудыг зарлана, тестэд санах ойн орлуулагч (`test/memoryR2.ts`) тавина.
//
// Яагаад R2: том, олон байт (шахсан хэмжилт, давхрын зураг)-ыг D1-д биш R2-д хадгалбал хямд — R2-ийн GB нь D1-ийнхээс
// ~40 дахин хямд, гадагш татах (egress) үнэгүй, устгах үнэгүй. D1-д зөвхөн жижиг мөр (түлхүүр, хэмжээ, огноо) үлдэнэ.

/** Хадгалсан объектын мэдээлэл */
export interface R2Object {
  key: string;
  size: number;
  /** HTTP толгойд шууд тавих ETag (хашилттай) */
  httpEtag: string;
}

/** Биетэй объект (`get`-ийн хариу) */
export interface R2ObjectBody extends R2Object {
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2PutOptions {
  httpMetadata?: { contentType?: string };
}

export interface R2Bucket {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: R2PutOptions): Promise<R2Object>;
  get(key: string): Promise<R2ObjectBody | null>;
  /** Нэг дуудлагад 1000 хүртэл түлхүүр. Устгах нь R2-д үнэгүй. */
  delete(keys: string | string[]): Promise<void>;
}

/** R2-ийн нэг `delete` дуудлагын дээд түлхүүрийн тоо */
const DELETE_CHUNK = 1000;

/** Олон объектыг устгана (1000-аар хуваана). Алдааг лог-д бичээд үргэлжилнэ — үлдсэн файл зөвхөн хэдэн KB зай эзэлнэ. */
export async function deleteObjects(bucket: R2Bucket, keys: string[]): Promise<void> {
  for (let start = 0; start < keys.length; start += DELETE_CHUNK) {
    try {
      await bucket.delete(keys.slice(start, start + DELETE_CHUNK));
    } catch (error) {
      console.error('R2 delete failed', error);
    }
  }
}

/** Давтагдахгүй түлхүүрийн төгсгөл (нэг замд хоёр хүсэлт зэрэг ирсэн ч бие биеэ дарахгүй) */
export function uniqueSuffix(): string {
  return crypto.randomUUID();
}
