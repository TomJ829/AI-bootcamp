// .cache/vworld/ 에 받아 둔 두 건물 자료를 합쳐 public/data/daegu-buildings.bin 을 만든다.
// - 도로명주소 건물(LT_C_SPBD)을 기본으로 하고, 거기에 없는 건물은 건축물정보(LT_C_BLDGINFO)에서 더한다.
// - 높이: 건축물정보의 실제 높이 → 층수 × 3m → (층수도 없으면) 넓이가 비슷한 건물들의 층수 중앙값 × 3m
import { readdir, readFile, writeFile } from 'node:fs/promises';

const FLOOR_HEIGHT = 3;
const MIN_AREA = 10; // ㎡
const MIN_EXTRA_AREA = 30; // 건축물정보에만 있는 건물은 이보다 넓을 때만 더한다(창고·담장 등 제외).
const MATCH_DISTANCE = 8; // m. 두 자료의 같은 건물로 보는 중심 거리
const STRAIGHT = 0.15; // m. 거의 일직선 위에 있는 점은 뺀다.
const METERS = [90260, 110950]; // 경도·위도 1도의 길이
const GRID = 0.0005; // 도

const root = new URL('../', import.meta.url);
const cache = new URL('.cache/vworld/', root);
const files = await readdir(cache);

async function load(layer) {
  const buildings = new Map(); // 칸 경계에 걸친 건물은 여러 번 받으므로 id로 하나만 남긴다.
  for (const file of files.filter((name) => name.startsWith(layer) && name.endsWith('.json'))) {
    for (const { id, polygons, ...rest } of JSON.parse(await readFile(new URL(file, cache), 'utf8'))) {
      polygons.forEach((polygon, i) => buildings.set(`${id}/${i}`, { ...rest, rings: polygon.map(simplify) }));
    }
  }
  return [...buildings.values()]
    .filter(({ rings }) => rings[0].length >= 3)
    .map((building) => ({
      ...building,
      rings: building.rings.filter((ring) => ring.length >= 3),
      area: areaOf(building.rings[0]),
      center: centerOf(building.rings[0]),
    }));
}

function simplify(ring) {
  const points = ring.slice(0, -1).filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
  const kept = [];
  points.forEach((p, i) => {
    const a = kept.at(-1) ?? points.at(-1);
    const b = points[(i + 1) % points.length];
    const [ux, uy, vx, vy] = [p[0] - a[0], p[1] - a[1], b[0] - a[0], b[1] - a[1]].map((d, k) => d * METERS[k % 2]);
    if (Math.abs(ux * vy - uy * vx) > STRAIGHT * Math.hypot(vx, vy)) kept.push(p);
  });
  return kept;
}

function signedArea(ring) {
  return (
    (ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      return sum + (x - ring[0][0]) * (ny - ring[0][1]) - (nx - ring[0][0]) * (y - ring[0][1]);
    }, 0) * METERS[0] * METERS[1]) / 2
  );
}
const areaOf = (ring) => Math.abs(signedArea(ring));
const centerOf = (ring) => [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
const distance = (a, b) => Math.hypot((a[0] - b[0]) * METERS[0], (a[1] - b[1]) * METERS[1]);

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const districts = JSON.parse(await readFile(new URL('public/data/daegu-districts.geojson', root), 'utf8')).features.map(
  ({ geometry: g }) => {
    const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
    const [xs, ys] = [0, 1].map((k) => rings.flat().map((p) => p[k]));
    return { rings, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  },
);
const inDaegu = (p) =>
  districts.some(
    ({ rings, box }) =>
      p[0] > box[0] && p[0] < box[1] && p[1] > box[2] && p[1] < box[3] &&
      rings.reduce((inside, ring) => inside !== inRing(p, ring), false),
  );

const wanted = ({ area, center }) => area >= MIN_AREA && inDaegu(center);
const main = (await load('LT_C_SPBD')).filter(wanted);
const other = (await load('LT_C_BLDGINFO')).filter(wanted);

// 건물이 걸친 격자 칸마다 목록을 만들어 가까운 건물을 빠르게 찾는다.
const grid = new Map();
const cellsOf = (ring) => {
  const [xs, ys] = [0, 1].map((k) => ring.map((p) => Math.floor(p[k] / GRID)));
  const cells = [];
  for (let c = Math.min(...xs); c <= Math.max(...xs); c++) {
    for (let r = Math.min(...ys); r <= Math.max(...ys); r++) cells.push(`${c},${r}`);
  }
  return cells;
};
for (const building of main) {
  for (const cell of cellsOf(building.rings[0])) {
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell).push(building);
  }
}

const extra = [];
for (const building of other) {
  const near = [...new Set(cellsOf(building.rings[0]).flatMap((cell) => grid.get(cell) ?? []))];
  const same = near
    .filter(({ center }) => distance(center, building.center) < MATCH_DISTANCE)
    .reduce((a, b) => (a && distance(a.center, building.center) <= distance(b.center, building.center) ? a : b), null);
  if (same) {
    same.floors ||= building.floors;
    // 부속 건물의 높이가 섞이지 않게, 넓이가 비슷할 때만 가져온다.
    if (building.height && Math.abs(Math.log(building.area / same.area)) < 0.4) same.height ||= building.height;
  } else if (
    building.area >= MIN_EXTRA_AREA &&
    !near.some((b) => inRing(building.center, b.rings[0]) || inRing(b.center, building.rings[0]))
  ) {
    extra.push(building);
  }
}

const buildings = [...main, ...extra];
const binOf = ({ area }) => Math.floor(Math.log2(area));
const typical = new Map(
  [...Map.groupBy(buildings.filter(({ floors }) => floors > 0), binOf)].map(([bin, list]) => {
    const floors = list.map((b) => b.floors).sort((a, b) => a - b);
    return [bin, floors[floors.length >> 1]];
  }),
);
const counts = { 실측높이: 0, 층수: 0, 추정: 0 };
for (const building of buildings) {
  const { floors, height } = building;
  // 단위를 잘못 적은 값이 섞여 있어, 층수와 맞지 않는 높이는 쓰지 않는다.
  const plausible = height > 0 && (floors ? height / floors >= 2.2 && height / floors <= 10 : height >= 2.5 && height <= 80);
  counts[plausible ? '실측높이' : floors ? '층수' : '추정']++;
  building.top = plausible ? height : (floors || typical.get(binOf(building)) || 1) * FLOOR_HEIGHT;
}

// 옆면이 바깥을 향하도록 바깥 고리는 반시계, 구멍은 시계 방향으로 맞춘다.
for (const { rings } of buildings) {
  rings.forEach((ring, i) => {
    if (signedArea(ring) > 0 !== (i === 0)) ring.reverse();
  });
}

const allRings = buildings.flatMap(({ rings }) => rings);
const micro = (v) => Math.round(v * 1e6);
const anchors = Int32Array.from(buildings.flatMap(({ rings }) => rings[0][0].map(micro)));
const deltas = Int16Array.from(
  buildings.flatMap(({ rings }) => {
    const [x, y] = rings[0][0].map(micro);
    return rings.flat().flatMap((p) => {
      const delta = [micro(p[0]) - x, micro(p[1]) - y];
      if (delta.some((d) => Math.abs(d) > 32767)) throw new Error(`건물이 너무 큼: ${p}`);
      return delta;
    });
  }),
);
const parts = [
  Uint32Array.of(buildings.length, allRings.length, deltas.length / 2),
  anchors,
  deltas,
  Uint16Array.from(buildings.map(({ top }) => Math.round(top * 10))),
  Uint16Array.from(allRings.map((ring) => ring.length)),
  Uint8Array.from(buildings.map(({ rings }) => rings.length)),
];
await writeFile(
  new URL('public/data/daegu-buildings.bin', root),
  Buffer.concat(parts.map(({ buffer, byteOffset, byteLength }) => Buffer.from(buffer, byteOffset, byteLength))),
);
console.log(`건물 ${buildings.length}채 (도로명주소 ${main.length} + 추가 ${extra.length}), 점 ${deltas.length / 2}개`, counts);
