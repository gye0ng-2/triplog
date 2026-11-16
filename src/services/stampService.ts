/**
 * 도시 스탬프 저장소.
 *
 * 지금은 사용자별 키로 localStorage에 저장한다(임시).
 * DB를 연결할 때는 StampRepository 를 구현한 서버 버전으로 `stampService` 만 바꾸면 된다.
 *   예) list  → GET  /api/users/me/stamps
 *       issue → 서버의 체크인 API가 직접 발급 (checkinService 참고)
 * DB에서는 (user_id, city_id) 에 UNIQUE 제약을 걸어 중복 발급을 막는다.
 */

export interface CityStamp {
  /** 도시 고유 ID (City.id). 사용자당 도시별 1개 */
  cityId: string;
  city: string;
  province: string;
  issuedAt: string;
  lat: number;
  lng: number;
  accuracy: number;
  /** 누가 위치를 검증했는지. 'client-demo' = 브라우저에서만 확인(위조 가능) */
  verifiedBy: 'client-demo' | 'server';
}

export type IssueResult = { status: 'issued'; stamp: CityStamp } | { status: 'duplicate'; stamp: CityStamp };

export interface StampRepository {
  list(userId: string): Promise<CityStamp[]>;
  /** 같은 도시 스탬프가 이미 있으면 새로 만들지 않고 duplicate 를 돌려준다 */
  issue(userId: string, stamp: CityStamp): Promise<IssueResult>;
}

const key = (userId: string) => `triplog:${userId}:stamps`;
const isStamp = (v: unknown): v is CityStamp => !!v && typeof v === 'object' && typeof (v as CityStamp).cityId === 'string';

const localStampRepository: StampRepository = {
  async list(userId) {
    try {
      const v = JSON.parse(localStorage.getItem(key(userId)) ?? '[]');
      return Array.isArray(v) ? v.filter(isStamp) : [];
    } catch { return []; }
  },
  async issue(userId, stamp) {
    const stamps = await this.list(userId);
    const existing = stamps.find(s => s.cityId === stamp.cityId);
    if (existing) return { status: 'duplicate', stamp: existing };
    localStorage.setItem(key(userId), JSON.stringify([...stamps, stamp]));
    return { status: 'issued', stamp };
  },
};

export const stampService: StampRepository = localStampRepository;
