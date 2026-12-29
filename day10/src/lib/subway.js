import { densify, toCity } from './cityView.js';

const HEIGHT = { 1: 3, 2: 3, 3: 12 }; // 땅에서 띄우는 높이(m). 3호선은 고가 모노레일이다.

// 대구 안에 있는 구간만 남긴다. 시 경계를 여러 번 드나들면 구간도 여러 개가 된다.
function clip(points, region) {
  const sections = [];
  let section = null;
  for (const point of densify(points)) {
    if (!region.contains(...point)) {
      section = null;
      continue;
    }
    if (!section) sections.push((section = []));
    section.push(point);
  }
  return sections.filter((s) => s.length > 1);
}

// 도시 좌표(m)로 바꾼 노선 구간과, 지형 안에 있는 역
export function createSubway({ features }, ground, region) {
  const place = ([x, y], line) => [x, y, ground(x, y) + HEIGHT[line]];
  const colors = {};
  const sections = [];
  const stations = [];
  for (const { properties, geometry } of features) {
    if (properties.kind === 'line') {
      const { line, color } = properties;
      colors[line] = color;
      for (const section of clip(geometry.coordinates.map(toCity), region)) {
        sections.push({ line, color, points: section.map((point) => place(point, line)) });
      }
    } else {
      const stops = geometry.coordinates.map(toCity);
      if (!stops.every((stop) => region.contains(...stop))) continue;
      const { name, lines } = properties;
      stations.push({ name, lines, stops: stops.map((stop, i) => place(stop, lines[i])) });
    }
  }
  stations.sort((a, b) => b.lines.length - a.lines.length); // 이름표가 겹치면 환승역을 먼저 보여 준다.
  return { colors, sections, stations };
}
