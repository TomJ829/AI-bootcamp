import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferGeometry, CanvasTexture, Color, ExtrudeGeometry, Float32BufferAttribute, MathUtils, SRGBColorSpace,
} from 'three';
import { gradeOf, HIGHLIGHT, NO_DATA_COLOR } from '../lib/airQuality.js';
import {
  borderPositions, koreaQuaternion, labelPoint, platePosition, provinceShapes, THICKNESS,
} from '../lib/koreaView.js';
import { CLICK_TOLERANCE, trackDrag } from '../lib/pointer.js';

const LABEL_HEIGHT = { min: 0.0025, max: 0.0042 }; // 작은 시도는 숫자가 판 색을 가리지 않게 줄인다.
const TOP_BRIGHTNESS = 1.7; // 조명을 받은 윗면의 밝기. 나눠 두면 화면 색이 범례 색과 같아진다.
const BURIED_COLOR = new Color('#0b111f'); // 도시 화면에서 주변 시도가 묻히는 색

function plateColor(name, air) {
  const color = name === HIGHLIGHT.name ? HIGHLIGHT.color : (gradeOf(air?.pm10)?.color ?? NO_DATA_COLOR);
  return new Color(color).multiplyScalar(1 / TOP_BRIGHTNESS);
}

function createLabelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  context.font = '700 72px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 14;
  context.strokeStyle = '#0a1226';
  context.fillStyle = '#fff';
  context.strokeText(text, 96, 50);
  context.fillText(text, 96, 50);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function ValueLabel({ value, point: { x, y, clearance } }) {
  const height = MathUtils.clamp(clearance * 1.2, LABEL_HEIGHT.min, LABEL_HEIGHT.max);
  const texture = useMemo(() => createLabelTexture(String(value)), [value]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <sprite position={[x, y, THICKNESS]} scale={[height * 2, height, 1]} renderOrder={3}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
}

export default function KoreaModel({
  provinces, progress, cityProgress, airQuality, interactive, onHover, onCityClick,
}) {
  const group = useRef();
  const plates = useRef();
  const borderLines = useRef();
  const labels = useRef();
  const dragged = useRef(0);

  const { meshes, borders } = useMemo(
    () => ({
      meshes: provinces.features.map((feature) => ({
        name: feature.properties.name,
        point: labelPoint(feature),
        geometry: new ExtrudeGeometry(provinceShapes(feature), { depth: THICKNESS, bevelEnabled: false }),
      })),
      borders: new BufferGeometry().setAttribute(
        'position',
        new Float32BufferAttribute(borderPositions(provinces, THICKNESS + 0.00004), 3),
      ),
    }),
    [provinces],
  );

  const colors = useMemo(
    () => meshes.map(({ name }) => plateColor(name, airQuality?.[name])),
    [meshes, airQuality],
  );

  useFrame(() => {
    const p = progress.current;
    const buried = cityProgress.current;
    const opacity = MathUtils.smoothstep(p, 0, 0.3);
    group.current.visible = p > 0;
    plates.current.scale.z = Math.max(0.001, MathUtils.smoothstep(p, 0.15, 1)); // 지표면에서 솟아오름
    plates.current.children.forEach(({ material }, i) => {
      material.opacity = opacity;
      material.transparent = opacity < 1;
      if (!colors[i]) return;
      // 도시로 들어가면 빛을 반사하는 색을 없애고, 조명과 무관한 어두운 색만 남긴다.
      material.color.copy(colors[i]).multiplyScalar(1 - buried);
      material.emissive.copy(BURIED_COLOR).multiplyScalar(buried);
    });
    borderLines.current.visible = buried === 0;
    const labelOpacity = MathUtils.smoothstep(p, 0.8, 1) * (1 - MathUtils.smoothstep(buried, 0, 0.3));
    labels.current.visible = labelOpacity > 0;
    for (const { material } of labels.current.children) material.opacity = labelOpacity;
  });

  const hoverHandlers = (name) =>
    interactive && {
      onPointerMove: (event) => {
        event.stopPropagation();
        onHover(name, event.clientX, event.clientY);
      },
      onPointerOut: () => onHover(null),
      ...(name === HIGHLIGHT.name && {
        onPointerDown: (event) => trackDrag(event.nativeEvent, dragged),
        onClick: () => dragged.current <= CLICK_TOLERANCE && onCityClick(),
      }),
    };

  return (
    <group ref={group} position={platePosition} quaternion={koreaQuaternion} visible={false}>
      <group ref={plates}>
        {meshes.map(({ name, geometry }) => (
          <mesh key={name} name={name} geometry={geometry} renderOrder={1} {...hoverHandlers(name)}>
            <meshLambertMaterial />
          </mesh>
        ))}
        <lineSegments ref={borderLines} geometry={borders} renderOrder={2}>
          <lineBasicMaterial color="#0a1226" />
        </lineSegments>
      </group>
      <group ref={labels}>
        {meshes.map(({ name, point }) => {
          const value = airQuality?.[name]?.pm10;
          return value != null && <ValueLabel key={name} value={value} point={point} />;
        })}
      </group>
    </group>
  );
}
