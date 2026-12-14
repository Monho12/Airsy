// Модулийн нэр зөвхөн том/жижиг үсгээр ялгаатай байж болохгүй (D114). Windows ба macOS-ийн файлын систем үсгийн
// томыг ялгадаггүй тул `./SensorEditorMarkers` гэсэн импорт `sensorEditorMarkers.ts`-ийг (.ts нь .tsx-ээс өмнө)
// барьж аваад React компонент олдохгүй болдог байв — Linux дээрх тест, build үүнийг илрүүлдэггүй.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const DIRS = ['src', 'api-worker/src', 'api-worker/test', 'tooling'];

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx|js|jsx|mjs|css)$/.test(entry.name)) out.push(path);
  }
}

describe('модулийн нэрийн үсгийн том/жижиг (D114)', () => {
  it('өргөтгөлгүй зам нь үсгийн томыг үл тоовол давхцахгүй', () => {
    const files: string[] = [];
    for (const dir of DIRS) walk(join(ROOT, dir), files);
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file);
      // Импорт өргөтгөлгүй бичигддэг тул `.ts`, `.tsx` гэх мэтийг хасаж харьцуулна
      const key = rel.replace(/\.(ts|tsx|js|jsx|mjs)$/, '').toLowerCase();
      const other = seen.get(key);
      if (other !== undefined && other !== rel) clashes.push(`${other} ↔ ${rel}`);
      else seen.set(key, rel);
    }
    expect(clashes).toEqual([]);
  });
});
