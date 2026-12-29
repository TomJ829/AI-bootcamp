import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

const COUNT = 900;
const RADIUS = 50;

const geometry = (() => {
  const positions = [];
  const sizes = [];
  const phases = [];
  const speeds = [];
  const v = new Vector3();
  for (let i = 0; i < COUNT; i++) {
    positions.push(...v.randomDirection().multiplyScalar(RADIUS).toArray());
    sizes.push(2.2 + 3 * Math.random() ** 4); // 큰 별은 드물게
    phases.push(Math.random() * Math.PI * 2);
    speeds.push(0.6 + Math.random() * 1.8);
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
    .setAttribute('aPhase', new Float32BufferAttribute(phases, 1))
    .setAttribute('aSpeed', new Float32BufferAttribute(speeds, 1));
})();

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  varying float vAlpha;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
    gl_PointSize = aSize * uPixelRatio;
    vAlpha = uOpacity * (0.62 + 0.38 * sin(uTime * aSpeed + aPhase));
  }
`;

const fragmentShader = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying float vAlpha;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), vAlpha * (1.0 - smoothstep(0.3, 0.5, d)));
  }
`;

const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uOpacity: { value: 1 } };

export default function Stars({ progress, motion }) {
  const points = useRef();
  const material = useRef();
  const dpr = useThree((state) => state.viewport.dpr);

  useFrame((_, delta) => {
    material.current.uniforms.uTime.value += delta;
    material.current.uniforms.uPixelRatio.value = dpr;
    material.current.uniforms.uOpacity.value = 1 - progress.current;
    // 지구의 공전에 따라 별자리가 서서히 흘러간다.
    points.current.rotation.y = motion.current.spaceAngle - motion.current.earthOrbit;
  });

  return (
    <points ref={points} geometry={geometry} renderOrder={-1} dispose={null}>
      <shaderMaterial
        ref={material}
        args={[{ uniforms, vertexShader, fragmentShader }]}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
