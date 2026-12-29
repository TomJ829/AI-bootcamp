import { useCallback, useState } from 'react';

// ITS API는 월 100건만 부를 수 있다. 호출은 CCTV 버튼을 켤 때와 영상이 재생되지 않을 때만 하고, 목록은 하루 동안 저장한다.
const STORAGE_KEY = 'cctv-list';
const MAX_AGE = 24 * 60 * 60 * 1000;
// 방금 받은 주소로도 재생되지 않으면 카메라 쪽 문제다. 이 시간 안에는 다시 부르지 않는다.
const MIN_REFRESH_INTERVAL = 10 * 60 * 1000;
const TIMEOUT_MS = 20000;

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved?.cctvs) ? saved : null;
  } catch {
    return null;
  }
}

const ageOf = (saved) => (saved ? Date.now() - saved.savedAt : Infinity);

async function requestList() {
  let response;
  try {
    response = await fetch('/api/cctv', { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? '응답이 너무 늦음' : '네트워크에 연결할 수 없음');
  }
  const body = await response.json().catch(() => null);
  const data = body?.response?.data;
  if (!response.ok || !data) {
    throw new Error(body?.header?.resultMsg ?? body?.resultMsg ?? `국가교통정보센터 오류 (HTTP ${response.status})`);
  }
  const cctvs = [data].flat().map(({ cctvname, coordx, coordy, cctvurl }) => ({
    id: `${cctvname}@${coordx},${coordy}`,
    name: cctvname,
    lonLat: [Number(coordx), Number(coordy)],
    url: cctvurl,
  }));
  const saved = { savedAt: Date.now(), cctvs };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // 저장 공간이 없어도 이번 화면에서는 쓸 수 있다.
  }
  return saved;
}

let pending = null; // 동시에 여러 번 부르지 않는다.
const request = () => (pending ??= requestList().finally(() => (pending = null)));

// { list, loading, error, load, refreshUrl }
export function useCctvs() {
  const [state, setState] = useState({ list: null, loading: false, error: null });

  // CCTV 버튼을 켤 때 부른다. 하루가 지나지 않은 목록이 있으면 API를 부르지 않는다.
  const load = useCallback(async () => {
    const saved = readSaved();
    if (ageOf(saved) < MAX_AGE) {
      setState({ list: saved.cctvs, loading: false, error: null });
      return;
    }
    setState({ list: saved?.cctvs ?? null, loading: true, error: null });
    try {
      setState({ list: (await request()).cctvs, loading: false, error: null });
    } catch (error) {
      setState({ list: saved?.cctvs ?? null, loading: false, error: error.message });
    }
  }, []);

  // 재생에 실패한 CCTV의 새 영상 주소. 새로 받을 수 없으면 null
  const refreshUrl = useCallback(async ({ id, url }) => {
    let saved = readSaved();
    if (ageOf(saved) > MIN_REFRESH_INTERVAL) {
      saved = await request().catch(() => null);
      if (saved) setState({ list: saved.cctvs, loading: false, error: null });
    }
    const fresh = saved?.cctvs.find((cctv) => cctv.id === id)?.url;
    return fresh && fresh !== url ? fresh : null;
  }, []);

  return { ...state, load, refreshUrl };
}
