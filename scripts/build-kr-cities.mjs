// 대한민국 도시 경계 데이터(public/geo/kr-cities.json) 생성 스크립트
//
// 사용법:  npm run geo:build                (원본을 내려받아 생성)
//         node scripts/build-kr-cities.mjs <원본.geojson>   (내려받아 둔 파일 사용)
//
// 원본: 통계청 2018 시군구 경계 (github.com/southkorea/southkorea-maps, kostat/2018)
// 가공:
//  - "도시" 단위로 묶음: 특별시·광역시·특별자치시·제주특별자치도는 하나의 도시,
//    그 외 도는 시·군 단위 (수원시장안구 + 수원시권선구 … → 수원시)
//  - 2018년 이후 시군 단위 변경 반영: 2023.7 군위군 대구광역시 편입
//  - 경계선을 약 25m 오차 이내로 단순화하고 좌표를 소수점 5자리(약 1m)로 반올림
//  - 용량을 줄이려고 각 고리를 [x0, y0, dx1, dy1, …] 정수(×100000) 차이값 배열로 저장
//    (복원: src/geo/krCities.ts 의 decodeRing)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_URL = 'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json';
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo/kr-cities.json');
const TOLERANCE = 0.00025; // 도(degree) 단위, 약 25m

// 통계청 시도 코드(앞 2자리) → 현재 행정구역 이름
const metros = {
  11: ['서울특별시', '서울'], 21: ['부산광역시', '부산'], 22: ['대구광역시', '대구'], 23: ['인천광역시', '인천'],
  24: ['광주광역시', '광주'], 25: ['대전광역시', '대전'], 26: ['울산광역시', '울산'], 29: ['세종특별자치시', '세종'],
  39: ['제주특별자치도', '제주'],
};
const provinces = {
  31: '경기도', 32: '강원특별자치도', 33: '충청북도', 34: '충청남도', 35: '전북특별자치도',
  36: '전라남도', 37: '경상북도', 38: '경상남도',
};
const MOVED = { '37310': '22' }; // 군위군 → 대구광역시 (2023.7.1)
const extraAliases = { 'kr-39': ['제주도', '제주시', '서귀포', '서귀포시'], 'kr-29': ['세종시'] };

const source = process.argv[2]
  ? JSON.parse(readFileSync(process.argv[2], 'utf8'))
  : await (await fetch(SOURCE_URL)).json();

// ── 단순화 (Douglas-Peucker) ──
function segDist(p, a, b) {
  const [x, y] = p, [x1, y1] = a, [x2, y2] = b;
  const dx = x2 - x1, dy = y2 - y1;
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}
function simplify(points) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(points[i], points[s], points[e]);
      if (d > max) { max = d; idx = i; }
    }
    if (max > TOLERANCE) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return points.filter((_, i) => keep[i]);
}
const round = n => Math.round(n * 1e5) / 1e5;
function cleanRing(ring) {
  // 닫힌 고리의 시작=끝을 빼고 단순화한 뒤 다시 닫는다. 너무 작아져 면이 안 되는 고리는 원본을 쓴다.
  const open = ring.slice(0, -1);
  const pick = open.length > 8 ? simplify([...open, open[0]]).slice(0, -1) : open;
  const pts = (pick.length >= 3 ? pick : open).map(([x, y]) => [round(x), round(y)]);
  return pts.length >= 3 ? [...pts, pts[0]] : null;
}

// ── 도시 단위로 묶기 ──
const cities = new Map();
for (const f of source.features) {
  const { code, name } = f.properties;
  const sido = MOVED[code] ?? code.slice(0, 2);
  let id, full, short, province;
  if (metros[sido]) {
    [full, short] = metros[sido];
    id = `kr-${sido}`; province = full;
  } else if (provinces[sido]) {
    // 일반구가 있는 시(코드 끝자리가 0이 아님)는 "수원시장안구" → "수원시"로 합친다
    const isGu = code.at(-1) !== '0';
    full = isGu ? name.match(/^(.+?시)/)[1] : name;
    short = full.replace(/[시군]$/, '');
    id = `kr-${isGu ? code.slice(0, 4) + '0' : code}`;
    province = provinces[sido];
  } else throw new Error(`알 수 없는 시도 코드: ${code} ${name}`);

  if (!cities.has(id)) cities.set(id, { id, name: full, short, province, aliases: extraAliases[id] ?? [], polygons: [] });
  for (const poly of f.geometry.coordinates) {
    const rings = poly.map(cleanRing);
    if (rings[0]) cities.get(id).polygons.push(rings.filter(Boolean));
  }
}

// 고리 → 정수 차이값 배열
function encodeRing(ring) {
  const out = [];
  let px = 0, py = 0;
  for (const [x, y] of ring) {
    const ix = Math.round(x * 1e5), iy = Math.round(y * 1e5);
    out.push(ix - px, iy - py);
    px = ix; py = iy;
  }
  return out;
}

let points = 0;
const list = [...cities.values()].map(c => {
  let w = 180, s = 90, e = -180, n = -90;
  for (const poly of c.polygons) for (const ring of poly) for (const [x, y] of ring) {
    points++; w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return { ...c, bbox: [w, s, e, n] };
});

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({
  version: 1,
  encoding: 'delta-int-1e5',
  source: '통계청 2018 시군구 경계(southkorea-maps) · 2023 군위군 대구 편입 반영 · 약 25m 단순화',
  cities: list.map(c => ({ ...c, polygons: c.polygons.map(poly => poly.map(encodeRing)) })),
}));
console.log(`도시 ${list.length}곳, 좌표 ${points}개 → ${OUT}`);
