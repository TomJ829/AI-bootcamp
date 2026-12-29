import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { MathUtils } from 'three';
import { cityOffset, METER } from '../lib/cityView.js';
import { koreaQuaternion, platePosition } from '../lib/koreaView.js';

const BORDER_COLOR = '#ffd60a';
const COVER_HEIGHT = 4; // m
const COVER_OPACITY = [0.2, 0.62]; // 밝을 때, 어두울 때
const BUILDING_DARKEST = 0.4;
const PERIOD = 3; // 초
const PERIOD_SPREAD = 0.3; // 구마다 점멸 주기를 ±15% 안에서 다르게 한다.
const PHASE_STEP = 0.38; // 켠 직후에도 이웃한 구가 같은 박자로 보이지 않게 시작 시점을 어긋나게 한다(주기 대비).
const periodOf = (i, count) => PERIOD * (1 + PERIOD_SPREAD * (i / (count - 1) - 0.5));

// brightness: 구별 건물 밝기(1 = 원래 밝기)를 City에 전달하는 ref
export default function Districts({ districts, active, selected, brightness }) {
  const group = useRef();
  const strengths = useRef({}); // 구별 점멸 효과의 세기. 켜고 끌 때 부드럽게 바뀐다.
  const time = useRef(0);

  useFrame((_, delta) => {
    const step = Math.min(delta, 0.1);
    time.current += step;
    let visible = false;
    districts.forEach(({ name }, i) => {
      const { borders, cover } = group.current.children[i].userData;
      const fade = (key, target) => {
        const value = MathUtils.damp(strengths.current[key] ?? 0, target, 7, step);
        strengths.current[key] = Math.abs(value - target) < 0.005 ? target : value;
        return strengths.current[key];
      };
      const outline = fade(`${name}-border`, active ? 1 : 0);
      const strength = fade(name, active && name !== selected ? 1 : 0); // 선택한 구는 점멸을 멈추고 밝게 둔다.
      const cycles = time.current / periodOf(i, districts.length) + i * PHASE_STEP;
      const darkness = 0.5 - 0.5 * Math.cos(cycles * Math.PI * 2);

      cover.current.material.opacity = strength * MathUtils.lerp(...COVER_OPACITY, darkness);
      cover.current.visible = strength > 0;
      brightness.current[name] = 1 - strength * darkness * (1 - BUILDING_DARKEST);
      for (const line of borders.current.children) line.material.opacity = outline;
      visible ||= outline > 0;
    });
    group.current.visible = visible;
  });

  return (
    <group position={platePosition} quaternion={koreaQuaternion}>
      <group ref={group} name="districts" position={cityOffset} scale={METER} visible={false}>
        {districts.map((district) => (
          <District key={district.name} district={district} selected={district.name === selected} />
        ))}
      </group>
    </group>
  );
}

function District({ district: { name, borders: lines, cover: geometry }, selected }) {
  const borders = useRef();
  const cover = useRef();
  return (
    <group name={`district-${name}`} userData={{ borders, cover }}>
      <mesh ref={cover} geometry={geometry} position-z={COVER_HEIGHT} renderOrder={7.2} dispose={null}>
        <meshBasicMaterial color="#05070d" transparent depthWrite={false} />
      </mesh>
      <group ref={borders}>
        {lines.map((points, i) => (
          <Line
            key={i}
            points={points}
            color={BORDER_COLOR}
            lineWidth={selected ? 5 : 3}
            renderOrder={selected ? 7.6 : 7.5}
            transparent
            depthTest={false}
            depthWrite={false}
          />
        ))}
      </group>
    </group>
  );
}
