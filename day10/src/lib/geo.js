import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three';

const RAD = Math.PI / 180;

// SphereGeometry의 기본 UV(사진 왼쪽 끝 = 경도 -180°)와 일치하는 좌표 변환
export function lonLatToVector3(lon, lat, radius = 1) {
  const cosLat = Math.cos(lat * RAD);
  return new Vector3(
    radius * cosLat * Math.cos(lon * RAD),
    radius * Math.sin(lat * RAD),
    -radius * cosLat * Math.sin(lon * RAD),
  );
}

// 가장 긴 변을 반복해서 반으로 나눈다. 이웃 삼각형도 같은 중점에서 나뉘므로 틈이 생기지 않는다.
function subdivide(triangle, maxEdge, out) {
  const stack = [triangle];
  while (stack.length) {
    const t = stack.pop();
    let longest = 0;
    let edge = 0;
    for (let i = 0; i < 3; i++) {
      const p = t[i];
      const q = t[(i + 1) % 3];
      const length = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (length > longest) {
        longest = length;
        edge = i;
      }
    }
    if (longest <= maxEdge) {
      out.push(...t);
      continue;
    }
    const a = t[edge];
    const b = t[(edge + 1) % 3];
    const c = t[(edge + 2) % 3];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    stack.push([a, mid, c], [mid, b, c]);
  }
}

// GeoJSON [경도, 위도] 폴리곤을 구 표면에 밀착된 면으로 변환한다.
export function createSurfaceGeometry(geojson, radius, maxEdgeDegrees = 0.5) {
  const points = [];
  for (const { geometry } of geojson.features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const rings of polygons) {
      // GeoJSON 링은 첫 점과 끝 점이 같으므로 끝 점을 뺀다.
      const [outer, ...holes] = rings.map((ring) => ring.slice(0, -1).map(([x, y]) => new Vector2(x, y)));
      const vertices = [outer, ...holes].flat();
      for (const face of ShapeUtils.triangulateShape(outer, holes)) {
        const triangle = face.map((i) => [vertices[i].x, vertices[i].y]);
        const [a, b, c] = triangle;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        subdivide(area < 0 ? [a, c, b] : triangle, maxEdgeDegrees, points);
      }
    }
  }
  const positions = points.flatMap(([lon, lat]) => lonLatToVector3(lon, lat, radius).toArray());
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
}
