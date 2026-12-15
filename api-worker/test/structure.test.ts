// Давхаргын дүрэм (api-worker/README.md): SQL зөвхөн db/-д, HTTP (Request/Response) зөвхөн http/ ба routes/-д.
// Дүрмийг код дээр шалгаснаар бүтэц цаашид дахин замбараагүй болохгүй.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({
  path: relative(SRC, path).replaceAll('\\', '/'),
  text: readFileSync(path, 'utf8'),
}));
const folderOf = (path: string) => (path.includes('/') ? (path.split('/')[0] ?? '.') : '.');

describe('api-worker-ийн давхарга', () => {
  it('SQL (`.prepare(`) зөвхөн db/ хавтаст', () => {
    const offenders = files
      .filter((file) => file.text.includes('.prepare('))
      .map((file) => file.path)
      .filter((path) => folderOf(path) !== 'db');
    expect(offenders).toEqual([]);
  });

  it('services/ ба db/ HTTP хариу үүсгэхгүй (`new Response`, `json(` — зөвхөн http/, routes/, realtime/)', () => {
    const offenders = files
      .filter((file) => ['services', 'db'].includes(folderOf(file.path)))
      .filter((file) => /new Response\(|from '\.\.\/http\//.test(file.text))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('db/ бизнес логик ба HTTP-г импортлохгүй (зөвхөн d1 төрөл ба domain төрөл)', () => {
    const offenders = files
      .filter((file) => folderOf(file.path) === 'db')
      .filter((file) => /from '\.\.\/(services|routes|http)\//.test(file.text))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('R2 (файлын сан) зөвхөн services/-ээс — routes/ ба db/ файлд шууд хандахгүй (D133)', () => {
    const offenders = files
      .filter((file) => ['routes', 'db', 'http'].includes(folderOf(file.path)))
      .filter((file) => /from '\.\.\/storage\//.test(file.text))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('index.ts нь зөвхөн эхлэх цэг (30 мөрөөс бага)', () => {
    const entry = files.find((file) => file.path === 'index.ts');
    expect(entry?.text.split('\n').length).toBeLessThan(30);
  });
});
