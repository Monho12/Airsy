// deflate-raw шахалт (D112) — Web-ийн `CompressionStream`, Worker, браузер, Node 24-д бүгдэд байдаг. Нэмэлт сан хэрэггүй.

async function collect(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    // «Zip bomb»: жижиг шахсан бие маш том болж задрахыг зогсооно
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function pipe(bytes: Uint8Array, transform: CompressionStream | DecompressionStream) {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return source.pipeThrough(transform as TransformStream<Uint8Array, Uint8Array>);
}

export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  return (await collect(pipe(bytes, new CompressionStream('deflate-raw')), Infinity)) as Uint8Array;
}

/** Задална; `limit` байтаас хэтэрвэл эсвэл буруу өгөгдөл бол null */
export async function inflateRaw(bytes: Uint8Array, limit: number): Promise<Uint8Array | null> {
  try {
    return await collect(pipe(bytes, new DecompressionStream('deflate-raw')), limit);
  } catch {
    return null;
  }
}
