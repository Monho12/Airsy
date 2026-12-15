// Editor-ын эрх (D109): бичих хүсэлт `Authorization: Bearer <EDITOR_TOKEN>` толгойтой ирнэ.
import { ApiError } from '../errors';
import type { Env } from '../env';

/** Тогтмол хугацааны харьцуулалт — түлхүүрийг тэмдэгт тэмдэгтээр таахад хугацаа ялгарахгүй */
export function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    diff |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return diff === 0;
}

/** Түлхүүр тавиагүй — 403 (editor унтраалттай), буруу/байхгүй — 401. Зөв бол юу ч хийхгүй. */
export function requireEditor(request: Request, env: Env): void {
  const secret = env.EDITOR_TOKEN;
  if (secret === undefined || secret === '') throw new ApiError(403, 'Editing is disabled');
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!sameSecret(token, secret)) throw new ApiError(401, 'Unauthorized');
}
