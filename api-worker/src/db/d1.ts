// Cloudflare D1-ийн бидний хэрэглэдэг хэсгийн төрөл (D107). `@cloudflare/workers-types`-ийг нэмэхгүйн тулд
// зөвхөн хэрэгтэй method-уудыг энд тодорхойлно — жинхэнэ D1 binding эдгээрийг бүгдийг нь агуулдаг.
// Тестэд Node-ийн `node:sqlite` дээрх жижиг adapter энэ interface-ийг хэрэгжүүлнэ (api-worker/test/sqliteD1.ts).

export interface D1Result<T> {
  results: T[];
  success: boolean;
  meta: { changes?: number; last_row_id?: number; duration?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result<never>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  /** Хэд хэдэн statement-ийг нэг хүсэлтээр (нэг transaction) илгээнэ — сүлжээний тойрог багасна */
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}
