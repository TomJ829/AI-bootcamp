import { useMemo } from 'react'
import { AdditiveBlending, DoubleSide, Object3D } from 'three'
import { BACKGROUND, FLOOR_Y, SURFACE_Y } from '../exhibit.js'

const LAMP_Y = 1.65 // 제품 위 조명의 높이
const BEAM_HEIGHT = LAMP_Y - SURFACE_Y
const BEAM_RADIUS = 1.1

// 위쪽이 밝고 아래로 갈수록 옅어지는 빛줄기. 가장자리는 시선 각도로 부드럽게 지움
const beamShader = {
  vertexShader: `
    varying float vHeight;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      vHeight = uv.y;
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-view.xyz);
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: `
    varying float vHeight;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float edge = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.0);
      gl_FragColor = vec4(1.0, 0.92, 0.8, edge * pow(vHeight, 1.6) * 0.16);
    }`,
}

// 어두운 전시실: 바닥과 제품 바로 위에 매달린 조명
export default function Gallery() {
  const target = useMemo(() => new Object3D(), [])

  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <fog attach="fog" args={[BACKGROUND, 9, 20]} />

      <mesh rotation-x={-Math.PI / 2} position-y={FLOOR_Y} receiveShadow>
        <circleGeometry args={[24, 48]} />
        <meshStandardMaterial color="#4a4039" roughness={0.7} dithering />
      </mesh>

      {/* 제품 위 조명. 진열장 위에서 곧게 내려 비추며 제품과 진열장의 그림자를 만듦 */}
      <primitive object={target} position={[0, SURFACE_Y, 0]} />
      <spotLight
        target={target}
        position={[0, LAMP_Y, 0.15]}
        angle={0.62}
        penumbra={0.9}
        decay={1}
        intensity={12}
        color="#ffe9cc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.5}
        shadow-camera-far={8}
        shadow-radius={5}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      <group position={[0, LAMP_Y, 0]}>
        <mesh position-y={0.2}>
          <cylinderGeometry args={[0.13, 0.19, 0.4, 32]} />
          <meshStandardMaterial color="#1c1a19" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position-y={3.4}>
          <cylinderGeometry args={[0.012, 0.012, 6, 8]} />
          <meshStandardMaterial color="#1c1a19" />
        </mesh>
        <mesh rotation-x={Math.PI / 2} position-y={-0.005}>
          <circleGeometry args={[0.165, 32]} />
          <meshBasicMaterial color="#fff3df" fog={false} />
        </mesh>
        <mesh position-y={-BEAM_HEIGHT / 2} renderOrder={3}>
          <cylinderGeometry args={[0.16, BEAM_RADIUS, BEAM_HEIGHT, 48, 1, true]} />
          <shaderMaterial
            {...beamShader}
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            side={DoubleSide}
          />
        </mesh>
      </group>
    </>
  )
}
