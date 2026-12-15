// Worker-ийн орчин (binding ба тохиргоо) — нэг газар тодорхойлно. Утгууд нь `wrangler.jsonc`-оос ирнэ.
import type { D1Database } from './db/d1';

export interface Env {
  /** Зөвшөөрсөн frontend-ийн origin-ууд, таслалаар тусгаарласан (wrangler.jsonc → vars) */
  FRONTEND_ORIGINS: string;
  /** D1 өгөгдлийн сан (wrangler.jsonc → d1_databases, binding "DB") */
  DB: D1Database;
  /**
   * Мэдрэгчийн editor-ын нууц түлхүүр (D109; `wrangler secret put EDITOR_TOKEN`). Тавиагүй бол бичих хүсэлт бүгд 403 —
   * өгөгдлийн санг нийтэд өөрчлүүлэхгүй. Хүсэлт `Authorization: Bearer <түлхүүр>` толгойтой ирнэ.
   */
  EDITOR_TOKEN?: string;
  /** Шууд холболтын төв (D110; wrangler.jsonc → durable_objects). Тестэд байхгүй байж болно. */
  HUB?: HubNamespace;
}

/** Durable Object namespace-ийн бидний хэрэглэдэг хэсэг (`@cloudflare/workers-types`-гүй, d1.ts-тэй ижил арга) */
export interface HubNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: Request | string, init?: RequestInit): Promise<Response> };
}
