import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, MathUtils, PlaneGeometry, Quaternion,
  SRGBColorSpace, Vector3,
} from 'three';
import { koreaQuaternion, labelPoint, platePosition, project, THICKNESS } from '../lib/koreaView.js';

const FLAG_HEIGHT = 0.0036;
const POLE_RADIUS = 0.0002;
const CURVE = 0.08; // 천이 휜 깊이(깃발 너비 대비). 움직이지 않는 고정된 굴곡이다.
const LEAN = 0.45; // 기둥 끝이 카메라 쪽으로 나온 정도. 위에서 살짝 내려다보여 천의 굴곡이 드러난다.
const SHADOW_SLOPE = [0.6, -0.45]; // 높이 1이 판 위에 드리우는 그림자의 방향과 길이

// 주변 시도의 미세먼지 숫자와 이웃 깃발을 가리지 않도록 위치마다 조정한 값이다.
// height: 기둥 높이, shift: 숫자를 피해 기둥을 옆으로 옮긴 거리, left: 깃발을 왼쪽으로 펼침
const PLACES = [
  { name: '서울특별시', height: 0.0095, shift: -0.0014 },
  { name: '인천광역시', height: 0.007, shift: -0.0014, left: true },
  { name: '대전광역시', height: 0.0052, shift: -0.0012 },
  { name: '대구광역시', height: 0.0063, shift: -0.0014 },
  { name: '광주광역시', height: 0.0058, shift: -0.0013, left: true },
  { name: '울산광역시', height: 0.0062, shift: -0.0014 },
  { name: '부산광역시', height: 0.0036, shift: 0.0014 },
  { name: '제주도', province: '제주특별자치도', height: 0.0085, shift: -0.0025 },
  { name: '울릉도', lonLat: [130.87, 37.5], height: 0.0075, left: true },
  { name: '독도', lonLat: [131.862, 37.243], height: 0.0075, left: true },
];

function createFlag(text) {
  const font = "600 44px system-ui, 'Malgun Gothic', sans-serif";
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  context.font = font;
  canvas.width = Math.ceil(context.measureText(text).width) + 40;
  canvas.height = 72;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#1f3c88';
  context.lineWidth = 8;
  context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#0a1226';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { texture, aspect: canvas.width / canvas.height };
}

const SEGMENTS = 24;

// 완만하게 휜 천. 기울기에 따라 밝기를 달리해 입체로 보이게 한다.
function createCloth(width, side) {
  const geometry = new PlaneGeometry(width, FLAG_HEIGHT, SEGMENTS, 1);
  const { position: vertices, uv } = geometry.attributes;
  const colors = [];
  for (let i = 0; i < vertices.count; i++) {
    const u = side > 0 ? uv.getX(i) : 1 - uv.getX(i); // 기둥에서 떨어진 정도
    const phase = u * 5.5;
    vertices.setZ(i, CURVE * width * Math.sin(phase));
    const shade = 0.82 - 0.18 * side * Math.cos(phase);
    colors.push(shade, shade, shade);
  }
  return geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

// 기둥과 깃발이 판 위에 드리우는 그림자
function createShadow(height, width, side) {
  const at = (h, offset = 0) => [SHADOW_SLOPE[0] * h + offset, SHADOW_SLOPE[1] * h, 0];
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const bottom = height - FLAG_HEIGHT;
  return new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(
      [
        ...quad(at(0, -POLE_RADIUS), at(0, POLE_RADIUS), at(bottom, POLE_RADIUS), at(bottom, -POLE_RADIUS)),
        ...quad(at(bottom), at(bottom, side * width), at(height, side * width), at(height)),
      ],
      3,
    ),
  );
}

const solid = { transparent: true, depthTest: false, depthWrite: false };

// order: 남쪽(화면 앞쪽)에 있을수록 나중에 그려 앞의 깃발이 뒤의 깃발을 가린다.
function FlagPin({ name, height, x, y, left = false, order }) {
  const side = left ? -1 : 1;
  const { texture, aspect } = useMemo(() => createFlag(name), [name]);
  const width = FLAG_HEIGHT * aspect;
  const cloth = useMemo(() => createCloth(width, side), [width, side]);
  const shadow = useMemo(() => createShadow(height, width, side), [height, width, side]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={[x, y, 0]}>
      <mesh geometry={shadow} position-z={0.00006} renderOrder={2.5}>
        <meshBasicMaterial color="#000" transparent opacity={0.3} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh position-z={0.00008} renderOrder={4 + order}>
        <circleGeometry args={[POLE_RADIUS * 3, 24]} />
        <meshBasicMaterial color="#1f3c88" {...solid} />
      </mesh>
      <group name="standing">
        <mesh position-y={height / 2} renderOrder={4.1 + order}>
          <cylinderGeometry args={[POLE_RADIUS, POLE_RADIUS, height, 12]} />
          <meshStandardMaterial color="#8b93a5" roughness={0.35} {...solid} />
        </mesh>
        <mesh geometry={cloth} position={[(side * width) / 2, height - FLAG_HEIGHT / 2, 0]} renderOrder={4.2 + order}>
          <meshBasicMaterial map={texture} vertexColors side={DoubleSide} {...solid} />
        </mesh>
        <mesh position-y={height} renderOrder={4.3 + order}>
          <sphereGeometry args={[POLE_RADIUS * 2.2, 16, 12]} />
          <meshStandardMaterial color="#c98a1c" roughness={0.3} {...solid} />
        </mesh>
      </group>
    </group>
  );
}

const lean = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0, 1, LEAN).normalize());
const facing = new Quaternion();
const inverse = koreaQuaternion.clone().invert();

export default function KoreaPins({ provinces, progress, cityProgress }) {
  const group = useRef();
  const pins = useMemo(
    () =>
      PLACES.map(({ province, lonLat, shift = 0, ...place }) => {
        if (lonLat) {
          const [x, y] = project(lonLat);
          return { ...place, x, y };
        }
        const { x, y } = labelPoint(provinces.features.find((f) => f.properties.name === (province ?? place.name)));
        return { ...place, x: x + shift, y };
      })
        .sort((a, b) => b.y - a.y)
        .map((pin, order) => ({ ...pin, order })),
    [provinces],
  );

  useFrame(({ camera }) => {
    // 확대가 끝날 즈음 판에서 솟아오르고, 도시로 들어가면 사라진다.
    const grow = MathUtils.smoothstep(progress.current, 0.8, 1) * (1 - MathUtils.smoothstep(cityProgress.current, 0, 0.3));
    group.current.visible = grow > 0;
    facing.copy(inverse).multiply(camera.quaternion).multiply(lean);
    for (const pin of group.current.children) {
      pin.scale.setScalar(Math.max(0.001, grow));
      pin.getObjectByName('standing').quaternion.copy(facing); // 화면에서 늘 똑바로 선다.
    }
  });

  return (
    <group position={platePosition} quaternion={koreaQuaternion}>
      <group ref={group} position-z={THICKNESS} visible={false}>
        {pins.map((pin) => (
          <FlagPin key={pin.name} {...pin} />
        ))}
      </group>
    </group>
  );
}
