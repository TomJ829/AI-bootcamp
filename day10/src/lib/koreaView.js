import { MathUtils, Matrix4, Quaternion, Shape, Vector3 } from 'three';
import { lonLatToVector3 } from './geo.js';

export const KOREA_CENTER = [127.8, 35.9];
export const THICKNESS = 0.004;

const TILT = MathUtils.degToRad(25); // 도착 시점에 남쪽에서 비스듬히 내려다보는 각도
const FILL = 0.92; // 화면 절반 대비 모형이 차지하는 비율

// 한반도 중심의 지표면 좌표계: x = 동쪽, y = 북쪽, z = 지구 바깥쪽
export const koreaNormal = lonLatToVector3(...KOREA_CENTER);
const east = new Vector3(0, 1, 0).cross(koreaNormal).normalize();
const north = koreaNormal.clone().cross(east);

export const koreaQuaternion = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(east, north, koreaNormal),
);
export const platePosition = koreaNormal.clone().multiplyScalar(1.0003); // 지구본 표면과 겹치지 않게 살짝 띄운 판의 자리
export const koreaTarget = koreaNormal.clone().multiplyScalar(1 + THICKNESS / 2);

const viewDirection = koreaNormal
  .clone()
  .multiplyScalar(Math.cos(TILT))
  .addScaledVector(north, -Math.sin(TILT));

// 지구 표면 위의 점을 한반도 중심 접평면에 수직으로 내린 좌표. 지구본에서의 위치·크기가 그대로 유지된다.
export function project([lon, lat]) {
  const p = lonLatToVector3(lon, lat);
  return [p.dot(east), p.dot(north)];
}

// project의 반대. 판 위의 x, y → [경도, 위도]
export function unproject([x, y]) {
  const p = new Vector3(x, y, Math.sqrt(1 - x * x - y * y)).applyQuaternion(koreaQuaternion);
  return [MathUtils.radToDeg(Math.atan2(-p.z, p.x)), MathUtils.radToDeg(Math.asin(p.y))];
}

export function provinceShapes(feature) {
  return feature.geometry.coordinates.map((rings) => {
    const [outer, ...holes] = rings.map((ring) => ring.slice(0, -1).map((c) => new Vector3(...project(c), 0)));
    const shape = new Shape(outer);
    shape.holes = holes.map((hole) => new Shape(hole));
    return shape;
  });
}

// 모든 시도 경계의 윗면 윤곽선(선분 목록)
export function borderPositions(geojson, z) {
  const positions = [];
  for (const { geometry } of geojson.features) {
    for (const ring of geometry.coordinates.flat()) {
      const points = ring.map(project);
      for (let i = 1; i < points.length; i++) positions.push(...points[i - 1], z, ...points[i], z);
    }
  }
  return new Float32Array(positions);
}

// 모형 전체가 현재 화면 비율에 꽉 차는 거리
export function koreaFitDistance(geojson, fov, aspect) {
  const tanY = Math.tan(MathUtils.degToRad(fov / 2)) * FILL;
  const tanX = tanY * aspect;
  let distance = 0;
  for (const { geometry } of geojson.features) {
    for (const [x, y] of geometry.coordinates.flat(2).map(project)) {
      const depth = -y * Math.sin(TILT);
      const height = Math.abs(y * Math.cos(TILT));
      distance = Math.max(distance, depth + Math.abs(x) / tanX, depth + height / tanY);
    }
  }
  return distance;
}

export const koreaCameraPosition = (distance) =>
  koreaTarget.clone().addScaledVector(viewDirection, distance);

// 시도의 가장 큰 땅덩어리에서 경계로부터 가장 먼 지점(수치를 적을 자리)과 그 여유 거리
export function labelPoint(feature) {
  const signedArea = (ring) =>
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      return sum + x * ny - nx * y;
    }, 0);
  const polygons = feature.geometry.coordinates.map((rings) => rings.map((ring) => ring.map(project)));
  const rings = polygons.reduce((a, b) => (Math.abs(signedArea(b[0])) > Math.abs(signedArea(a[0])) ? b : a));

  const xs = rings[0].map(([x]) => x);
  const ys = rings[0].map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  const STEPS = 24;
  let best = [(minX + maxX) / 2, (minY + maxY) / 2];
  let bestDistance = 0;
  for (let i = 1; i < STEPS; i++) {
    for (let j = 1; j < STEPS; j++) {
      const x = minX + ((maxX - minX) * i) / STEPS;
      const y = minY + ((maxY - minY) * j) / STEPS;
      let inside = false;
      let distance = Infinity;
      for (const ring of rings) {
        for (let k = 1; k < ring.length; k++) {
          const [ax, ay] = ring[k - 1];
          const [bx, by] = ring[k];
          if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
          const lengthSq = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
          const t = MathUtils.clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSq, 0, 1);
          distance = Math.min(distance, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y));
        }
      }
      if (inside && distance > bestDistance) {
        bestDistance = distance;
        best = [x, y];
      }
    }
  }
  return { x: best[0], y: best[1], clearance: bestDistance };
}
