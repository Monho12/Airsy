// CLAUDE.md §8.3-ын «Шалгасан контрастын матриц»-ыг tokens.css-ийн бодит утгаас тооцоолж шалгана.
// Хослол бүр (1) баримтад бичсэн харьцаатай таарна, (2) хэрэглээнийхээ босгыг хангана
// (бичвэр ≥ 4.5:1, утга илэрхийлэх UI элемент ≥ 3:1). ✗ гэж тэмдэглэсэн хослол босгод хүрэхгүй хэвээр байх ёстой.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

type Rgb = readonly [number, number, number];

const TEXT = 4.5;
const UI = 3;

/** tokens.css-ээс `--name: #rrggbb` ба accent-subtle-ийн rgba утгыг уншина. */
function readTokens(css: string): Map<string, Rgb> {
  const tokens = new Map<string, Rgb>();
  for (const match of css.matchAll(/--([a-z0-9-]+):\s*#([0-9a-f]{6})\s*;/gi)) {
    const hex = match[2]!;
    tokens.set(
      match[1]!,
      [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb,
    );
  }
  return tokens;
}

function readAccentSubtleAlpha(css: string): number {
  const match = /--color-accent-subtle:\s*rgba\(\s*34,\s*211,\s*238,\s*([0-9.]+)\s*\)/.exec(css);
  if (!match) throw new Error('--color-accent-subtle нь accent-ийн rgba байх ёстой');
  return Number(match[1]);
}

/** WCAG 2.x-ийн харьцангуй гэрэлтэлт (relative luminance) */
function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Хагас тунгалаг өнгийг гадаргуу дээр холино (alpha compositing). Браузер үр дүнг 8-бит сувгаар зурдаг тул
 * суваг бүрийг бүхэл тоо руу дугуйлна — §8.3-ын матрицыг Phase 0-д яг ингэж тооцоолсон.
 */
function blend(top: Rgb, bottom: Rgb, alpha: number): Rgb {
  return top.map((value, i) =>
    Math.round(value * alpha + bottom[i]! * (1 - alpha)),
  ) as unknown as Rgb;
}

const tokens = readTokens(tokensCss);
const alpha = readAccentSubtleAlpha(tokensCss);

function color(name: string): Rgb {
  const value = tokens.get(`color-${name}`);
  if (!value) throw new Error(`tokens.css-д --color-${name} алга`);
  return value;
}

const backgrounds: Record<string, () => Rgb> = {
  bg: () => color('bg'),
  'surface-1': () => color('surface-1'),
  'surface-2': () => color('surface-2'),
  'surface-3': () => color('surface-3'),
  'accent-subtle@s1': () => blend(color('accent'), color('surface-1'), alpha),
  'accent-subtle@s2': () => blend(color('accent'), color('surface-2'), alpha),
};
const columns = Object.keys(backgrounds);

/** §8.3-ын матриц: тоо = баримтын харьцаа; null = «—» (тооцоогүй, хэрэглэхгүй); { forbidden } = ✗. */
type Cell = number | null | { forbidden: number };
// Төлөвийн өнгө зөөлөрсөн (D122): normal #7ccba5, warning #dcc07e, critical #de8a84, critical-fill #c76b66
const matrix: { fg: string; min: number; cells: Cell[] }[] = [
  { fg: 'text-primary', min: TEXT, cells: [17.41, 16.29, 14.98, 13.38, 12.89, 11.69] },
  { fg: 'text-secondary', min: TEXT, cells: [8.77, 8.2, 7.55, 6.74, 6.49, 5.89] },
  { fg: 'text-muted', min: TEXT, cells: [6.19, 5.79, 5.33, 4.76, 4.58, { forbidden: 4.16 }] },
  { fg: 'accent', min: TEXT, cells: [10.61, 9.93, 9.14, 8.16, 7.86, 7.13] },
  { fg: 'status-normal', min: TEXT, cells: [9.99, 9.35, 8.6, 7.68, null, null] },
  { fg: 'status-warning', min: TEXT, cells: [10.85, 10.16, 9.34, 8.34, 8.04, 7.29] },
  { fg: 'status-critical', min: TEXT, cells: [7.38, 6.9, 6.35, 5.67, 5.46, 4.95] },
  { fg: 'status-offline', min: UI, cells: [4.89, 4.58, 4.21, 3.76, 3.62, 3.29] },
  { fg: 'focus-ring', min: UI, cells: [13.23, 12.38, 11.39, 10.17, null, null] },
  { fg: 'accent-strong', min: UI, cells: [13.23, 12.38, 11.39, 10.17, null, null] },
  { fg: 'status-critical-fill', min: UI, cells: [5.23, 4.89, 4.5, 4.02, null, null] },
  { fg: 'emergency', min: UI, cells: [3.97, 3.72, 3.42, 3.05, null, null] },
  // Яаралтай гарцын неон ногоон (D87): 3D-ийн гарцын хүрээ, сум (UI элемент)
  { fg: 'exit', min: UI, cells: [14.15, 13.24, 12.18, 10.87, null, null] },
  // Гар удирдлагын нил ягаан (UI өнгөлгөө): горимын тэмдэг, түвшний хэмжүүрийн дүүргэлт
  { fg: 'manual', min: TEXT, cells: [8.55, 8.0, 7.36, 6.57, null, null] },
];

/** Дүүргэлт дээрх бичвэр (§8.3 матрицын доорх мөр). */
const onFill: { fg: string; bg: string; expected: Cell }[] = [
  { fg: 'on-fill', bg: 'status-warning', expected: 10.85 },
  { fg: 'on-fill', bg: 'accent', expected: 10.61 },
  // Асаалттай «Автомат» товчны hover: accent-strong дүүргэлт дээр бараан бичвэр (UI өнгөлгөө)
  { fg: 'on-fill', bg: 'accent-strong', expected: 13.23 },
  { fg: 'on-fill', bg: 'status-normal', expected: 9.99 },
  { fg: 'on-fill', bg: 'status-critical', expected: 7.38 },
  { fg: 'on-fill', bg: 'status-critical-fill', expected: 5.23 },
  { fg: 'on-fill', bg: 'status-offline', expected: 4.89 },
  { fg: 'on-emergency', bg: 'emergency', expected: 4.83 },
  // «EXIT» гарцын шошго: неон ногоон дүүргэлт дээр бараан бичвэр (D87)
  { fg: 'on-fill', bg: 'exit', expected: 14.15 },
  // Гар удирдлагын түвшний хэмжүүр: нил ягаан дүүргэлт дээрх богино шошго (UI өнгөлгөө)
  { fg: 'on-fill', bg: 'manual', expected: 8.55 },
  { fg: 'white', bg: 'status-critical-fill', expected: { forbidden: 3.67 } },
  // §8.3-ын токены хүснэгт: яаралтай мөрөн дээр text-primary ба text-secondary хэрэглэхгүй
  { fg: 'text-primary', bg: 'emergency', expected: { forbidden: 4.38 } },
  { fg: 'text-secondary', bg: 'emergency', expected: { forbidden: 2.21 } },
];

/** Утга илэрхийлэх UI элемент (3:1) — матрицад шинээр нэмсэн хослол (Phase 6b, §8.3). */
const uiPairs: { fg: string; bg: string; expected: number }[] = [
  // Яаралтай мөрөн дээрх товчны focus-ийн хүрээ
  { fg: 'focus-ring', bg: 'emergency', expected: 3.33 },
  // Хандлагын график (D82): өгөгдлийн шугам ба босгын шугам нь 12%-ийн босгын зурвас (surface-1 дээр) дээр
  { fg: 'accent', bg: 'warning-band@s1', expected: 7.83 },
  { fg: 'accent', bg: 'critical-band@s1', expected: 8.28 },
  { fg: 'status-warning', bg: 'warning-band@s1', expected: 8.0 },
  { fg: 'status-critical', bg: 'critical-band@s1', expected: 5.75 },
];

/** Төлөвийн өнгөөр 12% будсан чип (surface-1 дээр) дээрх бичвэр — 4.5:1 (UI өнгөлгөө: төхөөрөмжийн горимын чип) */
const tintedText: { fg: string; bg: string; expected: number }[] = [
  { fg: 'manual', bg: 'manual-tint@s1', expected: 6.53 },
  { fg: 'status-critical', bg: 'critical-tint@s1', expected: 5.75 },
  { fg: 'text-primary', bg: 'manual-tint@s1', expected: 13.29 },
];

/** Графикийн босгын зурвасын тунгалаг байдал (TrendChart.css-тэй ижил, D82) */
const CHART_BAND_ALPHA = 0.12;
/** Горимын чипийн будалт (DeviceList.css-тэй ижил) */
const CHIP_TINT_ALPHA = 0.12;
const blendedBackgrounds: Record<string, () => Rgb> = {
  'warning-band@s1': () => blend(color('status-warning'), color('surface-1'), CHART_BAND_ALPHA),
  'critical-band@s1': () => blend(color('status-critical'), color('surface-1'), CHART_BAND_ALPHA),
  'manual-tint@s1': () => blend(color('manual'), color('surface-1'), CHIP_TINT_ALPHA),
  'critical-tint@s1': () => blend(color('status-critical'), color('surface-1'), CHIP_TINT_ALPHA),
};

const WHITE: Rgb = [255, 255, 255];
/** Баримт 2 оронтой тоогоор (дугуйлж) бичигдсэн тул тооцоолсон утга баримтын утгаас ±0.005 дотор байх ёстой. */
const TOLERANCE = 0.0051;

describe('§8.3 контрастын матриц', () => {
  for (const row of matrix) {
    row.cells.forEach((cell, index) => {
      const column = columns[index]!;
      if (cell === null) return;
      const documented = typeof cell === 'number' ? cell : cell.forbidden;
      it(`${row.fg} / ${column}: ${typeof cell === 'number' ? documented : `✗ ${documented}`}`, () => {
        const ratio = contrast(color(row.fg), backgrounds[column]!());
        expect(Math.abs(ratio - documented)).toBeLessThan(TOLERANCE);
        if (typeof cell === 'number') expect(ratio).toBeGreaterThanOrEqual(row.min);
        else expect(ratio).toBeLessThan(row.min);
      });
    });
  }
});

describe('§8.3 дүүргэлт дээрх бичвэр', () => {
  for (const pair of onFill) {
    const documented =
      typeof pair.expected === 'number'
        ? pair.expected
        : (pair.expected as { forbidden: number }).forbidden;
    it(`${pair.fg} / ${pair.bg}: ${documented}`, () => {
      const fg = pair.fg === 'white' ? WHITE : color(pair.fg);
      const ratio = contrast(fg, color(pair.bg));
      expect(Math.abs(ratio - documented)).toBeLessThan(TOLERANCE);
      if (typeof pair.expected === 'number') expect(ratio).toBeGreaterThanOrEqual(TEXT);
      else expect(ratio).toBeLessThan(TEXT);
    });
  }
});

describe('§8.3 зөвхөн чимэглэлийн хүрээ', () => {
  it('border ба border-strong нь 3:1-д хүрэхгүй (утга илэрхийлэхэд хэрэглэхгүй)', () => {
    for (const name of ['border', 'border-strong']) {
      for (const column of ['bg', 'surface-1', 'surface-2', 'surface-3']) {
        expect(contrast(color(name), backgrounds[column]!())).toBeLessThan(UI);
      }
    }
  });
});

describe('§8.3 UI элементийн нэмэлт хослол (3:1)', () => {
  for (const pair of uiPairs) {
    it(`${pair.fg} / ${pair.bg}: ${pair.expected}`, () => {
      const bg = blendedBackgrounds[pair.bg]?.() ?? color(pair.bg);
      const ratio = contrast(color(pair.fg), bg);
      expect(Math.abs(ratio - pair.expected)).toBeLessThan(TOLERANCE);
      expect(ratio).toBeGreaterThanOrEqual(UI);
    });
  }
});

describe('§8.3 будсан чип дээрх бичвэр (4.5:1)', () => {
  for (const pair of tintedText) {
    it(`${pair.fg} / ${pair.bg}: ${pair.expected}`, () => {
      const ratio = contrast(color(pair.fg), blendedBackgrounds[pair.bg]!());
      expect(Math.abs(ratio - pair.expected)).toBeLessThan(TOLERANCE);
      expect(ratio).toBeGreaterThanOrEqual(TEXT);
    });
  }
});

/**
 * Шилэн гадаргуу (D129): гулсаж гардаг самбарын ард 3D тайз харагдана. Хөтөч ард байгаа зургийг
 * `brightness()`-ээр бараантуулж (sRGB суваг бүрийг үржүүлнэ), дээр нь шилний өнгийг (surface-1, alpha) холино.
 * Blur (20 px) нь өнгийг дунджилдаг. Том талбай (дэвсгэр, хавтан, хана, ирмэг) blur-ийн цонхыг бүхэлд нь эзэлж
 * болно; өнгөт жижиг зүйл (мэдрэгч, гарцын хүрээ, урсгалын шугам, шошго) цонхны ≤ 35%-ийг эзэлнэ гэж үзэж,
 * үлдсэнийг дэвсгэр гэж тооцно (D130). Тэр бүх тохиолдолд бичвэр 4.5:1, утга илэрхийлэх UI 3:1-ийг хангана.
 */
describe('Шилэн гадаргуу (D129)', () => {
  const supportsBlock = /@supports[^{]*backdrop-filter[^{]*\{\s*:root\s*\{([^}]*)\}/.exec(
    tokensCss,
  )?.[1];
  if (supportsBlock === undefined) throw new Error('tokens.css-д шилний @supports блок алга');
  const glass = /--glass-bg:\s*rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)/.exec(
    supportsBlock,
  );
  const brightness = /--glass-backdrop:[^;]*brightness\(\s*([0-9.]+)\s*\)/.exec(supportsBlock);
  if (!glass || !brightness)
    throw new Error('--glass-bg (rgb / alpha) ба brightness() шаардлагатай');
  const tint: Rgb = [Number(glass[1]), Number(glass[2]), Number(glass[3])];
  const tintAlpha = Number(glass[4]);
  const dim = Number(brightness[1]);

  it('шилний өнгө нь surface-2', () => {
    expect(tint).toEqual(color('surface-2'));
  });

  // 3D тайзны том талбай (дэвсгэр, хавтан, хана) ба жижиг өнгөт зүйл (төлөв, урсгал, гарц, яаралтай тодруулга)
  const largeFields = ['bg', 'surface-3', 'border-strong'];
  const smallObjects = [
    'accent',
    'status-normal',
    'status-warning',
    'status-critical',
    'status-offline',
    'emergency',
    'exit',
  ];
  const SMALL_COVERAGE = 0.35;
  const sceneColors = [...largeFields, ...smallObjects];
  const blurred = (scene: string): Rgb =>
    smallObjects.includes(scene) ? blend(color(scene), color('bg'), SMALL_COVERAGE) : color(scene);
  const glassOver = (scene: string): Rgb =>
    blend(
      tint,
      blurred(scene).map((value) => Math.round(value * dim)) as unknown as Rgb,
      tintAlpha,
    );

  const foregrounds: { fg: string; min: number }[] = [
    { fg: 'text-primary', min: TEXT },
    { fg: 'text-secondary', min: TEXT },
    { fg: 'text-muted', min: TEXT },
    { fg: 'accent', min: TEXT },
    { fg: 'status-normal', min: TEXT },
    { fg: 'status-warning', min: TEXT },
    { fg: 'status-critical', min: TEXT },
    { fg: 'status-offline', min: UI },
    { fg: 'focus-ring', min: UI },
  ];

  for (const { fg, min } of foregrounds) {
    it(`${fg} нь 3D-ийн ямар ч өнгөн дээрх шилэнд ≥ ${min}:1`, () => {
      const worst = Math.min(...sceneColors.map((scene) => contrast(color(fg), glassOver(scene))));
      expect(worst).toBeGreaterThanOrEqual(min);
    });
  }
});
