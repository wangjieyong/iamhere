import {
  COMPARE_MATRIX_IDS,
  GALLERY_SHOWCASE_IDS,
  HERO_SHOWCASE_IDS,
  SHOWCASE_DESTINATIONS,
  SHOWCASE_GALLERY_FILTERS,
  buildCreateHref,
  filterShowcaseDestinations,
  getShowcaseDestination,
  projectGeoToPercent,
  resolveShowcaseDestination,
} from '@/lib/showcase-data';

const CJK_PATTERN = /[\u3400-\u9fff]/;

const LOCALIZED_FIELDS = [
  'name',
  'subtitle',
  'address',
  'description',
  'tag',
  'heroName',
  'lighting',
  'sceneLabel',
  'galleryLocation',
  'mapTitle',
  'searchTerm',
] as const

const AUTHORITATIVE_DESTINATIONS = [
  {
    id: 'paris',
    lat: 48.8606,
    lng: 2.3376,
    image: '/images/showcase/after-female-paris.jpg',
    categories: ['city', 'couple'],
  },
  {
    id: 'tokyo',
    lat: 35.6595,
    lng: 139.7005,
    image: '/images/showcase/after-female-tokyo.jpg',
    categories: ['city', 'night'],
  },
  {
    id: 'santorini',
    lat: 36.4618,
    lng: 25.3753,
    image: '/images/showcase/after-female-santorini.jpg',
    categories: ['nature', 'couple'],
  },
  {
    id: 'swiss',
    lat: 46.6243,
    lng: 8.0414,
    image: '/images/showcase/after-female-swiss.jpg',
    categories: ['nature'],
  },
  {
    id: 'venice',
    lat: 45.4408,
    lng: 12.3155,
    image: '/images/showcase/after-male-venice.jpg',
    categories: ['city', 'night'],
  },
  {
    id: 'kyoto',
    lat: 35.0037,
    lng: 135.7783,
    image: '/images/showcase/gallery-kyoto-couple.jpg',
    categories: ['city', 'night', 'couple'],
  },
  {
    id: 'iceland',
    lat: 63.4186,
    lng: -19.006,
    image: '/images/showcase/gallery-iceland-aurora.jpg',
    categories: ['nature', 'night', 'couple'],
  },
] as const;

describe('showcase-data contract', () => {
  it('defines the 7 required destinations matching authoritative coordinates, images and categories', () => {
    expect(SHOWCASE_DESTINATIONS.map((item) => item.id)).toEqual(
      AUTHORITATIVE_DESTINATIONS.map((item) => item.id)
    );

    AUTHORITATIVE_DESTINATIONS.forEach((expected) => {
      const actual = getShowcaseDestination(expected.id);
      expect(actual).not.toBeNull();
      ['name', 'subtitle', 'address', 'description', 'tag'].forEach((field) => {
        const text = actual![field as 'name'];
        expect(text.zh.length).toBeGreaterThan(0);
        expect(text.en.length).toBeGreaterThan(0);
      });
      expect(actual!.lat).toBe(expected.lat);
      expect(actual!.lng).toBe(expected.lng);
      expect(actual!.image).toBe(expected.image);
      expect(actual!.categories).toEqual(expected.categories);
      expect(actual!.social.body.zh.length).toBeGreaterThan(0);
      expect(actual!.social.body.en.length).toBeGreaterThan(0);
    });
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

  it('keeps every gallery category populated with at least 3 photos in the explicit bento order', () => {
    expect(GALLERY_SHOWCASE_IDS).toEqual(['paris', 'tokyo', 'venice', 'santorini', 'kyoto', 'iceland', 'swiss']);
    expect(filterShowcaseDestinations('all').map((item) => item.id)).toEqual(GALLERY_SHOWCASE_IDS);
    SHOWCASE_GALLERY_FILTERS.forEach((filter) => {
      expect(filterShowcaseDestinations(filter).length).toBeGreaterThanOrEqual(3);
    });
    expect(filterShowcaseDestinations('city').map((item) => item.id)).toEqual(['paris', 'tokyo', 'venice', 'kyoto']);
    expect(filterShowcaseDestinations('night').map((item) => item.id)).toEqual(['tokyo', 'venice', 'kyoto', 'iceland']);
    expect(filterShowcaseDestinations('nature').map((item) => item.id)).toEqual(['santorini', 'iceland', 'swiss']);
    expect(filterShowcaseDestinations('couple').map((item) => item.id)).toEqual([
      'paris',
      'santorini',
      'kyoto',
      'iceland',
    ]);
  });

  it('defines the hero names, lighting, scene labels, gallery locations and map titles bilingually without CJK in English', () => {
    const expectPair = (actual: { zh: string; en: string }, zh: string, en: string) => {
      expect(actual.zh).toBe(zh);
      expect(actual.en).toBe(en);
    };

    expectPair(getShowcaseDestination('paris')!.heroName, '巴黎·塞纳河', 'Paris, Seine');
    expectPair(getShowcaseDestination('paris')!.lighting, '日落金光', 'Golden Hour');
    expectPair(getShowcaseDestination('tokyo')!.heroName, '东京·涩谷', 'Tokyo, Shibuya');
    expectPair(getShowcaseDestination('tokyo')!.lighting, '雨后蓝调', 'Blue Hour');
    expectPair(getShowcaseDestination('santorini')!.heroName, '圣托里尼', 'Santorini, Oia');
    expectPair(getShowcaseDestination('santorini')!.lighting, '爱琴海午后', 'Aegean Sun');
    expectPair(getShowcaseDestination('swiss')!.heroName, '瑞士·雪山', 'Swiss Alps');
    expectPair(getShowcaseDestination('swiss')!.lighting, '冬日初雪', 'Alpenglow');
    expectPair(getShowcaseDestination('paris')!.sceneLabel, '独行旅拍', 'Solo Travel Portrait');
    expectPair(getShowcaseDestination('tokyo')!.sceneLabel, '雨夜街拍', 'Rainy Night Street Shot');
    expectPair(getShowcaseDestination('venice')!.sceneLabel, '男士旅拍', "Men's Travel Portrait");
    expectPair(getShowcaseDestination('santorini')!.sceneLabel, '海岛度假', 'Island Getaway');
    expectPair(getShowcaseDestination('kyoto')!.sceneLabel, '情侣合照', 'Couple Photo');
    expectPair(getShowcaseDestination('iceland')!.sceneLabel, '极光实景', 'Aurora Scene');
    expectPair(getShowcaseDestination('swiss')!.sceneLabel, '雪山木屋', 'Alpine Cabin');
    expectPair(getShowcaseDestination('paris')!.galleryLocation, '法国 · 巴黎塞纳河畔', 'France · Seine Riverside, Paris');
    expectPair(getShowcaseDestination('paris')!.mapTitle, '巴黎 · 塞纳河畔咖啡馆', 'Paris · Seine Riverside Café');
    expectPair(getShowcaseDestination('kyoto')!.mapTitle, '京都 · 祇园灯笼石板巷', 'Kyoto · Gion Lantern Lane');

    SHOWCASE_DESTINATIONS.forEach((item) => {
      LOCALIZED_FIELDS.forEach((field) => {
        expect(item[field].zh.length).toBeGreaterThan(0);
        expect(item[field].en.length).toBeGreaterThan(0);
        expect(CJK_PATTERN.test(item[field].en)).toBe(false);
      });
      ['channel', 'time', 'body', 'context'].forEach((field) => {
        const text = item.social[field as 'channel'];
        expect(text.zh.length).toBeGreaterThan(0);
        expect(text.en.length).toBeGreaterThan(0);
        expect(CJK_PATTERN.test(text.en)).toBe(false);
      });
      expect(item.camera).toMatch(/^\d+mm f\/\d/);
      expect(item.image).toMatch(/^\/images\/showcase\//);
      if (item.beforeImage) expect(item.beforeImage).toMatch(/^\/images\/showcase\//);
    });
  });

  it('drives social likes and map pin positions from the data layer per destination', () => {
    const expectedLikes = {
      paris: 148,
      tokyo: 219,
      santorini: 186,
      swiss: 172,
      venice: 163,
      kyoto: 205,
      iceland: 191,
    };
    const expectedPositions = {
      iceland: [24, 25],
      paris: [34, 41],
      swiss: [49, 44],
      venice: [44, 60],
      santorini: [56, 75],
      kyoto: [73, 62],
      tokyo: [85, 44],
    };
    SHOWCASE_DESTINATIONS.forEach((item) => {
      expect(item.social.likes).toBe(expectedLikes[item.id as keyof typeof expectedLikes]);
      expect(item.social.likes).not.toBe(2418);
      expect(item.social.avatarGradient).toMatch(/^linear-gradient\(/);
      const [x, y] = expectedPositions[item.id as keyof typeof expectedPositions];
      expect(item.mapPosition).toEqual({ x, y });
    });
  });

  it('resolves showcase ids first, then popular location ids, and returns null otherwise', () => {
    expect(resolveShowcaseDestination(' paris ', 'en')).toEqual({
      lat: 48.8606,
      lng: 2.3376,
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
    const paris = projectGeoToPercent(48.8606, 2.3376);
    expect(paris.x).toBeCloseTo(50.6493, 3);
    expect(paris.y).toBeCloseTo(22.8552, 3);
    const iceland = projectGeoToPercent(63.4186, -19.006);
    expect(iceland.x).toBeCloseTo(44.7206, 3);
    expect(iceland.y).toBeCloseTo(14.7674, 3);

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
