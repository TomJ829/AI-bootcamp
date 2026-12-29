// 대구 전체의 지형과 건물을 계산하는 별도 스레드. 계산하는 동안에도 화면이 끊기지 않는다.
// 결과를 한 번 보내고 끝난다: { elevations, terrain, buildings, centers } | { error }
import { computeBuildings } from './cityBuildings.js';
import { createRegion } from './cityRegion.js';
import { computeTerrain } from './cityTerrain.js';
import { createGround, loadElevations } from './ground.js';

const BLOCK = 500; // m. 건물이 가장 많이 모인 곳을 찾는 격자 간격

// 건물이 가장 많이 모인 곳. 구의 한가운데는 산인 경우가 많아, 구를 가까이 볼 때는 시가지를 비춘다.
function busiestPlace(points) {
  const counts = new Map();
  for (const [x, y] of points) {
    const column = Math.floor(x / BLOCK);
    const row = Math.floor(y / BLOCK);
    for (let c = column - 1; c <= column + 1; c++) {
      for (let r = row - 1; r <= row + 1; r++) counts.set(`${c},${r}`, (counts.get(`${c},${r}`) ?? 0) + 1);
    }
  }
  const [best] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
  return best.split(',').map((index) => (Number(index) + 0.5) * BLOCK);
}

async function load(url, type) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
  return response[type]();
}

async function start() {
  const [elevations, districtMap, buildingFile] = await Promise.all([
    loadElevations(),
    load('/data/daegu-districts.geojson', 'json'),
    load('/data/daegu-buildings.bin', 'arrayBuffer'),
  ]);
  const ground = createGround(elevations);
  const region = createRegion(districtMap);
  const terrain = computeTerrain(region, ground);
  const { groups, places } = computeBuildings(buildingFile, ground, region);
  const centers = Object.fromEntries([...places].map(([name, points]) => [name, busiestPlace(points)]));
  // 큰 배열은 복사하지 않고 넘겨준다.
  const buffers = [
    elevations.elevations,
    ...Object.values(terrain.vertices),
    ...terrain.tiles.map(({ index }) => index),
    ...terrain.covers,
    terrain.skirt,
    ...groups.flatMap(({ positions, index }) => [positions, index]),
  ].map((array) => array.buffer);
  self.postMessage({ elevations, terrain, buildings: groups, centers }, buffers);
}

start().catch((error) => self.postMessage({ error: error.message }));
