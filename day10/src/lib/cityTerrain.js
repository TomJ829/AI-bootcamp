import { CELL } from './cityRegion.js';

const TILE_CELLS = 100; // 타일 한 변의 칸 수
export const TILE_SIZE = TILE_CELLS * CELL; // m
export const UV_SCALE = 1e5; // uv 1에 해당하는 거리(m). 타일마다 텍스처의 offset·repeat으로 자기 자리를 찾는다.

// 대구시 전체 지형. 모든 조각이 점(vertices)을 함께 쓰고, 어느 삼각형을 그릴지(index)만 다르다.
// tiles: 바닥 그림을 입힐 정사각형 조각, covers: 구 모양 덮개, skirt: 시 경계를 두르는 옆면의 점
export function computeTerrain({ districts, grid, snapToEdges }, ground) {
  const { column0, row0, columns, rows, labelAt } = grid;
  const stride = columns + 1;

  // 대구에 걸친 칸의 모서리만 점으로 쓴다.
  const vertexOf = new Int32Array(stride * (rows + 1)).fill(-1);
  const corners = []; // 점 번호 → 격자점 번호
  const tileIndices = new Map();
  const coverIndices = districts.map(() => []);
  const walls = []; // [점, 점, …] 둘씩 짝지어 옆면 하나
  const use = (point) => {
    if (vertexOf[point] < 0) vertexOf[point] = corners.push(point) - 1;
    return vertexOf[point];
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const label = labelAt(c, r);
      if (!label) continue;
      const point = r * stride + c;
      const [a, b, d, e] = [use(point), use(point + 1), use(point + stride), use(point + stride + 1)];
      const key = `${Math.floor((c + column0) / TILE_CELLS)},${Math.floor((r + row0) / TILE_CELLS)}`;
      if (!tileIndices.has(key)) tileIndices.set(key, []);
      tileIndices.get(key).push(a, b, e, a, e, d);
      coverIndices[label - 1].push(a, b, e, a, e, d);
      if (!labelAt(c, r - 1)) walls.push(a, b);
      if (!labelAt(c + 1, r)) walls.push(b, e);
      if (!labelAt(c, r + 1)) walls.push(e, d);
      if (!labelAt(c - 1, r)) walls.push(d, a);
    }
  }

  const positions = new Float32Array(corners.length * 3);
  const normals = new Float32Array(corners.length * 3);
  const uvs = new Float32Array(corners.length * 2);
  const place = (vertex, x, y) => {
    positions.set([x, y, ground(x, y)], vertex * 3);
    uvs.set([x / UV_SCALE, y / UV_SCALE], vertex * 2);
  };
  corners.forEach((point, vertex) => {
    const x = ((point % stride) + column0) * CELL;
    const y = (Math.floor(point / stride) + row0) * CELL;
    place(vertex, x, y);
    const dx = ground(x - CELL, y) - ground(x + CELL, y);
    const dy = ground(x, y - CELL) - ground(x, y + CELL);
    const length = Math.hypot(dx, dy, 2 * CELL);
    normals.set([dx / length, dy / length, (2 * CELL) / length], vertex * 3);
  });
  // 경계에 걸친 격자점을 실제 경계선 위로 옮겨, 계단 모양 대신 매끈한 테두리를 만든다.
  snapToEdges(
    (c, r) => {
      const label = labelAt(c, r);
      return label !== labelAt(c - 1, r) || label !== labelAt(c, r - 1) || label !== labelAt(c - 1, r - 1);
    },
    (c, r, x, y) => place(vertexOf[r * stride + c], x, y),
  );

  const skirt = [];
  for (let i = 0; i < walls.length; i += 2) {
    const a = positions.subarray(walls[i] * 3, walls[i] * 3 + 3);
    const b = positions.subarray(walls[i + 1] * 3, walls[i + 1] * 3 + 3);
    skirt.push(...a, a[0], a[1], 0, b[0], b[1], 0, ...a, b[0], b[1], 0, ...b);
  }
  return {
    vertices: { positions, normals, uvs },
    tiles: [...tileIndices].map(([key, index]) => {
      const [column, row] = key.split(',').map(Number);
      return { key, left: column * TILE_SIZE, bottom: row * TILE_SIZE, index: new Uint32Array(index) };
    }),
    covers: coverIndices.map((index) => new Uint32Array(index)),
    skirt: new Float32Array(skirt),
  };
}
