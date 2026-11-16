import { useEffect, useState } from 'react';
import { Check, LoaderCircle, LocateFixed, MapPin } from 'lucide-react';
import Page from '../Page';
import { loadCities, resolveDestination, type City } from '../../geo/krCities';
import { CHECKIN_IS_DEMO, checkInCity } from '../../services/checkinService';
import type { ChapterProps, CityStamp } from '../store';

type Status =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'issued'; stamp: CityStamp }
  | { kind: 'already'; stamp: CityStamp }
  | { kind: 'outside'; city: City; actual: City | null; accuracy: number }
  | { kind: 'error'; title: string; message: string };

const gpsError: Record<number, { title: string; message: string }> = {
  1: { title: '위치 권한이 꺼져 있어요', message: '브라우저 주소창 옆 자물쇠 아이콘에서 위치 권한을 허용한 뒤 다시 눌러주세요.' },
  2: { title: 'GPS 신호를 못 찾았어요', message: '실내라면 창가나 밖으로 나가서, 기기의 위치 서비스가 켜져 있는지 확인한 뒤 다시 시도해주세요.' },
  3: { title: '위치 확인이 너무 오래 걸렸어요', message: '신호가 약한 것 같아요. 잠시 후 다시 시도해주세요.' },
};

const ALREADY = '이미 방문 인증을 완료한 도시입니다';
const dateText = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

const getPosition = () => new Promise<GeolocationPosition>((resolve, reject) =>
  navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));

export default function Verify({ store, go }: ChapterProps) {
  const { trip, stamps, reloadStamps, userId } = store;
  const [cities, setCities] = useState<City[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [cityId, setCityId] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    if (!trip) return;
    loadCities().then(setCities).catch(e => setLoadError(String(e.message ?? e)));
  }, [trip]);

  // 여행지 이름으로 도시 후보 찾기. 한 곳이면 바로 선택, 여러 곳(광주, 고성 …)이면 고르게 함
  const candidates = cities && trip ? resolveDestination(cities, trip.destination) : [];
  const candidateIds = candidates.map(c => c.id).join(',');
  useEffect(() => { setCityId(candidateIds.includes(',') ? '' : candidateIds); }, [candidateIds]);
  const city = cities?.find(c => c.id === cityId) ?? null;
  const stamped = city ? stamps.find(s => s.cityId === city.id) : undefined;

  const verify = async () => {
    if (!city) return;
    if (stamped) { setStatus({ kind: 'already', stamp: stamped }); return; }
    if (!window.isSecureContext || !navigator.geolocation) {
      setStatus({ kind: 'error', title: '여기서는 위치를 쓸 수 없어요', message: '위치 기능은 https 주소나 localhost에서만 동작해요.' });
      return;
    }
    setStatus({ kind: 'locating' });
    let pos: GeolocationPosition;
    try { pos = await getPosition(); }
    catch (err) {
      const code = (err as GeolocationPositionError).code;
      setStatus({ kind: 'error', ...(gpsError[code] ?? { title: '위치를 가져오지 못했어요', message: '잠시 후 다시 시도해주세요.' }) });
      return;
    }
    try {
      const result = await checkInCity(userId, city, pos.coords);
      if (result.kind === 'outside') setStatus({ ...result, accuracy: pos.coords.accuracy });
      else { setStatus(result); await reloadStamps(); }
    } catch {
      setStatus({ kind: 'error', title: '인증 중 문제가 생겼어요', message: '잠시 후 다시 시도해주세요.' });
    }
  };

  if (!trip) return <>
    <Page side="left" kicker="CHAPTER 05 · CHECK-IN" title="도시 방문 인증">
      <div className="empty"><p>인증할 여행 일정이 없어요.</p><button className="px-btn" onClick={() => go('plan')}>일정 먼저 만들기</button></div>
    </Page>
    <Page side="right"><div className="empty"><LocateFixed size={56} strokeWidth={1}/></div></Page>
  </>;

  // 도시 고르기: 후보가 여러 곳이면 그 중에서, 못 찾았으면 전체 목록에서
  const picker = cities && candidates.length !== 1 && (
    <label className="form">
      {candidates.length > 1 ? `'${trip.destination}'이(가) 여러 곳이에요. 어디로 떠났나요?` : `'${trip.destination}'을(를) 국내 도시에서 찾지 못했어요. 인증할 도시를 골라주세요.`}
      <select value={cityId} onChange={e => { setCityId(e.target.value); setStatus({ kind: 'idle' }); }}>
        <option value="">도시 선택</option>
        {candidates.length > 1
          ? candidates.map(c => <option key={c.id} value={c.id}>{c.province} {c.name}</option>)
          : [...new Set(cities.map(c => c.province))].map(prov => (
            <optgroup key={prov} label={prov}>{cities.filter(c => c.province === prov).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
          ))}
      </select>
    </label>
  );

  return <>
    <Page side="left" kicker="CHAPTER 05 · CHECK-IN" title="도착했다면 꾹!">
      <p className="muted">여행 도시에 도착하면 현재 위치로 인증하고 도시 스탬프를 받아요. 도시마다 한 번씩 받을 수 있어요.</p>
      {loadError ? <p className="notice" role="alert">도시 경계 데이터를 불러오지 못했어요. 새로고침해 주세요.</p>
        : !cities ? <p className="muted"><LoaderCircle className="spin" size={14}/> 도시 경계 불러오는 중…</p>
        : <>
          {picker}
          {city && (
            <div className={`city-card ${stamped ? 'done' : ''}`}>
              <MapPin size={22}/>
              <span><small>{city.province}</small><strong>{city.name}</strong></span>
              {stamped && <span className="got"><Check size={13}/> 인증됨</span>}
            </div>
          )}
          {stamped
            ? <p className="muted">{ALREADY}. ({dateText(stamped.issuedAt)} 인증)</p>
            : <button className="px-btn" disabled={!city || status.kind === 'locating'} onClick={verify}>
                {status.kind === 'locating' ? <LoaderCircle className="spin" size={15}/> : <LocateFixed size={15}/>} 현재 위치로 인증
              </button>}
        </>}
    </Page>
    <Page side="right" kicker="GPS CHECK-IN">
      <div className="gps-card" role="status">
        {status.kind === 'idle' && <p>{stamped ? <>{ALREADY}.<br/>여권에서 스탬프를 볼 수 있어요.</> : <>{city ? city.name : '도시'} 안에 있을 때<br/>왼쪽 버튼을 눌러주세요.</>}</p>}
        {status.kind === 'locating' && <><LoaderCircle className="spin" size={40}/><p>현재 위치 확인 중…</p></>}
        {(status.kind === 'issued' || status.kind === 'already') && <>
          <div className="stamp big"><span className="stamp-city">{status.stamp.province}</span><strong>{status.stamp.city}</strong><small>VISITED</small></div>
          <p>{status.kind === 'issued' ? `${status.stamp.city} 스탬프를 받았어요!` : `${ALREADY}.`}</p>
          <button className="px-btn ghost" onClick={() => go('passport')}>여권에서 보기</button>
        </>}
        {status.kind === 'outside' && <>
          <MapPin size={36} strokeWidth={1.5}/>
          <p><strong>아직 {status.city.name} 밖이에요</strong><br/>{status.actual ? `지금은 ${status.actual.province} ${status.actual.name}에 있어요.` : '현재 위치가 국내 도시 행정구역 안이 아니에요.'}</p>
          {status.accuracy > 500 && <p className="fine">위치 오차가 약 {Math.round(status.accuracy)}m로 커요. 밖으로 나가 다시 시도해 보세요.</p>}
        </>}
        {status.kind === 'error' && <p><strong>{status.title}</strong><br/>{status.message}</p>}
      </div>
      {CHECKIN_IS_DEMO && <p className="fine">⚠ 데모 인증: 위치 판정이 이 브라우저 안에서만 이루어져요. 위치 값을 조작하면 통과할 수 있어 공식 인증이 아니에요. 서버 검증은 추후 연결 예정이에요.</p>}
      <p className="fine">경계: 통계청 시군구 행정구역 기준(약 25m 단순화). 경계선 바로 근처에서는 판정이 다를 수 있어요.</p>
    </Page>
  </>;
}
