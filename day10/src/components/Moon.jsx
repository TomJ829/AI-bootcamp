import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { Line3, MathUtils, SRGBColorSpace, Vector3 } from 'three';
import { koreaNormal } from '../lib/koreaView.js';

const RADIUS = 0.16;
const DISTANCE = 1.5;
const INCLINATION = MathUtils.degToRad(10);

const Y_AXIS = new Vector3(0, 1, 0);
const position = new Vector3();
const korea = new Vector3();
const closest = new Vector3();
const sightLine = new Line3();

export default function Moon({ progress, motion }) {
  const space = useRef();
  const orbit = useRef();
  const moon = useRef();
  const [color, height] = useTexture(['/textures/moon-color.jpg', '/textures/moon-height.jpg'], ([colorMap]) => {
    colorMap.colorSpace = SRGBColorSpace;
    colorMap.needsUpdate = true;
  });

  useFrame(({ camera }) => {
    const { spaceAngle, moonOrbit, earthSpin } = motion.current;
    space.current.rotation.y = spaceAngle;
    orbit.current.rotation.y = moonOrbit;
    moon.current.getWorldPosition(position);

    // 지구본과 함께 사라지고, 카메라에 바짝 붙거나 대한민국을 가리면 투명해진다.
    const near = MathUtils.smoothstep(camera.position.distanceTo(position), RADIUS * 1.3, RADIUS * 2.5);
    korea.copy(koreaNormal).applyAxisAngle(Y_AXIS, earthSpin);
    sightLine.set(camera.position, korea).closestPointToPoint(position, true, closest);
    const clear = MathUtils.lerp(0.25, 1, MathUtils.smoothstep(closest.distanceTo(position), RADIUS, RADIUS * 1.6));
    const opacity = (1 - progress.current) * near * clear;
    moon.current.visible = opacity > 0;
    moon.current.material.opacity = opacity;
    moon.current.material.transparent = opacity < 1;
  });

  return (
    <group ref={space}>
      <group rotation-x={INCLINATION}>
        <group ref={orbit}>
          {/* 공전과 자전 주기가 같아 늘 앞면(사진 중앙)이 지구를 향한다. */}
          <mesh ref={moon} name="moon" position-x={DISTANCE} rotation-y={Math.PI} castShadow receiveShadow>
            <sphereGeometry args={[RADIUS, 96, 48]} />
            <meshLambertMaterial map={color} bumpMap={height} bumpScale={4} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
