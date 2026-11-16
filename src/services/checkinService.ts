/**
 * 도시 방문 인증 (GPS 좌표가 도시 행정구역 안인지 확인 → 스탬프 발급).
 *
 * ⚠ 지금은 **프론트엔드 데모**: 판정과 발급을 모두 브라우저에서 한다.
 *   브라우저의 위치 값은 개발자 도구 등으로 쉽게 바꿀 수 있으므로 이 결과를 신뢰할 수 있는 인증으로 쓰면 안 된다.
 * 서버로 옮길 때는 checkInCity 를 다음처럼 바꾼다.
 *   const res = await fetch('/api/checkins', { method: 'POST', body: JSON.stringify({ cityId, lat, lng, accuracy }) });
 *   서버가 같은 경계 데이터(예: PostGIS ST_Contains)로 다시 판정하고, (user_id, city_id) UNIQUE 로 발급한다.
 */
import { findCityAt, isInCity, loadCities, type City } from '../geo/krCities';
import { stampService, type CityStamp } from './stampService';

export const CHECKIN_IS_DEMO = true;

export type CheckinResult =
  | { kind: 'issued'; stamp: CityStamp }
  | { kind: 'already'; stamp: CityStamp }
  /** 도시 밖. actual = 실제로 있는 도시 (국외·바다 위면 null) */
  | { kind: 'outside'; city: City; actual: City | null };

export async function checkInCity(userId: string, city: City, coords: { latitude: number; longitude: number; accuracy: number }): Promise<CheckinResult> {
  const { latitude: lat, longitude: lng, accuracy } = coords;
  if (!isInCity(city, lat, lng)) return { kind: 'outside', city, actual: findCityAt(await loadCities(), lat, lng) };

  const result = await stampService.issue(userId, {
    cityId: city.id, city: city.name, province: city.province,
    issuedAt: new Date().toISOString(), lat, lng, accuracy, verifiedBy: 'client-demo',
  });
  return result.status === 'issued' ? { kind: 'issued', stamp: result.stamp } : { kind: 'already', stamp: result.stamp };
}
