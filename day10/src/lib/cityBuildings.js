import { ShapeUtils, Vector2 } from 'three';
import { toCity } from './cityView.js';
import { TILE_SIZE } from './cityTerrain.js';

// 건물을 크기순으로 나누는 기준(m). 멀리서는 작은 건물을 그리지 않는다.
export const SIZE_STEPS = [48, 24, 12, 6, 3, 0];

// scripts/build-daegu-buildings.mjs가 만든 파일을 읽는다. 건물마다 visit(높이, 고리들의 경위도)를 부른다.
function readBuildings(buffer, visit) {
  const [buildingCount, ringCount, pointCount] = new Uint32Array(buffer, 0, 3);
  let offset = 12;
  const take = (Type, length) => {
    const array = new Type(buffer, offset, length);
    offset += array.byteLength;
    return array;
  };
  const anchors = take(Int32Array, buildingCount * 2); // 첫 점의 경위도(1e-6도)
  const deltas = take(Int16Array, pointCount * 2); // 첫 점에서 떨어진 정도(1e-6도)
  const heights = take(Uint16Array, buildingCount); // 0.1m
  const ringSizes = take(Uint16Array, ringCount);
  const ringsPerBuilding = take(Uint8Array, buildingCount);
  let ring = 0;
  let point = 0;
  for (let i = 0; i < buildingCount; i++) {
    const rings = [];
    for (let r = 0; r < ringsPerBuilding[i]; r++) {
      rings.push(
        Array.from({ length: ringSizes[ring++] }, () => {
          const lonLat = [
            (anchors[i * 2] + deltas[point * 2]) / 1e6,
            (anchors[i * 2 + 1] + deltas[point * 2 + 1]) / 1e6,
          ];
          point++;
          return lonLat;
        }),
      );
    }
    visit(heights[i] / 10, rings);
  }
}

const areaOf = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      return sum + x * ny - nx * y;
    }, 0) / 2,
  );

// 건물 하나(기둥 모양)를 덧붙인다. 윗면과 옆면이 점을 함께 쓰고, 면의 방향은 그릴 때 계산한다(flatShading).
function addBuilding({ positions, index }, { rings, height }, ground) {
  const base = positions.length / 3;
  const elevations = rings[0].map(([x, y]) => ground(x, y));
  const top = elevations.reduce((sum, h) => sum + h, 0) / elevations.length + height;
  const bottom = Math.min(...elevations) - 5; // 비탈에서 바닥이 뜨지 않게 땅속까지 내린다.
  const vectors = rings.map((ring) => ring.map(([x, y]) => new Vector2(x, y)));
  let start = base;
  for (const ring of rings) {
    ring.forEach(([x, y], i) => {
      positions.push(x, y, bottom, x, y, top);
      const a = start + i * 2;
      const b = start + ((i + 1) % ring.length) * 2;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    });
    start += ring.length * 2;
  }
  const [contour, ...holes] = vectors;
  for (const face of ShapeUtils.triangulateShape(contour, holes)) index.push(...face.map((i) => base + i * 2 + 1));
}

// 구마다 밝기를 따로 바꾸고 화면 밖은 그리지 않도록, 건물을 구와 지형 타일별로 나눠 합친다.
// groups: [{ key, district, count, positions, index, steps }]. steps[i]: SIZE_STEPS[i]보다 큰 건물까지의 index 길이
// places: 구 이름 → 건물 위치 목록
export function computeBuildings(buffer, ground, region) {
  const groups = new Map();
  const places = new Map();
  readBuildings(buffer, (height, lonLats) => {
    const rings = lonLats.map((ring) => ring.map(toCity));
    const mean = (axis) => rings[0].reduce((sum, p) => sum + p[axis], 0) / rings[0].length;
    const [x, y] = [mean(0), mean(1)];
    const district = region.districtAt(x, y);
    if (!district) return;
    const key = `${district}/${Math.floor(x / TILE_SIZE)},${Math.floor(y / TILE_SIZE)}`;
    if (!groups.has(key)) groups.set(key, { key, district, buildings: [] });
    groups.get(key).buildings.push({ rings, height, size: Math.max(height, Math.sqrt(areaOf(rings[0]))) });
    if (!places.has(district)) places.set(district, []);
    places.get(district).push([x, y]);
  });
  return {
    places,
    groups: [...groups.values()].map(({ key, district, buildings }) => {
      buildings.sort((a, b) => b.size - a.size);
      const mesh = { positions: [], index: [] };
      const steps = SIZE_STEPS.map(() => 0);
      for (const building of buildings) {
        addBuilding(mesh, building, ground);
        SIZE_STEPS.forEach((step, i) => {
          if (building.size >= step) steps[i] = mesh.index.length;
        });
      }
      return {
        key,
        district,
        count: buildings.length,
        positions: new Float32Array(mesh.positions),
        index: new Uint32Array(mesh.index),
        steps,
      };
    }),
  };
}
