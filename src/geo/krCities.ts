/**
 * 대한민국 도시 행정구역 경계 + "이 좌표가 어느 도시 안인가" 판정.
 * 데이터: public/geo/kr-cities.json (scripts/build-kr-cities.mjs 로 생성)
 *
 * 도시 단위: 특별시·광역시·특별자치시·제주특별자치도는 하나, 그 외 도는 시·군.
 * 경계는 약 25m 오차로 단순화되어 있으므로 경계선 바로 근처에서는 판정이 갈릴 수 있다.
 */

/** [경도, 위도] */
type Point = [number, number];

export interface City {
  /** 도시 고유 ID (예: kr-21 부산광역시, kr-32030 강릉시). 스탬프 중복 판단 기준 */
  id: string;
  /** 정식 이름 (예: 강릉시) */
  name: string;
  /** 짧은 이름 (예: 강릉) */
  short: string;
  /** 소속 시·도 (예: 강원특별자치도) */
  province: string;
  aliases: string[];
  /** [서, 남, 동, 북] */
  bbox: [number, number, number, number];
  /** 폴리곤 목록. 각 폴리곤은 [바깥 고리, 구멍…] */
  polygons: Point[][][];
}

type RawCity = Omit<City, 'polygons'> & { polygons: number[][][] };

/** 빌드 스크립트의 encodeRing 역변환: [x0, y0, dx1, dy1, …] (×100000 정수) → 좌표 */
function decodeRing(flat: number[]): Point[] {
  const ring: Point[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i]; y += flat[i + 1];
    ring.push([x / 1e5, y / 1e5]);
  }
  return ring;
}

let cache: Promise<City[]> | null = null;

/** 경계 데이터를 한 번만 내려받는다 (약 900KB, 인증할 때만 필요) */
export function loadCities(): Promise<City[]> {
  cache ??= fetch(`${import.meta.env.BASE_URL}geo/kr-cities.json`)
    .then(res => {
      if (!res.ok) throw new Error(`경계 데이터를 불러오지 못했어요 (${res.status})`);
      return res.json() as Promise<{ cities: RawCity[] }>;
    })
    .then(data => data.cities.map(c => ({ ...c, polygons: c.polygons.map(poly => poly.map(decodeRing)) })))
    .catch(err => { cache = null; throw err; });
  return cache;
}

/** 짝홀 규칙(ray casting)으로 점이 고리 안에 있는지 */
function inRing([px, py]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 좌표(위도, 경도)가 도시 행정구역 안에 있는지 */
export function isInCity(city: City, lat: number, lng: number) {
  const [w, s, e, n] = city.bbox;
  if (lng < w || lng > e || lat < s || lat > n) return false;
  const p: Point = [lng, lat];
  return city.polygons.some(([outer, ...holes]) => inRing(p, outer) && !holes.some(h => inRing(p, h)));
}

/** 좌표가 속한 도시 (국외·바다 위면 null) */
export function findCityAt(cities: City[], lat: number, lng: number) {
  return cities.find(c => isInCity(c, lat, lng)) ?? null;
}

const normalize = (s: string) => s.replace(/\s+/g, '').replace(/(특별자치시|특별자치도|특별시|광역시)$/, '').replace(/(시|군)$/, '');

/**
 * 여행지 입력("부산", "강릉시", "제주도", "부산 해운대")을 도시 후보로 바꾼다.
 * 결과가 2곳 이상이면(광주, 고성 등) 사용자가 골라야 한다.
 */
export function resolveDestination(cities: City[], destination: string): City[] {
  const match = (text: string) => {
    const key = normalize(text);
    if (!key) return [];
    return cities.filter(c => [c.name, c.short, ...c.aliases].some(n => normalize(n) === key));
  };
  const whole = match(destination);
  if (whole.length) return whole;
  // "부산 해운대"처럼 띄어 쓴 경우 앞에서부터 단어별로 시도
  for (const word of destination.trim().split(/\s+/)) {
    const found = match(word);
    if (found.length) return found;
  }
  return [];
}
