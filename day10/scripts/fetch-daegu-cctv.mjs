// ITS 국가교통정보센터 CCTV 목록(고속도로·국도)을 받아 public/data/daegu-cctv.json 으로 저장합니다.
// 실행: node --env-file=.env scripts/fetch-daegu-cctv.mjs   (.env 에 ITS_API_KEY=발급키)
// 영상 URL(cctvurl)은 만료될 수 있으므로 재생 시점에 다시 조회해야 합니다.
import { readFile, writeFile } from 'node:fs/promises';

const key = process.env.ITS_API_KEY;
if (!key) throw new Error('ITS_API_KEY 가 없습니다. https://www.its.go.kr/opendata/ 에서 인증키를 신청하세요.');

const data = new URL('../public/data/', import.meta.url);
const districts = JSON.parse(await readFile(new URL('daegu-districts.geojson', data), 'utf8')).features;

const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const districtOf = (p) => districts.find(({ geometry: g }) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    .some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h))))?.properties.name;

const items = [];
for (const type of ['ex', 'its']) {
  const url = new URL('https://openapi.its.go.kr:9443/cctvInfo');
  url.search = new URLSearchParams({
    apiKey: key, type, cctvType: '4', getType: 'json',
    minX: '128.35', maxX: '128.90', minY: '35.60', maxY: '36.33',
  });
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`ITS HTTP ${res.status}: ${text.slice(0, 200)}`);
  const body = JSON.parse(text).response;
  if (!body) throw new Error(`ITS 응답 오류: ${text.slice(0, 200)}`);
  for (const c of [body.data ?? []].flat()) {
    const lon = Number(c.coordx), lat = Number(c.coordy), district = districtOf([lon, lat]);
    if (district) items.push({ id: `${type}-${c.coordx}-${c.coordy}`, name: c.cctvname, roadType: type, district, lon, lat, format: c.cctvformat, url: c.cctvurl });
  }
}
if (!items.length) throw new Error('대구 안의 CCTV가 0건이라 저장하지 않았습니다.');
await writeFile(new URL('daegu-cctv.json', data), JSON.stringify({ source: 'ITS 국가교통정보센터', fetchedAt: new Date().toISOString(), items }, null, 2));
console.log(`CCTV ${items.length}건 저장`);
