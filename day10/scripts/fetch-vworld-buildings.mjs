// 대구 건물(VWorld 2D 데이터 API)을 받아 .cache/vworld/ 에 저장한다. 중간에 끊겨도 다시 실행하면 이어서 받는다.
// 실행: npm run fetch:buildings   (.env.local 에 VWORLD_KEY=발급키)
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const key = process.env.VWORLD_KEY;
if (!key) throw new Error('VWORLD_KEY 가 없습니다. https://www.vworld.kr 에서 인증키를 발급받아 .env.local 에 넣으세요.');

const DOMAIN = process.env.VWORLD_DOMAIN ?? 'http://localhost:5173'; // 인증키를 발급받을 때 입력한 주소
const STEP = [0.03, 0.027]; // 한 번에 조회할 수 있는 넓이는 10km²까지다.
const PAGE_SIZE = 1000;
const CONCURRENCY = 4;
const LAYERS = {
  LT_C_SPBD: ({ bd_mgt_sn, gro_flo_co }) => ({ id: bd_mgt_sn, floors: Number(gro_flo_co) || 0 }),
  LT_C_BLDGINFO: ({ grnd_flr, height }, id) => ({ id, floors: Number(grnd_flr) || 0, height: Number(height) || 0 }),
};

const root = new URL('../', import.meta.url);
const cache = new URL('.cache/vworld/', root);
await mkdir(cache, { recursive: true });
const districts = JSON.parse(await readFile(new URL('public/data/daegu-districts.geojson', root), 'utf8')).features;
const rings = districts.flatMap(({ geometry: g }) => (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()));

const inside = (x, y) =>
  rings.reduce((result, ring) => {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
    }
    return result;
  }, false);

// 대구에 걸친 칸만 고른다. (경계선이 지나거나, 칸의 중심이 대구 안)
function createCells() {
  const touched = new Set();
  const points = rings.flat();
  const cellOf = ([x, y]) => [Math.floor(x / STEP[0]), Math.floor(y / STEP[1])];
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const steps = Math.ceil(Math.max(...[0, 1].map((k) => Math.abs(ring[i][k] - ring[i - 1][k]) / 0.002))) || 1;
      for (let s = 0; s <= steps; s++) {
        touched.add(cellOf([0, 1].map((k) => ring[i - 1][k] + ((ring[i][k] - ring[i - 1][k]) * s) / steps)).join());
      }
    }
  }
  const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
  const [c0, r0] = cellOf([xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b))]);
  const [c1, r1] = cellOf([xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))]);
  const cells = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      if (touched.has(`${c},${r}`) || inside((c + 0.5) * STEP[0], (r + 0.5) * STEP[1])) cells.push([c, r]);
    }
  }
  return cells;
}

let requests = 0;
async function fetchPage(layer, [c, r], page) {
  const box = [c * STEP[0], r * STEP[1], (c + 1) * STEP[0], (r + 1) * STEP[1]].map((v) => v.toFixed(6));
  const query = new URLSearchParams({
    service: 'data', version: '2.0', request: 'GetFeature', data: layer, key, domain: DOMAIN, format: 'json',
    size: PAGE_SIZE, page, crs: 'EPSG:4326', geomFilter: `BOX(${box})`,
  });
  for (let attempt = 1; ; attempt++) {
    try {
      requests++;
      const reply = await fetch(`https://api.vworld.kr/req/data?${query}`, { signal: AbortSignal.timeout(40000) });
      const { response } = await reply.json();
      if (response.status === 'NOT_FOUND') return { features: [], pages: 0 };
      if (response.status !== 'OK') throw Object.assign(new Error(response.error?.text), { code: response.error?.code });
      return { features: response.result.featureCollection.features, pages: Number(response.page.total) };
    } catch (error) {
      // 인증키나 한도 문제는 다시 시도해도 소용없다.
      if (/KEY|LIMIT/.test(error.code ?? '') || attempt === 4) throw new Error(`${layer} ${box}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

const jobs = Object.keys(LAYERS).flatMap((layer) => createCells().map((cell) => ({ layer, cell })));
const total = jobs.length;
let done = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { layer, cell } = job;
      const file = new URL(`${layer}_${cell.join('_')}.json`, cache);
      if (!existsSync(file)) {
        const buildings = [];
        for (let page = 1, pages = 1; page <= pages; page++) {
          const result = await fetchPage(layer, cell, page);
          pages = result.pages;
          for (const { id, properties, geometry } of result.features) {
            const round = (v) => (Array.isArray(v) ? v.map(round) : Math.round(v * 1e6) / 1e6);
            const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
            buildings.push({ ...LAYERS[layer](properties, id), polygons: round(polygons) });
          }
        }
        const partial = new URL(`${file.href}.part`);
        await writeFile(partial, JSON.stringify(buildings));
        await rename(partial, file);
      }
      if (++done % 50 === 0 || done === total) console.log(`${done}/${total} 칸, 요청 ${requests}건`);
    }
  }),
);
