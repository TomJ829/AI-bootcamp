import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, MathUtils, SRGBColorSpace } from 'three';
import { cityOffset, METER, toCity } from '../lib/cityView.js';
import { koreaQuaternion, platePosition } from '../lib/koreaView.js';
import { CLICK_TOLERANCE, trackDrag } from '../lib/pointer.js';

const ICON_SIZE = 28; // px. 멀어져도 변하지 않는다.

function createIcon() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 112;
  const context = canvas.getContext('2d');
  context.scale(4, 4); // 아래 좌표의 단위: 화면 px
  context.beginPath();
  context.roundRect(1.5, 1.5, 25, 25, 7);
  context.fillStyle = '#10182e';
  context.fill();
  context.lineWidth = 2.5;
  context.strokeStyle = '#ffd60a';
  context.stroke();
  // 비디오카메라
  context.fillStyle = '#fff';
  context.beginPath();
  context.roundRect(6, 9.5, 10.5, 9, 2);
  context.fill();
  context.beginPath();
  context.moveTo(17.5, 13);
  context.lineTo(22, 10);
  context.lineTo(22, 18);
  context.lineTo(17.5, 15);
  context.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export default function CctvIcons({ cctvs, heightAt, onSelect }) {
  const group = useRef();
  const dragged = useRef(0);
  const canvas = useThree((state) => state.gl.domElement);
  const icon = useMemo(createIcon, []);
  useEffect(() => () => icon.dispose(), [icon]);
  useEffect(() => () => void (canvas.style.cursor = ''), [canvas]);

  const icons = useMemo(() => {
    const seen = new Map();
    return cctvs.map((cctv) => {
      const [x, y] = toCity(cctv.lonLat);
      // 좌표가 같은 CCTV(양방향 등)는 나란히 놓아 모두 누를 수 있게 한다.
      const key = cctv.lonLat.join();
      const order = seen.get(key) ?? 0;
      seen.set(key, order + 1);
      return { cctv, position: [x, y, heightAt(x, y)], center: [0.5 - order * 1.05, 0.5] };
    });
  }, [cctvs, heightAt]);

  useFrame(({ camera, size }) => {
    const pixel = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))) / size.height / METER;
    for (const sprite of group.current.children) sprite.scale.setScalar(ICON_SIZE * pixel);
  });

  return (
    <group position={platePosition} quaternion={koreaQuaternion}>
      <group ref={group} name="cctv-icons" position={cityOffset} scale={METER}>
        {icons.map(({ cctv, position, center }) => (
          <sprite
            key={cctv.id}
            name={cctv.name}
            position={position}
            center={center}
            renderOrder={11}
            userData={{ cctv: true }}
            onPointerDown={(event) => trackDrag(event.nativeEvent, dragged)}
            onClick={(event) => {
              event.stopPropagation(); // 겹친 아이콘 가운데 맨 앞의 것만 연다.
              if (dragged.current <= CLICK_TOLERANCE) onSelect(cctv);
            }}
            onPointerOver={() => (canvas.style.cursor = 'pointer')}
            onPointerOut={() => (canvas.style.cursor = '')}
          >
            <spriteMaterial map={icon} sizeAttenuation={false} transparent depthTest={false} depthWrite={false} />
          </sprite>
        ))}
      </group>
    </group>
  );
}
