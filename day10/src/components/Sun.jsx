import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, MathUtils, Matrix4, Quaternion, Vector3,
} from 'three';

// 햇빛 방향(카메라 기준 왼쪽 위). 태양은 드래그해도 늘 화면 왼쪽 위에 머문다.
const GLOBE_LIGHT = new Vector3(-0.72, 0.52, 0.42).normalize();
const MODEL_LIGHT = new Vector3(-1.2, 1.2, 1.6).normalize();
const LIGHT_DISTANCE = 5;
const SHADOW_RANGE = 1.8; // 지구와 달을 모두 담는 범위

const SCREEN_X = -0.72; // 태양이 보이는 화면 위치 (-1 ~ 1)
const SCREEN_Y = 0.62;
const RADIUS = 0.13; // 거리 1에서의 크기
const GLOW = 5; // 태양 반지름 대비 빛무리 크기
const AXIS_TILT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(15));

const Y_AXIS = new Vector3(0, 1, 0);

// 지구가 지나가는 공전 궤도의 점선 (반지름 1)
const DASHES = 90;
const orbitGeometry = (() => {
  const positions = [];
  const steps = 4;
  for (let i = 0; i < DASHES * steps; i++) {
    if (i % steps >= steps / 2) continue;
    for (const k of [i, i + 1]) {
      const angle = (k / (DASHES * steps)) * Math.PI * 2;
      positions.push(Math.cos(angle), 0, -Math.sin(angle));
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
})();

const toEarth = new Vector3();
const orbitNormal = new Vector3();
const side = new Vector3();
const basis = new Matrix4();
const spin = new Quaternion();

const surfaceVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vLocal;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    vLocal = normalize(position);
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vView = -view.xyz;
    gl_Position = projectionMatrix * view;
    #include <logdepthbuf_vertex>
  }
`;

// 자전이 드러나도록 표면에 고정된 쌀알무늬와 흑점을 그린다.
const surfaceFragment = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform float uOpacity;
  varying vec3 vLocal;
  varying vec3 vNormalView;
  varying vec3 vView;

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  void main() {
    #include <logdepthbuf_fragment>
    vec3 p = vLocal + 10.0;
    float grain = 0.6 * noise(p * 9.0) + 0.4 * noise(p * 22.0);
    float activeBelt = 1.0 - smoothstep(0.35, 0.6, abs(vLocal.y));
    vec3 warp = vec3(noise(p * 6.0), noise(p * 6.0 + 31.0), noise(p * 6.0 + 57.0));
    float spot = smoothstep(0.77, 0.84, noise(p * 6.5 + warp * 1.6)) * activeBelt;
    float limb = pow(max(0.0, dot(normalize(vNormalView), normalize(vView))), 0.45);
    vec3 color = mix(vec3(1.0, 0.66, 0.24), vec3(1.0, 0.96, 0.82), grain * 0.55 + 0.45);
    color *= mix(1.0, 0.4, spot);
    color = mix(vec3(1.0, 0.5, 0.12), color, limb);
    gl_FragColor = vec4(color, uOpacity);
  }
`;

const glowVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const glowFragment = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    #include <logdepthbuf_fragment>
    float glow = pow(max(0.0, 1.0 - length(vUv)), 3.0);
    gl_FragColor = vec4(vec3(1.0, 0.62, 0.22) * glow * uOpacity, 1.0);
  }
`;

export default function Sun({ progress, motion }) {
  const ambient = useRef();
  const light = useRef();
  const sun = useRef();
  const surface = useRef();
  const glow = useRef();
  const orbit = useRef();
  const uniforms = useMemo(() => ({ uOpacity: { value: 1 } }), []);

  useFrame(({ camera, size }) => {
    const p = progress.current;
    const { sunSpin, earthOrbit } = motion.current;

    ambient.current.intensity = MathUtils.lerp(1.4, 2.8, p);
    light.current.intensity = MathUtils.lerp(5, 3, p);
    light.current.position
      .copy(GLOBE_LIGHT)
      .lerp(MODEL_LIGHT, p)
      .setLength(LIGHT_DISTANCE)
      .applyQuaternion(camera.quaternion);

    // 지구본보다 뒤에 두어, 확대하면 지구에 자연스럽게 가려진다.
    const aspect = size.width / size.height;
    const depth = camera.position.length() + 2;
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const { position } = sun.current;
    sun.current.visible = orbit.current.visible = p < 1;
    position
      .set(SCREEN_X * tan * aspect * depth, SCREEN_Y * tan * depth, -depth)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    sun.current.scale.setScalar(RADIUS * depth * Math.min(1, 0.5 + aspect / 2));
    surface.current.quaternion
      .copy(camera.quaternion)
      .multiply(AXIS_TILT)
      .multiply(spin.setFromAxisAngle(Y_AXIS, sunSpin));
    surface.current.material.uniforms.uOpacity.value = 1 - p;
    glow.current.quaternion.copy(camera.quaternion);
    glow.current.material.uniforms.uOpacity.value = 1 - p;

    // 태양을 중심으로 지구를 지나는 궤도. 점선이 뒤로 흘러 지구가 앞으로 나아가는 것이 보인다.
    toEarth.copy(position).negate().normalize();
    orbitNormal.set(0, 0.85, 0.5).applyQuaternion(camera.quaternion);
    orbitNormal.addScaledVector(toEarth, -orbitNormal.dot(toEarth)).normalize();
    side.crossVectors(toEarth, orbitNormal);
    orbit.current.position.copy(position);
    orbit.current.scale.setScalar(position.length());
    orbit.current.quaternion
      .setFromRotationMatrix(basis.makeBasis(toEarth, orbitNormal, side))
      .multiply(spin.setFromAxisAngle(Y_AXIS, -earthOrbit));
    orbit.current.material.opacity = 0.45 * (1 - p);
  });

  return (
    <>
      <ambientLight ref={ambient} />
      <directionalLight
        ref={light}
        color="#fff6e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={3}
        shadow-normalBias={0.01}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-SHADOW_RANGE, SHADOW_RANGE, SHADOW_RANGE, -SHADOW_RANGE, 1, 9]}
        />
      </directionalLight>
      <group ref={sun} name="sun">
        <mesh ref={glow} renderOrder={-0.6}>
          <planeGeometry args={[GLOW, GLOW]} />
          <shaderMaterial
            args={[{ uniforms, vertexShader: glowVertex, fragmentShader: glowFragment }]}
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
          />
        </mesh>
        <mesh ref={surface} name="sun-surface" renderOrder={-0.5}>
          <sphereGeometry args={[1, 64, 32]} />
          <shaderMaterial
            args={[{ uniforms, vertexShader: surfaceVertex, fragmentShader: surfaceFragment }]}
            transparent
          />
        </mesh>
      </group>
      <lineSegments ref={orbit} geometry={orbitGeometry} renderOrder={-0.4} dispose={null}>
        <lineBasicMaterial color="#8fa3d0" transparent depthWrite={false} />
      </lineSegments>
    </>
  );
}
