import { useEffect, useState } from 'react';

const REFRESH_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 6000;
const RETRY_INTERVAL_MS = 5000;
const MAX_RETRIES = 3;
const STORAGE_KEY = 'air-quality';

// 미세먼지(PM10) 등급. 경계값은 환경부 예보 등급(30 / 80 / 150)과 같다.
export const GRADES = [
  { label: '좋음', max: 30, range: '0~30', color: '#5cc8ff' },
  { label: '보통', max: 80, range: '31~80', color: '#3fae5a' },
  { label: '주의', max: 150, range: '81~150', color: '#c9912f' },
  { label: '나쁨', max: Infinity, range: '151~', color: '#e03c31' },
];
export const HIGHLIGHT = { name: '대구광역시', color: '#ff7eb6' };
export const NO_DATA_COLOR = '#3d4c73';

export const gradeOf = (pm10) => (pm10 == null ? null : GRADES.find((grade) => pm10 <= grade.max));

const PROVINCES = {
  seoul: '서울특별시',
  busan: '부산광역시',
  daegu: '대구광역시',
  incheon: '인천광역시',
  gwangju: '광주광역시',
  daejeon: '대전광역시',
  ulsan: '울산광역시',
  sejong: '세종특별자치시',
  gyeonggi: '경기도',
  gangwon: '강원특별자치도',
  chungbuk: '충청북도',
  chungnam: '충청남도',
  jeonbuk: '전북특별자치도',
  jeonnam: '전라남도',
  gyeongbuk: '경상북도',
  gyeongnam: '경상남도',
  jeju: '제주특별자치도',
};

class RequestError extends Error {
  constructor(message, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

async function requestOnce(itemCode, signal) {
  const query = new URLSearchParams({
    itemCode,
    dataGubun: 'HOUR',
    searchCondition: 'WEEK',
    returnType: 'json',
    numOfRows: '6',
    pageNo: '1',
  });
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response;
  let text;
  try {
    response = await fetch(`/api/airkorea?${query}`, { signal: AbortSignal.any([signal, timeout]) });
    text = await response.text();
  } catch (error) {
    if (signal.aborted) throw error;
    if (timeout.aborted) throw new RequestError(`응답이 ${TIMEOUT_MS / 1000}초 안에 오지 않음`, true);
    throw new RequestError('네트워크에 연결할 수 없음', true);
  }

  // 인증키 오류 등은 returnType=json이어도 XML로 온다.
  const reason = (text.match(/<returnAuthMsg>([^<]+)</) ?? text.match(/<errMsg>([^<]+)</))?.[1];
  if (response.status === 401 || response.status === 403) throw new RequestError('인증키가 거부됨');
  if (response.status === 429) throw new RequestError('일일 요청 한도를 초과함');
  if (!response.ok) throw new RequestError(`서버 오류 (HTTP ${response.status})`, response.status >= 500);
  let body;
  try {
    body = JSON.parse(text).response;
  } catch {
    throw new RequestError(reason ? `공공데이터포털 오류: ${reason}` : '응답 형식이 올바르지 않음');
  }
  if (body?.header?.resultCode !== '00') {
    throw new RequestError(`공공데이터포털 오류: ${body?.header?.resultMsg ?? '알 수 없음'}`);
  }
  if (!body.body?.items?.length) throw new RequestError('측정 데이터가 비어 있음');
  return body.body.items;
}

async function requestWithRetry(itemCode, signal) {
  for (let retries = 0; ; retries++) {
    const startedAt = Date.now();
    try {
      return await requestOnce(itemCode, signal);
    } catch (error) {
      if (signal.aborted || !error.retryable) throw error;
      if (retries === MAX_RETRIES) throw new RequestError(`${error.message} (재요청 ${MAX_RETRIES}회 실패)`);
      // 인터넷이 끊기면 곧바로 실패한다. 재요청이 한꺼번에 나가지 않게 간격을 둔다.
      const wait = RETRY_INTERVAL_MS - (Date.now() - startedAt);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      signal.throwIfAborted();
    }
  }
}

const toNumber = (value) => (value == null || value === '' || Number.isNaN(Number(value)) ? null : Number(value));

async function fetchAirQuality(signal) {
  const [pm10Rows, pm25Rows] = await Promise.all([
    requestWithRetry('PM10', signal),
    requestWithRetry('PM25', signal),
  ]);
  const rows = pm10Rows.toSorted((a, b) => b.dataTime.localeCompare(a.dataTime));
  const provinces = {};
  for (const [key, name] of Object.entries(PROVINCES)) {
    // 정시 직후에는 일부 시도가 비어 있으므로, 값이 있는 가장 최근 시각을 쓴다.
    const row = rows.find((item) => toNumber(item[key]) != null);
    if (!row) continue;
    const pm25Row = pm25Rows.find((item) => item.dataTime === row.dataTime);
    provinces[name] = { pm10: toNumber(row[key]), pm25: toNumber(pm25Row?.[key]), time: row.dataTime };
  }
  if (!Object.keys(provinces).length) throw new RequestError('유효한 측정값이 없음');
  return provinces;
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function save(provinces) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(provinces));
  } catch {
    // 저장 공간을 쓸 수 없어도 화면 표시는 계속한다.
  }
}

// provinces: { 시도명: { pm10, pm25, time } } | null,  error: 마지막 요청이 실패한 이유 | null
export function useAirQuality() {
  const [provinces, setProvinces] = useState(loadSaved);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const latest = await fetchAirQuality(controller.signal);
        setProvinces(latest);
        setError(null);
        save(latest);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason.message);
      }
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    // 끊겼던 인터넷이 다시 연결되면 다음 갱신을 기다리지 않고 바로 받는다.
    window.addEventListener('online', refresh, { signal: controller.signal });
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  return { provinces, error };
}
