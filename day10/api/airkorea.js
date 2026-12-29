// 배포용(Vercel) 미세먼지 중계 함수. 인증키(AIRKOREA_KEY)는 이 서버에서만 붙인다.
// 개발할 때는 vite.config.js의 proxy가 같은 일을 한다.
const SOURCE = 'https://apis.data.go.kr/B552584/ArpltnStatsSvc/getCtprvnMesureLIst';
const TIMEOUT_MS = 8000;

const reply = (body, status, cache = 'no-store') =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': cache },
  });

export async function GET(request) {
  // 다른 용도로 쓰지 못하도록 이 화면에 필요한 요청만 받는다.
  const itemCode = new URL(request.url, 'http://localhost').searchParams.get('itemCode');
  if (itemCode !== 'PM10' && itemCode !== 'PM25') return reply('itemCode는 PM10 또는 PM25여야 합니다.', 400);
  const key = process.env.AIRKOREA_KEY?.trim();
  if (!key) return reply('AIRKOREA_KEY 환경 변수가 없습니다.', 500);

  const query = new URLSearchParams({
    itemCode,
    dataGubun: 'HOUR',
    searchCondition: 'WEEK',
    returnType: 'json',
    numOfRows: '6',
    pageNo: '1',
  });
  const serviceKey = key.includes('%') ? key : encodeURIComponent(key);
  try {
    const response = await fetch(`${SOURCE}?${query}&serviceKey=${serviceKey}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    // 정상 응답은 5분 동안 모든 접속자가 함께 써서 일일 요청 한도를 아낀다.
    const valid = response.ok && /"resultCode"\s*:\s*"00"/.test(text);
    return reply(text, response.status, valid ? 'public, s-maxage=300' : 'no-store');
  } catch {
    return reply('공공데이터포털에 연결하지 못했습니다.', 504);
  }
}
