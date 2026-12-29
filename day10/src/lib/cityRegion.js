import { toCity } from './cityView.js';

export const CELL = 50; // m. 지형 격자의 간격

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const inRings = (x, y, rings) => rings.reduce((inside, ring) => inside !== inRing(x, y, ring), false);

const ringsOf = ({ type, coordinates }) => (type === 'Polygon' ? coordinates : coordinates.flat());

// 경위도가 속한 대구의 구 이름. 대구가 아니면 null
export const districtOfLonLat = ({ features }, [lon, lat]) =>
  features.find(({ geometry }) => inRings(lon, lat, ringsOf(geometry)))?.properties.name ?? null;

function toShape({ properties, geometry }) {
  const rings = ringsOf(geometry).map((ring) => ring.map(toCity));
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
  for (const [x, y] of rings.flat()) {
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.bottom = Math.min(box.bottom, y);
    box.top = Math.max(box.top, y);
  }
  return { name: properties.name, rings, ...box };
}

function closestOnSegment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return [ax + dx * t, ay + dy * t];
}

// 대구시 행정구역을 격자로 나눈 것. 칸마다 어느 구에 속하는지(0 = 대구 밖, n = n번째 구)를 적어 둔다.
export function createRegion({ features }) {
  const shapes = features.map(toShape);
  const column0 = Math.floor(Math.min(...shapes.map((s) => s.left)) / CELL) - 1;
  const row0 = Math.floor(Math.min(...shapes.map((s) => s.bottom)) / CELL) - 1;
  const columns = Math.ceil(Math.max(...shapes.map((s) => s.right)) / CELL) + 1 - column0;
  const rows = Math.ceil(Math.max(...shapes.map((s) => s.top)) / CELL) + 1 - row0;
  const labels = new Uint8Array(columns * rows);
  const areas = shapes.map(() => 0); // 칸 수

  shapes.forEach(({ rings }, index) => {
    // 가로줄마다 경계와 만나는 점을 모아, 그 사이의 칸을 채운다.
    const crossings = Array.from({ length: rows }, () => []);
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [[ax, ay], [bx, by]] = ring[i - 1][1] < ring[i][1] ? [ring[i - 1], ring[i]] : [ring[i], ring[i - 1]];
        const last = Math.ceil(by / CELL - 0.5) - row0;
        for (let row = Math.ceil(ay / CELL - 0.5) - row0; row < last; row++) {
          const y = (row + row0 + 0.5) * CELL;
          crossings[row].push(ax + ((bx - ax) * (y - ay)) / (by - ay));
        }
      }
    }
    crossings.forEach((xs, row) => {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const end = Math.ceil(xs[i + 1] / CELL - 0.5) - column0;
        for (let column = Math.ceil(xs[i] / CELL - 0.5) - column0; column < end; column++) {
          labels[row * columns + column] = index + 1;
          areas[index]++;
        }
      }
    });
  });

  const labelAt = (column, row) =>
    column >= 0 && column < columns && row >= 0 && row < rows ? labels[row * columns + column] : 0;

  return {
    districts: shapes.map(({ name, rings }, i) => ({ name, rings, area: areas[i] * CELL * CELL })),
    grid: { column0, row0, columns, rows, labelAt },
    // 대구 안인지(격자 한 칸의 정밀도로 빠르게)
    contains: (x, y) => labelAt(Math.floor(x / CELL) - column0, Math.floor(y / CELL) - row0) > 0,
    // 구 이름(정확한 경계 기준). 대구가 아니면 null
    districtAt: (x, y) =>
      shapes.find((s) => x > s.left && x < s.right && y > s.bottom && y < s.top && inRings(x, y, s.rings))?.name ?? null,
    // 경계선 위에서 가장 가까운 점
    closestEdge(x, y) {
      let best = null;
      let bestDistance = Infinity;
      for (const { rings } of shapes) {
        for (const ring of rings) {
          for (let i = 1; i < ring.length; i++) {
            const point = closestOnSegment(x, y, ring[i - 1], ring[i]);
            const distance = Math.hypot(point[0] - x, point[1] - y);
            if (distance < bestDistance) [best, bestDistance] = [point, distance];
          }
        }
      }
      return best;
    },
    // 가까운 경계선으로 옮겨야 할 격자점들을 한꺼번에 처리한다. isBorder(열, 행)인 점마다 move(열, 행, x, y)를 부른다.
    snapToEdges(isBorder, move) {
      const nearest = new Map(); // 격자점 → { distance, point }
      const reach = CELL; // 경계는 격자점에서 이보다 멀지 않다.
      for (const { rings } of shapes) {
        for (const ring of rings) {
          for (let i = 1; i < ring.length; i++) {
            const [a, b] = [ring[i - 1], ring[i]];
            const c1 = Math.floor((Math.max(a[0], b[0]) + reach) / CELL) - column0;
            const r1 = Math.floor((Math.max(a[1], b[1]) + reach) / CELL) - row0;
            for (let r = Math.ceil((Math.min(a[1], b[1]) - reach) / CELL) - row0; r <= r1; r++) {
              for (let c = Math.ceil((Math.min(a[0], b[0]) - reach) / CELL) - column0; c <= c1; c++) {
                if (!isBorder(c, r)) continue;
                const x = (c + column0) * CELL;
                const y = (r + row0) * CELL;
                const point = closestOnSegment(x, y, a, b);
                const distance = Math.hypot(point[0] - x, point[1] - y);
                const key = r * (columns + 1) + c;
                if (distance < (nearest.get(key)?.distance ?? reach)) nearest.set(key, { distance, point, c, r });
              }
            }
          }
        }
      }
      for (const { point, c, r } of nearest.values()) move(c, r, ...point);
    },
  };
}
