import { useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { FileLoader, SRGBColorSpace } from 'three';
import { createSurfaceGeometry } from '../lib/geo.js';
import { CLICK_TOLERANCE, trackDrag } from '../lib/pointer.js';

// 지구본 면과 겹쳐 깜빡이지 않을 만큼만 살짝 띄운다.
const OVERLAY_RADIUS = 1.0003;
const OVERLAY_OPACITY = 0.35;

export default function Globe({ progress, motion, onKoreaClick }) {
  const group = useRef();
  const earthMaterial = useRef();
  const koreaMaterial = useRef();
  const dragged = useRef(0);

  const maxAnisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy());
  const map = useTexture('/textures/earth-blue-marble-july.jpg', (texture) => {
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
  });
  const korea = useLoader(FileLoader, '/data/korea.geojson', (loader) => loader.setResponseType('json'));
  const koreaGeometry = useMemo(() => createSurfaceGeometry(korea, OVERLAY_RADIUS), [korea]);

  useFrame(() => {
    const opacity = 1 - progress.current;
    group.current.visible = opacity > 0;
    group.current.rotation.y = motion.current.earthSpin;
    earthMaterial.current.opacity = opacity;
    earthMaterial.current.transparent = opacity < 1;
    koreaMaterial.current.opacity = OVERLAY_OPACITY * opacity;
  });

  return (
    <group ref={group}>
      <mesh name="earth" castShadow receiveShadow>
        <sphereGeometry args={[1, 256, 128]} />
        <meshLambertMaterial ref={earthMaterial} map={map} />
      </mesh>
      <mesh
        geometry={koreaGeometry}
        renderOrder={1}
        onPointerDown={(event) => trackDrag(event.nativeEvent, dragged)}
        onClick={() => dragged.current <= CLICK_TOLERANCE && onKoreaClick()}
      >
        <meshBasicMaterial ref={koreaMaterial} color="#4fc3ff" transparent opacity={OVERLAY_OPACITY} depthWrite={false} />
      </mesh>
    </group>
  );
}
