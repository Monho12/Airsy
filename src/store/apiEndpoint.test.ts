// Барилгын id хаягнаас (D136): `?building=<id>` — буруу утга анхдагч руу буцна, холбоос бусад параметрийг хадгална.
import { describe, expect, it } from 'vitest';

import { buildingHref, parseBuildingId } from './apiEndpoint';

describe('parseBuildingId (D136)', () => {
  it('эерэг бүхэл тоог авна', () => {
    expect(parseBuildingId('?building=7', 1)).toBe(7);
    expect(parseBuildingId('?mode=demo&building=12', 1)).toBe(12);
  });

  it('байхгүй эсвэл буруу утга → анхдагч', () => {
    for (const search of [
      '',
      '?building=',
      '?building=0',
      '?building=-3',
      '?building=2.5',
      '?building=abc',
      '?building=07',
      '?building=12345678901',
    ]) {
      expect(parseBuildingId(search, 3)).toBe(3);
    }
  });
});

describe('buildingHref (D136)', () => {
  it('building параметрийг солиод бусдыг хадгална', () => {
    expect(buildingHref(4, 'https://x.test/app/?building=1&debug=1#floor')).toBe(
      '/app/?building=4&debug=1#floor',
    );
    expect(buildingHref(2, 'https://x.test/')).toBe('/?building=2');
  });
});
