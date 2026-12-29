import { densify } from './cityView.js';

const BORDER_HEIGHT = 6; // m
const CLOSE_UP = [1000, 2500]; // 가장 작은 구와 가장 큰 구를 볼 때의 카메라 거리(m)

// [{ name, center, distance, borders, cover }]. covers: 구 순서대로의 덮개 모양, centers: 구 이름 → 시가지 위치
export function createDistricts(region, ground, covers, centers) {
  const sizes = region.districts.map(({ area }) => Math.sqrt(area));
  const smallest = Math.min(...sizes);
  const largest = Math.max(...sizes);
  return region.districts.map(({ name, rings }, i) => ({
    name,
    center: centers[name],
    distance: CLOSE_UP[0] + ((sizes[i] - smallest) / (largest - smallest)) * (CLOSE_UP[1] - CLOSE_UP[0]),
    borders: rings.map((ring) => densify(ring).map(([x, y]) => [x, y, ground(x, y) + BORDER_HEIGHT])),
    cover: covers[i],
  }));
}
