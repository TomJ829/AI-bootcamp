import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { MathUtils, Matrix4, MOUSE, Quaternion, TOUCH, Vector3 } from 'three';
import { cityToWorld, METER, worldToCity } from '../lib/cityView.js';
import {
  koreaCameraPosition, koreaFitDistance, koreaNormal, koreaQuaternion, koreaTarget,
} from '../lib/koreaView.js';
import { alignToEarth } from '../lib/motion.js';

const FLIGHT_SECONDS = 2;
const MIN_DISTANCE = 1.15;
const MAX_DISTANCE = 6;

// 한반도 모형을 둘러볼 수 있는 범위
const MODEL_SWING = MathUtils.degToRad(50); // 좌우
const MODEL_MIN_TILT = MathUtils.degToRad(3);
const MODEL_MAX_TILT = MathUtils.degToRad(65);

const CITY_TILT = MathUtils.degToRad(45);
const CITY_MAX_TILT = MathUtils.degToRad(82);
const CITY_MIN_DISTANCE = 150; // m
const CAMERA_CLEARANCE = 30; // 카메라가 땅에서 떨어져 있어야 하는 최소 높이(m)

const mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
const cityMouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
const cityTouches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
const ORIGIN = new Vector3();
const Y_UP = new Vector3(0, 1, 0);
const IDENTITY = new Quaternion();

// 처음과 끝은 천천히, 중간은 빠르게
const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const matrix = new Matrix4();
const lookRotation = (position, target) =>
  new Quaternion().setFromRotationMatrix(matrix.lookAt(position, target, Y_UP));

// OrbitControls가 up 벡터를 기준으로 계산하는 방위각
function azimuthOf(position) {
  const offset = position.clone().sub(koreaTarget);
  offset.applyQuaternion(new Quaternion().setFromUnitVectors(koreaNormal, Y_UP));
  return Math.atan2(offset.x, offset.z);
}
const MODEL_AZIMUTH = azimuthOf(koreaCameraPosition(1));

// 지구본 ↔ 한반도 비행. 진행도 t(0~1)에 맞춰 카메라를 옮기는 함수를 돌려준다.
function createGlobeFlight(camera, startTarget, endTarget, endPosition) {
  const start = camera.position.clone();
  const startDirection = start.clone().normalize();
  const turn = new Quaternion().setFromUnitVectors(startDirection, endPosition.clone().normalize());
  // 출발 시점의 화면 기울기. 비행하는 동안 서서히 0으로 풀어 준다.
  const roll = lookRotation(start, startTarget).invert().multiply(camera.quaternion);
  const startAltitude = start.length() - 1;
  const endAltitude = endPosition.length() - 1;

  // 지구를 뚫지 않도록 방향은 구면을 따라, 고도는 일정한 비율로 변하게 한다.
  return (t) => {
    const altitude = startAltitude * (endAltitude / startAltitude) ** t;
    camera.position
      .copy(startDirection)
      .applyQuaternion(IDENTITY.clone().slerp(turn, t))
      .multiplyScalar(1 + altitude);
    const target = startTarget.clone().lerp(endTarget, t);
    camera.quaternion.copy(lookRotation(camera.position, target)).multiply(roll.clone().slerp(IDENTITY, t));
  };
}

const koreaQuaternionInverse = koreaQuaternion.clone().invert();

// 한반도 판을 기준으로 본 카메라의 거리·기울기(0 = 수직)·방위각(0 = 남쪽)
function toPlateAngles(offset) {
  const distance = offset.length();
  const { x, y, z } = offset.clone().applyQuaternion(koreaQuaternionInverse);
  return { distance, tilt: Math.acos(MathUtils.clamp(z / distance, -1, 1)), azimuth: Math.atan2(x, -y) };
}

const fromPlateAngles = ({ distance, tilt, azimuth }) =>
  new Vector3(Math.sin(tilt) * Math.sin(azimuth), -Math.sin(tilt) * Math.cos(azimuth), Math.cos(tilt))
    .multiplyScalar(distance)
    .applyQuaternion(koreaQuaternion);

// 한반도 ↔ 도시 비행. 거리가 수십 배 바뀌므로 일정한 비율로 확대하고, 목적지가 화면에서 고르게 다가오도록
// 바라보는 점은 남은 거리에 비례해 옮긴다. 지금 바라보는 점은 lookAt에 적어, 비행 도중에도 다른 비행으로 이어질 수 있게 한다.
function createPlateFlight(camera, startTarget, endTarget, end, lookAt) {
  const start = toPlateAngles(camera.position.clone().sub(startTarget));
  const from = startTarget.clone();
  const to = endTarget.clone();
  const zooms = Math.abs(Math.log(end.distance / start.distance)) > 0.01;
  return (t) => {
    const distance = start.distance * (end.distance / start.distance) ** t;
    const travelled = t === 1 || !zooms ? t : (distance - start.distance) / (end.distance - start.distance);
    const target = from.clone().lerp(to, travelled);
    const offset = fromPlateAngles({
      distance,
      tilt: MathUtils.lerp(start.tilt, end.tilt, t),
      azimuth: MathUtils.lerp(start.azimuth, end.azimuth, t),
    });
    camera.up.copy(koreaNormal);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    lookAt.copy(target);
  };
}

const local = new Vector3();
const shift = new Vector3();

// 바라보는 점을 대구 안에 두고 땅 높이를 따라가게 하며, 카메라가 땅속으로 들어가지 않게 한다.
function constrainToCity(camera, target, { region, heightAt }, delta) {
  worldToCity(local.copy(target));
  const [x, y] = region.contains(local.x, local.y) ? [local.x, local.y] : region.closestEdge(local.x, local.y);
  const z = MathUtils.damp(local.z, heightAt(x, y), 6, delta);
  shift.copy(target);
  target.copy(cityToWorld(local.set(x, y, z)));
  camera.position.add(target).sub(shift);

  keepAboveGround(camera, target, heightAt);
}

function keepAboveGround(camera, target, heightAt) {
  worldToCity(local.copy(camera.position));
  const lowest = heightAt(local.x, local.y) + CAMERA_CLEARANCE;
  if (local.z < lowest) {
    local.z = lowest;
    camera.position.copy(cityToWorld(local));
    camera.lookAt(target);
  }
}

// overview: 도시 전체 화면의 카메라 거리와 휠로 물러날 수 있는 한계(m) { distance, maxDistance }
// district: 가까이 볼 구 { center: [x, y], distance } | undefined
export default function CameraRig({
  mode, provinces, city, overview, district, progress, cityProgress, motion, homePosition, onArrive,
}) {
  const get = useThree((state) => state.get);
  const controls = useRef();
  const flight = useRef(null); // { elapsed, move, report, up, next }
  const fitDistance = useRef(0.2);
  const cityTarget = useRef(new Vector3());

  useEffect(() => {
    const { camera, size } = get();
    // 도시 안의 점(x, y)을 남쪽에서 45도로 내려다보는 자리로 간다.
    const flyInCity = ([x, y], distance, next, report = () => {}) => {
      const target = cityToWorld(new Vector3(x, y, city?.heightAt(x, y) ?? 0));
      const from = mode === 'toCity' ? koreaTarget : cityTarget.current;
      const end = { distance: distance * METER, tilt: CITY_TILT, azimuth: 0 };
      flight.current = {
        elapsed: 0,
        move: createPlateFlight(camera, from, target, end, cityTarget.current),
        report,
        heightAt: mode === 'toCity' ? null : city?.heightAt,
        up: koreaNormal,
        next,
      };
    };
    const fit = () => koreaFitDistance(provinces, camera.fov, size.width / size.height);

    if (mode === 'toKorea') {
      alignToEarth(motion.current, camera);
      fitDistance.current = fit();
      flight.current = {
        elapsed: 0,
        move: createGlobeFlight(camera, ORIGIN, koreaTarget, koreaCameraPosition(fitDistance.current)),
        report: (t) => (progress.current = t),
        up: koreaNormal,
        next: 'korea',
      };
    } else if (mode === 'toGlobe') {
      flight.current = {
        elapsed: 0,
        move: createGlobeFlight(camera, koreaTarget, ORIGIN, homePosition),
        report: (t) => (progress.current = 1 - t),
        up: Y_UP,
        next: 'globe',
      };
    } else if (mode === 'toCity') {
      flyInCity([0, 0], overview.distance, 'city', (t) => (cityProgress.current = t));
    } else if (mode === 'toDistrict') {
      flyInCity(district.center, district.distance, 'district');
    } else if (mode === 'toOverview') {
      flyInCity([0, 0], overview.distance, 'city');
    } else if (mode === 'leaveCity') {
      fitDistance.current = fit();
      flight.current = {
        elapsed: 0,
        move: createPlateFlight(
          camera,
          cityTarget.current,
          koreaTarget,
          toPlateAngles(koreaCameraPosition(fitDistance.current).sub(koreaTarget)),
          cityTarget.current,
        ),
        report: (t) => (cityProgress.current = 1 - t),
        up: koreaNormal,
        next: 'korea',
      };
    }
    // 비행은 화면 전환이 시작될 때 한 번만 만든다. 도중에 데이터가 도착해도 다시 출발하지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, overview]);

  const exploringCity = mode === 'city' || mode === 'district';

  useFrame(({ camera }, delta) => {
    const f = flight.current;
    if (f) {
      f.elapsed += Math.min(delta, 0.1);
      const t = easeInOut(Math.min(1, f.elapsed / FLIGHT_SECONDS));
      f.move(t);
      if (f.heightAt) keepAboveGround(camera, cityTarget.current, f.heightAt);
      f.report(t);
      if (t === 1) {
        flight.current = null;
        camera.up.copy(f.up);
        onArrive(f.next);
      }
    } else if (mode === 'globe' && controls.current) {
      const distance = camera.position.length();
      const altitude = distance - 1;
      // 화면 중앙의 지표면이 커서를 따라오는 속도. 확대할수록(고도가 낮을수록) 느려진다.
      controls.current.rotateSpeed = (altitude * Math.tan(MathUtils.degToRad(camera.fov / 2))) / Math.PI;
      // 휠 한 칸마다 고도가 일정 비율로 변하게 해서 지표면 근처에서 급격히 확대되지 않게 한다.
      controls.current.zoomSpeed = (2.5 * altitude) / distance;
    } else if (exploringCity && controls.current) {
      if (city) constrainToCity(camera, controls.current.target, city, Math.min(delta, 0.1));
      cityTarget.current.copy(controls.current.target);
    }
  });

  return (
    <>
      {mode === 'globe' && (
        <OrbitControls
          key="globe"
          ref={controls}
          onStart={() => (motion.current.held = true)}
          onEnd={() => (motion.current.held = false)}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          minDistance={MIN_DISTANCE}
          maxDistance={MAX_DISTANCE}
          mouseButtons={mouseButtons}
        />
      )}
      {mode === 'korea' && (
        <OrbitControls
          key="korea"
          target={koreaTarget}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.4}
          minDistance={fitDistance.current * 0.3}
          maxDistance={fitDistance.current * 2}
          minPolarAngle={MODEL_MIN_TILT}
          maxPolarAngle={MODEL_MAX_TILT}
          minAzimuthAngle={MODEL_AZIMUTH - MODEL_SWING}
          maxAzimuthAngle={MODEL_AZIMUTH + MODEL_SWING}
          mouseButtons={mouseButtons}
        />
      )}
      {exploringCity && (
        <OrbitControls
          key="city"
          ref={controls}
          target={cityTarget.current}
          screenSpacePanning={false}
          zoomToCursor
          enableDamping
          dampingFactor={0.12}
          rotateSpeed={0.5}
          minDistance={CITY_MIN_DISTANCE * METER}
          maxDistance={overview.maxDistance * METER}
          maxPolarAngle={CITY_MAX_TILT}
          mouseButtons={cityMouseButtons}
          touches={cityTouches}
        />
      )}
    </>
  );
}
