import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, DataTexture, MathUtils, SRGBColorSpace, Vector3 } from 'three';
import { SIZE_STEPS } from '../lib/cityBuildings.js';
import { createTileTextures } from '../lib/cityMap.js';
import { CITY_OVERVIEW, cityOffset, GROUND_COLOR, METER, worldToCity } from '../lib/cityView.js';
import { koreaQuaternion, platePosition } from '../lib/koreaView.js';
import { CLICK_TOLERANCE, trackDrag } from '../lib/pointer.js';

// 조명을 받은 면이 지정한 색으로 보이도록 밝기를 맞춘 값
const GROUND_TINT = new Color(1, 1, 1).multiplyScalar(1 / 1.7);
const SKIRT_COLOR = new Color(GROUND_COLOR).multiplyScalar(1 / 1.7);
const BUILDING_COLOR = new Color('#c3c7cf').multiplyScalar(1 / 1.7);

// 바닥 그림이 준비되기 전까지 쓰는 단색 그림
const { r, g, b } = new Color(GROUND_COLOR).convertLinearToSRGB();
const blank = new DataTexture(new Uint8Array([r * 255, g * 255, b * 255, 255]), 1, 1);
blank.colorSpace = SRGBColorSpace;
blank.needsUpdate = true;

const cameraInCity = new Vector3();
// 도시에 도착했을 때의 카메라 위치(남쪽에서 45도). 들어가기 전에 이 자리에서 보일 바닥 그림을 준비한다.
const ARRIVAL = new Vector3(0, -CITY_OVERVIEW.distance / Math.SQRT2, CITY_OVERVIEW.distance / Math.SQRT2);
const WARM_UP_PER_FRAME = 2;
const SMALLEST_VISIBLE = 0.0006; // 거리에 이 값을 곱한 것보다 작은 건물은 1px도 되지 않아 그리지 않는다.

// brightness: 구별 건물 밝기 ref. onDistrictClick이 있을 때만 구를 클릭할 수 있다.
export default function City({ city, progress, brightness, onDistrictClick }) {
  const group = useRef();
  const terrain = useRef();
  const buildings = useRef();
  const dragged = useRef(0);
  const textures = useRef(null);
  const warmUp = useRef({ next: 0, done: false });
  const gl = useThree((state) => state.gl);
  const meshes = useMemo(() => new Map(), []); // 타일 key → 메시

  useEffect(() => {
    textures.current = createTileTextures(gl, city.tiles, city.paintMap, ({ key }, texture) => {
      meshes.get(key).material.map = texture;
    });
    return () => {
      for (const { material } of meshes.values()) material.map = blank;
      textures.current.dispose();
    };
  }, [city, gl, meshes]);

  useFrame(({ camera }) => {
    const opacity = MathUtils.smoothstep(progress.current, 0, 0.4);
    textures.current?.update(opacity > 0 ? worldToCity(cameraInCity.copy(camera.position)) : ARRIVAL);
    // 처음 그리는 메시는 그래픽 메모리로 옮기느라 느리다. 도시로 날아가기 전에 투명하게 몇 개씩 미리 그려 둔다.
    if (!warmUp.current.done) {
      const all = [...terrain.current.children, ...buildings.current.children];
      const { next } = warmUp.current;
      warmUp.current = { next: next + WARM_UP_PER_FRAME, done: opacity > 0 || next >= all.length };
      all.forEach((mesh, i) => {
        const warming = i >= next && i < next + WARM_UP_PER_FRAME;
        mesh.visible = warmUp.current.done || warming;
        mesh.frustumCulled = !mesh.visible || warmUp.current.done;
        mesh.material.opacity = 0;
        mesh.material.transparent = true;
      });
      group.current.visible = !warmUp.current.done;
      if (!warmUp.current.done) return;
    }
    group.current.visible = opacity > 0;
    if (!opacity) return;
    const fade = (material) => {
      material.opacity = opacity;
      material.transparent = opacity < 1;
    };
    for (const { material } of terrain.current.children) fade(material);
    for (const { geometry, material, userData } of buildings.current.children) {
      fade(material);
      const { center, radius } = geometry.boundingSphere;
      const smallest = Math.max(0, center.distanceTo(cameraInCity) - radius) * SMALLEST_VISIBLE;
      geometry.setDrawRange(0, userData.steps[SIZE_STEPS.findIndex((step) => step <= smallest)]);
      material.color.copy(BUILDING_COLOR).multiplyScalar(brightness.current[userData.district] ?? 1);
    }
  });

  const handlers = onDistrictClick && {
    onPointerDown: (event) => trackDrag(event.nativeEvent, dragged),
    onClick: (event) => {
      if (event.intersections.some(({ object }) => object.userData.cctv)) return; // 땅보다 CCTV 아이콘이 먼저다.
      event.stopPropagation(); // 뒤에 가려진 땅은 무시한다.
      if (dragged.current > CLICK_TOLERANCE) return;
      const { x, y } = worldToCity(event.point.clone());
      const name = city.region.districtAt(x, y);
      if (name) onDistrictClick(name);
    },
  };

  return (
    <group position={platePosition} quaternion={koreaQuaternion}>
      <group
        ref={group}
        name="city"
        position={cityOffset}
        scale={METER}
        visible={false}
        dispose={null}
        {...handlers}
      >
        <group ref={terrain} name="city-terrain">
          {city.tiles.map(({ key, geometry }) => (
            <mesh
              key={key}
              ref={(mesh) => {
                if (mesh) meshes.set(key, mesh);
              }}
              geometry={geometry}
              renderOrder={6}
            >
              <meshLambertMaterial map={blank} color={GROUND_TINT} />
            </mesh>
          ))}
          <mesh geometry={city.skirt} renderOrder={6}>
            <meshLambertMaterial color={SKIRT_COLOR} flatShading />
          </mesh>
        </group>
        <group ref={buildings} name="city-buildings">
          {city.buildings.map(({ key, district, count, steps, geometry }) => (
            <mesh key={key} userData={{ district, count, steps }} geometry={geometry} renderOrder={7}>
              <meshLambertMaterial flatShading />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}
