import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { CanvasTexture, MathUtils, SRGBColorSpace, Vector3 } from 'three';
import { cityOffset, METER } from '../lib/cityView.js';
import { koreaQuaternion, platePosition } from '../lib/koreaView.js';

// 화면에서의 크기(px). 확대·축소해도 변하지 않는다.
const LINE_WIDTH = 5;
const DOT_SIZE = 13;
const LABEL_HEIGHT = 24;
const LABEL_LIFT = 10; // 역 점과 이름표 사이의 간격
const LABEL_GAP = 4; // 숨은 이름표가 다시 나타나려면 필요한 여유. 경계에서 깜박이지 않게 한다.

const DOT_CLEARANCE = 11; // 이름표가 다른 역의 점에서 떨어져야 하는 거리. 어느 역의 이름인지 헷갈리지 않게 한다.

const RESOLUTION = 3; // 이름표 텍스처의 선명도
const overlay = { transparent: true, depthTest: false, depthWrite: false }; // 건물에 가려지지 않게 한다.

function toTexture(canvas) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function createDot(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  context.arc(32, 32, 24, 0, Math.PI * 2);
  context.fillStyle = '#fff';
  context.fill();
  context.lineWidth = 13;
  context.strokeStyle = color;
  context.stroke();
  return toTexture(canvas);
}

// 호선 번호 배지와 역 이름
function createLabel({ name, lines }, colors) {
  const font = "600 13px system-ui, 'Malgun Gothic', sans-serif";
  const badge = 16;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  context.font = font;
  const textStart = 5 + lines.length * (badge + 2) + 2;
  const width = Math.ceil(textStart + context.measureText(name).width + 8);
  canvas.width = width * RESOLUTION;
  canvas.height = LABEL_HEIGHT * RESOLUTION;
  context.scale(RESOLUTION, RESOLUTION);
  context.beginPath();
  context.roundRect(1, 1, width - 2, LABEL_HEIGHT - 2, 6);
  context.fillStyle = '#fff';
  context.fill();
  context.lineWidth = 1.5;
  context.strokeStyle = colors[lines[0]];
  context.stroke();

  context.textBaseline = 'middle';
  context.textAlign = 'center';
  lines.forEach((line, i) => {
    const x = 5 + i * (badge + 2) + badge / 2;
    context.beginPath();
    context.arc(x, LABEL_HEIGHT / 2, badge / 2, 0, Math.PI * 2);
    context.fillStyle = colors[line];
    context.fill();
    context.font = "700 11px system-ui, 'Malgun Gothic', sans-serif";
    context.fillStyle = line === 3 ? '#0a1226' : '#fff';
    context.fillText(line, x, LABEL_HEIGHT / 2 + 0.5);
  });
  context.font = font;
  context.textAlign = 'left';
  context.fillStyle = '#0a1226';
  context.fillText(name, textStart, LABEL_HEIGHT / 2 + 0.5);
  return { texture: toTexture(canvas), width };
}

const average = (points) => [0, 1, 2].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
const overlaps = (a, b, gap) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;

// 역 점을 기준으로 이름표를 놓을 수 있는 자리: 위, 아래, 오른쪽, 왼쪽. 값은 스프라이트의 기준점이다.
const anchorsFor = (width) => [
  [0.5, -LABEL_LIFT / LABEL_HEIGHT],
  [0.5, 1 + LABEL_LIFT / LABEL_HEIGHT],
  [-LABEL_LIFT / width, 0.5],
  [1 + LABEL_LIFT / width, 0.5],
];

const screen = new Vector3();

export default function Subway({ subway, progress }) {
  const group = useRef();
  const lines = useRef();
  const dots = useRef();
  const labels = useRef();
  const chosen = useRef([]); // 역마다 지금 쓰고 있는 자리

  const dotTextures = useMemo(
    () => Object.fromEntries(Object.entries(subway.colors).map(([line, color]) => [line, createDot(color)])),
    [subway],
  );
  const signs = useMemo(
    () =>
      subway.stations.map((station) => {
        const { texture, width } = createLabel(station, subway.colors);
        return { name: station.name, position: average(station.stops), texture, width, anchors: anchorsFor(width) };
      }),
    [subway],
  );
  useEffect(
    () => () => {
      Object.values(dotTextures).forEach((texture) => texture.dispose());
      signs.forEach(({ texture }) => texture.dispose());
    },
    [dotTextures, signs],
  );

  useFrame(({ camera, size }) => {
    const opacity = MathUtils.smoothstep(progress.current, 0.6, 1); // 도시에 다가갈 즈음 나타난다.
    group.current.visible = opacity > 0;
    if (!opacity) return;

    for (const { material } of lines.current.children) material.opacity = opacity;
    // 1px에 해당하는 스프라이트 크기
    const pixel = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))) / size.height / METER;
    for (const dot of dots.current.children) {
      dot.scale.setScalar(DOT_SIZE * pixel);
      dot.material.opacity = opacity;
    }

    // 겹치지 않는 이름표만 보여 준다. 환승역, 이미 보이던 역, 나머지 순서로 자리를 잡는다.
    camera.updateMatrixWorld();
    group.current.updateWorldMatrix(true, false);
    const sprites = labels.current.children;
    const rank = (i) => (subway.stations[i].lines.length > 1 ? 0 : sprites[i].visible ? 1 : 2);
    const order = sprites.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);
    const toScreen = (position) => {
      screen.copy(position).applyMatrix4(group.current.matrixWorld).project(camera);
      return {
        x: ((screen.x + 1) / 2) * size.width,
        y: ((1 - screen.y) / 2) * size.height,
        inFront: screen.z < 1,
      };
    };
    const stops = dots.current.children.map((dot) => ({ name: dot.name, ...toScreen(dot.position) }));
    const placed = [];
    for (const i of order) {
      const sprite = sprites[i];
      const { width, anchors } = signs[i];
      const { x, y, inFront } = toScreen(sprite.position);
      const boxAt = ([cx, cy]) => {
        const left = x - cx * width;
        const bottom = y + cy * LABEL_HEIGHT;
        return { left, right: left + width, top: bottom - LABEL_HEIGHT, bottom };
      };
      const isTransfer = subway.stations[i].lines.length > 1;
      const fits = (anchor, gap, avoidDots = true) => {
        const box = boxAt(anchor);
        const nearDot = (stop) =>
          stop.name !== sprite.name &&
          stop.inFront &&
          stop.x > box.left - DOT_CLEARANCE - gap &&
          stop.x < box.right + DOT_CLEARANCE + gap &&
          stop.y > box.top - DOT_CLEARANCE - gap &&
          stop.y < box.bottom + DOT_CLEARANCE + gap;
        return !placed.some((other) => overlaps(box, other, gap)) && !(avoidDots && stops.some(nearDot));
      };
      const onScreen = inFront && x > 0 && x < size.width && y > 0 && y < size.height;
      // 보이던 자리를 그대로 쓸 수 있으면 유지해, 화면을 움직일 때 이름표가 이리저리 튀지 않게 한다.
      const current = sprite.visible && progress.current === 1 ? anchors[chosen.current[i]] : null;
      let anchor = null;
      if (onScreen) {
        anchor = current && fits(current, 0) ? current : anchors.find((a) => fits(a, LABEL_GAP));
        // 환승역은 빈자리가 없으면 다른 역의 점을 가리더라도 보여 준다.
        if (!anchor && isTransfer) {
          anchor = current && fits(current, 0, false) ? current : anchors.find((a) => fits(a, LABEL_GAP, false));
        }
      }
      sprite.visible = anchor != null;
      if (anchor) {
        chosen.current[i] = anchors.indexOf(anchor);
        sprite.center.set(...anchor);
        placed.push(boxAt(anchor));
      }
      sprite.scale.set(width * pixel, LABEL_HEIGHT * pixel, 1);
      sprite.material.opacity = opacity;
    }
  });

  return (
    <group position={platePosition} quaternion={koreaQuaternion}>
      <group ref={group} name="subway" position={cityOffset} scale={METER} visible={false}>
        <group ref={lines}>
          {subway.sections.map(({ line, color, points }, i) => (
            <Line
              key={i}
              name={`line-${line}`}
              points={points}
              color={color}
              lineWidth={LINE_WIDTH}
              renderOrder={8}
              {...overlay}
            />
          ))}
        </group>
        <group ref={dots}>
          {subway.stations.flatMap(({ name, lines: numbers, stops }) =>
            stops.map((stop, i) => (
              <sprite key={`${name}-${numbers[i]}`} name={name} position={stop} renderOrder={9}>
                <spriteMaterial map={dotTextures[numbers[i]]} sizeAttenuation={false} {...overlay} />
              </sprite>
            )),
          )}
        </group>
        <group ref={labels} name="subway-labels">
          {signs.map(({ name, position, texture }) => (
            <sprite key={name} name={name} position={position} renderOrder={10}>
              <spriteMaterial map={texture} sizeAttenuation={false} {...overlay} />
            </sprite>
          ))}
        </group>
      </group>
    </group>
  );
}
