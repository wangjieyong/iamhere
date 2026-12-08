import {
  COMPARE_MATRIX_IDS,
  HERO_SHOWCASE_IDS,
  SHOWCASE_DESTINATIONS,
  buildCreateHref,
  filterShowcaseDestinations,
  getShowcaseDestination,
  projectGeoToPercent,
  resolveShowcaseDestination,
} from '@/lib/showcase-data';

describe('showcase-data contract', () => {
  it('defines the 7 required destinations with bilingual fields, local photos and coordinates', () => {
    expect(SHOWCASE_DESTINATIONS.map((item) => item.id)).toEqual([
      'paris',
      'tokyo',
      'santorini',
      'swiss',
      'venice',
      'kyoto',
      'iceland',
    ]);

    SHOWCASE_DESTINATIONS.forEach((item) => {
      ['name', 'subtitle', 'address', 'description', 'tag'].forEach((field) => {
        const text = item[field as 'name'];
        expect(text.zh.length).toBeGreaterThan(0);
        expect(text.en.length).toBeGreaterThan(0);
      });
      expect(item.image.startsWith('/images/showcase/')).toBe(true);
      expect(Number.isFinite(item.lat)).toBe(true);
      expect(Number.isFinite(item.lng)).toBe(true);
      expect(item.social.body.zh.length).toBeGreaterThan(0);
      expect(item.social.body.en.length).toBeGreaterThan(0);
      expect(item.categories.length).toBeGreaterThan(0);
    });

    expect(getShowcaseDestination('paris')?.lat).toBeCloseTo(48.8566);
    expect(getShowcaseDestination('iceland')?.lng).toBeCloseTo(-19.006);
  });

  it('maps all 9 local showcase photos, including only real before/after pairs', () => {
    const images = new Set(SHOWCASE_DESTINATIONS.map((item) => item.image));
    const befores = new Set(SHOWCASE_DESTINATIONS.map((item) => item.beforeImage));
    expect(images.size).toBe(7);
    expect(befores.has('/images/showcase/before-female-bedroom.jpg')).toBe(true);
    expect(befores.has('/images/showcase/before-male-livingroom.jpg')).toBe(true);

    HERO_SHOWCASE_IDS.forEach((id) => {
      expect(getShowcaseDestination(id)?.beforeImage).toBe('/images/showcase/before-female-bedroom.jpg');
    });
    expect(getShowcaseDestination('venice')?.beforeImage).toBe('/images/showcase/before-male-livingroom.jpg');
    // 京都、冰岛没有同一自拍的原图，不得伪称对比
    expect(getShowcaseDestination('kyoto')?.beforeImage).toBeUndefined();
    expect(getShowcaseDestination('iceland')?.beforeImage).toBeUndefined();
    expect(COMPARE_MATRIX_IDS).toEqual(['paris', 'tokyo', 'santorini', 'swiss']);
  });

  it('keeps every gallery category populated with at least 2 photos', () => {
    expect(filterShowcaseDestinations('all')).toHaveLength(7);
    expect(filterShowcaseDestinations('city')).toHaveLength(4);
    expect(filterShowcaseDestinations('night')).toHaveLength(4);
    expect(filterShowcaseDestinations('nature')).toHaveLength(3);
    expect(filterShowcaseDestinations('couple')).toHaveLength(4);
  });

  it('resolves showcase ids first, then popular location ids, and returns null otherwise', () => {
    expect(resolveShowcaseDestination(' paris ', 'en')).toEqual({
      lat: 48.8566,
      lng: 2.3522,
      name: 'Paris',
      address: 'Seine River Bank, Paris, France',
    });
    expect(resolveShowcaseDestination('paris', 'zh')?.name).toBe('巴黎');
    expect(resolveShowcaseDestination('eiffel-tower', 'zh')).toEqual({
      lat: 48.8584,
      lng: 2.2945,
      name: '埃菲尔铁塔',
      address: '埃菲尔铁塔, 巴黎, 法国',
    });
    expect(resolveShowcaseDestination('unknown-place', 'en')).toBeNull();
    expect(resolveShowcaseDestination('', 'en')).toBeNull();
    expect(resolveShowcaseDestination('   ', 'en')).toBeNull();
    expect(resolveShowcaseDestination(null, 'en')).toBeNull();
    expect(resolveShowcaseDestination(undefined, 'en')).toBeNull();
  });

  it('builds destination links', () => {
    expect(buildCreateHref('paris')).toBe('/create?dest=paris');
    expect(buildCreateHref('eiffel tower')).toBe('/create?dest=eiffel%20tower');
  });

  it('projects latitude/longitude with the equirectangular formula', () => {
    expect(projectGeoToPercent(0, 0)).toEqual({ x: 50, y: 50 });
    expect(projectGeoToPercent(90, -180)).toEqual({ x: 0, y: 0 });
    expect(projectGeoToPercent(-90, 180)).toEqual({ x: 100, y: 100 });
    const paris = projectGeoToPercent(48.8566, 2.3522);
    expect(paris.x).toBeCloseTo(50.6534, 3);
    expect(paris.y).toBeCloseTo(22.8574, 3);
    const iceland = projectGeoToPercent(63.4194, -19.006);
    expect(iceland.x).toBeCloseTo(44.7209, 3);
    expect(iceland.y).toBeCloseTo(14.767, 3);

    SHOWCASE_DESTINATIONS.forEach((item) => {
      const point = projectGeoToPercent(item.lat, item.lng);
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(100);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(100);
    });
  });

  it('rejects invalid coordinates instead of rendering NaN', () => {
    expect(() => projectGeoToPercent(91, 0)).toThrow(RangeError);
    expect(() => projectGeoToPercent(0, 181)).toThrow(RangeError);
    expect(() => projectGeoToPercent(Number.NaN, 0)).toThrow(RangeError);
  });
});
