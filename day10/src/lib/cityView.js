import { Matrix4, Vector3 } from 'three';
import { koreaQuaternion, platePosition, project, THICKNESS, unproject } from './koreaView.js';

export const CITY_CENTER = [128.588, 35.843];
// 도시 전체 화면의 카메라 거리와 휠로 물러날 수 있는 한계(m)
export const CITY_OVERVIEW = { distance: 10000, maxDistance: 80000 };
export const CCTV_OVERVIEW = { distance: 20000, maxDistance: 80000 };
export const GROUND_COLOR = '#59606e';
export const METER = 1 / 6371000; // 지구 반지름 = 1인 장면에서 1m의 길이

const [centerX, centerY] = project(CITY_CENTER);
export const cityOffset = new Vector3(centerX, centerY, THICKNESS); // 한반도 판 위에서 도시 중심의 자리

// 도시 좌표계(m): 원점 = 대구 중심, x = 동쪽, y = 북쪽, z = 해발 고도
export const toCity = (lonLat) => {
  const [x, y] = project(lonLat);
  return [(x - centerX) / METER, (y - centerY) / METER];
};

export const toLonLat = (x, y) => unproject([x * METER + centerX, y * METER + centerY]);

const cityMatrix = new Matrix4()
  .makeRotationFromQuaternion(koreaQuaternion)
  .setPosition(platePosition)
  .multiply(new Matrix4().makeTranslation(cityOffset))
  .multiply(new Matrix4().makeScale(METER, METER, METER));
const cityMatrixInverse = cityMatrix.clone().invert();

export const cityToWorld = (vector) => vector.applyMatrix4(cityMatrix);
export const worldToCity = (vector) => vector.applyMatrix4(cityMatrixInverse);

const STEP = 40; // m. 땅의 굴곡을 따라가도록 선을 나누는 간격

// 선(도시 좌표)에 점을 촘촘히 더한다.
export function densify(points) {
  const result = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / STEP);
    for (let s = 1; s <= steps; s++) result.push([ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps]);
  }
  return result;
}
