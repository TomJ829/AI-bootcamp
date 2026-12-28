import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Bvh } from '@react-three/drei'
import { Box3, Color, IcosahedronGeometry, Raycaster, Vector3 } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from '../../models/salomon_xt6_sneaker_photo_scan_compressed.glb?url'
import { HOTSPOTS } from '../hotspots.js'
import Hotspots from './Hotspots.jsx'

const MODEL_SIZE = 2.4 // 모델의 가장 긴 변을 이 길이에 맞춤
const BRIGHTNESS = 1.4 // 스캔 텍스처가 어두워 밝기를 보정 (1이면 원본 그대로)
const COLOR_FADE = 0.18 // 색이 바뀌는 속도(초). 클수록 천천히 바뀌며, 약 4배의 시간이 지나면 거의 끝남
const ROUGHNESS = 0.55 // 표면 거칠기. 낮을수록 반사가 또렷함

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

// 압축된 모델(meshopt)을 풀 수 있도록 디코더 연결
const setupLoader = (loader) => loader.setMeshoptDecoder(MeshoptDecoder)

// 핫스팟 좌표를 모델 원본 좌표로 바꿔 광선을 쏘고, 닿은 표면 바로 위의 위치를 구함
function placeHotspots(model, scale, offset) {
  const toModel = (point) => new Vector3(...point).divideScalar(scale).sub(offset)
  model.updateMatrixWorld(true)

  return HOTSPOTS.map((spot) => {
    const origin = toModel(spot.from)
    const direction = toModel(spot.toward).sub(origin).normalize()
    const [hit] = new Raycaster(origin, direction).intersectObject(model, true)
    const surface = hit ? hit.point : toModel(spot.toward)
    const position = surface.clone().add(offset).multiplyScalar(scale)
    return { ...spot, position: position.addScaledVector(direction, -0.03) }
  })
}

// 여러 방향에서 가장 바깥에 있는 점만 추림. 제품을 어떻게 기울여도 이 점들 중 하나가 가장 낮음
function getSupportPoints(model, scale, offset) {
  const points = []
  model.traverse((child) => {
    if (!child.isMesh) return
    const { position } = child.geometry.attributes
    for (let i = 0; i < position.count; i += 3) {
      const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld)
      points.push(point.add(offset).multiplyScalar(scale))
    }
  })

  const directions = new IcosahedronGeometry(1, 3).attributes.position
  const support = new Set()
  const direction = new Vector3()
  for (let i = 0; i < directions.count; i++) {
    direction.fromBufferAttribute(directions, i)
    let best = points[0]
    let bestDot = -Infinity
    for (const point of points) {
      const dot = point.dot(direction)
      if (dot > bestDot) {
        bestDot = dot
        best = point
      }
    }
    support.add(best)
  }
  return [...support]
}

export default function Product({ color, dragging, supportPoints, onProgress, onReady }) {
  const gltf = useLoader(GLTFLoader, modelUrl, setupLoader, (event) => {
    onProgress(Math.min(event.loaded / __MODEL_BYTES__, 1))
  })

  // 원본 모델의 크기와 위치가 제각각이어도 중심을 원점에, 긴 변을 MODEL_SIZE에 맞춤
  const { model, scale, offset, spots, support } = useMemo(() => {
    const model = gltf.scene.clone()
    const box = new Box3().setFromObject(model, true)
    const size = box.getSize(new Vector3())
    const scale = MODEL_SIZE / Math.max(size.x, size.y, size.z)
    const offset = box.getCenter(new Vector3()).negate()
    model.traverse((child) => {
      if (!child.isMesh) return
      child.castShadow = true
      child.receiveShadow = true
    })
    const spots = placeHotspots(model, scale, offset)
    return { model, scale, offset, spots, support: getSupportPoints(model, scale, offset) }
  }, [gltf])

  useEffect(() => {
    model.traverse((child) => {
      if (!child.isMesh) return
      child.material.roughness = ROUGHNESS
    })
  }, [model])

  // 고른 색으로 매 프레임 조금씩 다가가 부드럽게 전환. 도중에 다른 색을 골라도 이어서 바뀜
  const targetColor = useMemo(() => new Color(color).multiplyScalar(BRIGHTNESS), [color])
  const currentColor = useRef(null)
  useFrame((_, delta) => {
    currentColor.current ??= targetColor.clone()
    const amount = reducedMotion.matches ? 1 : 1 - Math.exp(-delta / COLOR_FADE)
    currentColor.current.lerp(targetColor, amount)
    model.traverse((child) => {
      if (child.isMesh) child.material.color.copy(currentColor.current)
    })
  })

  useLayoutEffect(() => {
    supportPoints.current = support
  }, [supportPoints, support])

  useEffect(() => {
    onReady()
  }, [onReady])

  return (
    <group>
      <group scale={scale}>
        {/* Bvh: 삼각형이 많은 모델도 매 프레임 레이캐스팅할 수 있게 가속 */}
        <Bvh firstHitOnly>
          <group position={offset}>
            <primitive object={model} />
          </group>
        </Bvh>
      </group>
      <Hotspots spots={spots} model={model} dragging={dragging} />
    </group>
  )
}
