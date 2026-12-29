import { MathUtils } from 'three';

// 한 바퀴 도는 데 걸리는 시간(초). 실제 비율이 아니라 눈으로 확인할 수 있게 맞춘 값이다.
const EARTH_SPIN = 40;
const MOON_ORBIT = 60;
const SUN_SPIN = 50;
const EARTH_ORBIT = 240;

const FULL_SPEED_ALTITUDE = 2.9; // 이보다 가까이 확대하면 자전이 화면에서 너무 빨라 보이지 않게 늦춘다.
const TURN = Math.PI * 2;

export const createMotion = () => ({
  earthSpin: 0,
  moonOrbit: MathUtils.degToRad(190), // 첫 화면에서 지구 오른쪽에 보이는 자리
  sunSpin: 0,
  earthOrbit: 0,
  spaceAngle: 0, // 지구 기준으로 좌표계를 다시 맞춘 만큼 달 궤도와 별을 돌려 두는 각도
  spinSpeed: 1,
  held: false, // 드래그 중
});

export function advanceMotion(motion, delta, altitude, spinning) {
  const target = spinning && !motion.held ? 1 : 0;
  motion.spinSpeed = spinning ? MathUtils.damp(motion.spinSpeed, target, 5, delta) : 0;
  motion.earthSpin +=
    (delta * TURN * motion.spinSpeed * MathUtils.clamp(altitude / FULL_SPEED_ALTITUDE, 0, 1)) / EARTH_SPIN;
  motion.moonOrbit += (delta * TURN) / MOON_ORBIT;
  motion.sunSpin += (delta * TURN) / SUN_SPIN;
  motion.earthOrbit += (delta * TURN) / EARTH_ORBIT;
}

// 자전한 만큼 카메라·달·별을 거꾸로 돌려 지구의 회전각을 0으로 되돌린다.
// 화면은 그대로이면서, 한반도 모형과 비행 경로를 고정된 좌표로 계산할 수 있게 된다.
export function alignToEarth(motion, camera) {
  camera.position.applyAxisAngle(camera.up, -motion.earthSpin);
  camera.rotateOnWorldAxis(camera.up, -motion.earthSpin);
  motion.spaceAngle -= motion.earthSpin;
  motion.earthSpin = 0;
}
