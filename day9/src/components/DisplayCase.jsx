import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { DoubleSide, EdgesGeometry, Plane, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import caseUrl from '../../models/display_case_maya.glb?url'
import { CASE_SCALE, CASE_TOP, FLOOR_Y, SURFACE_Y } from '../exhibit.js'

const FRAME = { color: '#2e2a27', roughness: 0.42, metalness: 0.25, side: DoubleSide, dithering: true }
const GLASS_OPACITY = 0.07
const EDGE_OPACITY = 0.4

// 프레임이 한 덩어리라, 상판 높이에서 잘라 받침대와 덮개를 따로 그림
const CUT_Y = SURFACE_Y - 0.02
const BELOW_TOP = [new Plane(new Vector3(0, -1, 0), CUT_Y)]
const ABOVE_TOP = [new Plane(new Vector3(0, 1, 0), -CUT_Y)]

// opacity: 유리 덮개의 불투명도를 담은 ref (1 = 보임, 0 = 사라짐)
// 원본 재질(specular-glossiness)은 three.js가 지원하지 않아 형태만 가져오고 재질은 새로 입힘
export default function DisplayCase({ opacity }) {
  const coverRef = useRef(null)
  const glassRef = useRef(null)
  const edgesRef = useRef(null)
  const gltf = useLoader(GLTFLoader, caseUrl)

  const { frame, glass, edges } = useMemo(() => {
    const parts = {}
    gltf.scene.traverse((child) => {
      if (!child.isMesh) return
      parts[child.material.transparent ? 'glass' : 'frame'] = child.geometry
    })
    return { ...parts, edges: new EdgesGeometry(parts.glass, 30) }
  }, [gltf])

  useFrame(() => {
    const value = opacity.current
    const cover = coverRef.current
    // 다 보일 때는 불투명 재질로 그려 앞뒤 순서가 어긋나지 않게 함
    cover.material.transparent = value < 1
    cover.material.opacity = value
    cover.visible = value > 0.01
    cover.castShadow = value > 0.5
    glassRef.current.material.opacity = GLASS_OPACITY * value
    edgesRef.current.material.opacity = EDGE_OPACITY * value
  })

  return (
    <group position={[0, FLOOR_Y, 0]} scale={CASE_SCALE}>
      <mesh geometry={frame} castShadow receiveShadow>
        <meshStandardMaterial {...FRAME} clippingPlanes={BELOW_TOP} clipShadows />
      </mesh>
      <mesh ref={coverRef} geometry={frame} castShadow receiveShadow>
        <meshStandardMaterial {...FRAME} clippingPlanes={ABOVE_TOP} clipShadows />
      </mesh>
      {/* 원본은 유리 상자 아래가 비어 있어, 제품과 그림자가 놓일 상판을 추가 */}
      <mesh position-y={CASE_TOP - 0.05} castShadow receiveShadow>
        <boxGeometry args={[5.3, 0.1, 9.86]} />
        <meshStandardMaterial color="#8d8379" roughness={0.55} metalness={0.1} dithering />
      </mesh>
      {/* 유리는 그림자를 만들지 않음. depthWrite를 꺼서 안쪽 제품이 가려지지 않게 함 */}
      <mesh ref={glassRef} geometry={glass} renderOrder={1}>
        <meshStandardMaterial
          color="#dfe9ee"
          transparent
          opacity={GLASS_OPACITY}
          roughness={0.06}
          envMapIntensity={2}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <lineSegments ref={edgesRef} geometry={edges} renderOrder={2}>
        <lineBasicMaterial color="#e8f1f5" transparent opacity={EDGE_OPACITY} depthWrite={false} />
      </lineSegments>
    </group>
  )
}
