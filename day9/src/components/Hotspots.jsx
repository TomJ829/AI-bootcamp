import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { Raycaster, Vector3 } from 'three'
import { isMoving } from '../navigation.js'

const HIT_RADIUS = 22 // 마우스를 인식하는 반지름(px)
const TOOLTIP_WIDTH = 240
const TOOLTIP_GAP = 28 // 핫스팟 중심에서 설명 상자까지의 거리(px)

const raycaster = new Raycaster()
raycaster.firstHitOnly = true
const world = new Vector3()
const direction = new Vector3()

function Hotspot({ spot, model, open, onOpen, onClose }) {
  const hitRef = useRef(null)
  const markerRef = useRef(null)
  const visible = useRef(false)

  useFrame(({ camera, size }) => {
    const hit = hitRef.current
    const marker = markerRef.current
    if (!marker) return
    hit.getWorldPosition(world)

    // 화면에서 항상 같은 크기로 인식되도록 거리에 맞춰 판정 영역을 조절
    const distance = camera.position.distanceTo(world)
    const unitsPerPixel =
      (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / size.height
    hit.scale.setScalar(HIT_RADIUS * unitsPerPixel)

    // 카메라에서 핫스팟으로 광선을 쏘아 신발에 가려졌는지 확인
    let shown = false
    if (!isMoving()) {
      raycaster.set(camera.position, direction.subVectors(world, camera.position).normalize())
      raycaster.far = distance - 0.01
      shown = raycaster.intersectObject(model, true).length === 0
    }
    if (shown !== visible.current) {
      visible.current = shown
      marker.dataset.visible = shown
      if (!shown) onClose()
    }

    // 설명 상자는 오른쪽에 두고, 자리가 모자라면 더 넓은 쪽에 맞춤
    const x = ((world.project(camera).x + 1) / 2) * size.width
    const right = size.width - x - TOOLTIP_GAP - 12
    const left = x - TOOLTIP_GAP - 12
    const onRight = right >= TOOLTIP_WIDTH || right >= left
    marker.dataset.side = onRight ? 'right' : 'left'
    marker.style.setProperty(
      '--tooltip-width',
      `${Math.round(Math.max(120, Math.min(TOOLTIP_WIDTH, onRight ? right : left)))}px`,
    )
  })

  const openIfVisible = () => {
    if (visible.current) onOpen()
  }

  return (
    <group position={spot.position}>
      {/* 보이지 않는 판정 영역. 레이캐스팅은 visible과 관계없이 동작함 */}
      <mesh
        ref={hitRef}
        visible={false}
        onPointerMove={(e) => e.pointerType === 'mouse' && e.buttons === 0 && openIfVisible()}
        onPointerOut={(e) => e.pointerType === 'mouse' && onClose()}
        onClick={openIfVisible}
      >
        <sphereGeometry args={[1, 12, 8]} />
      </mesh>
      <Html className="hotspot-anchor" zIndexRange={open ? [20, 20] : [10, 10]}>
        <div ref={markerRef} className="hotspot" data-visible="false" data-open={open}>
          <button
            type="button"
            className="hotspot-dot"
            aria-label={`${spot.title} 설명`}
            aria-describedby={`hotspot-${spot.id}`}
            onFocus={onOpen}
            onBlur={onClose}
          />
          <span className="hotspot-ripple" />
          <span className="hotspot-ripple" />
          <span className="hotspot-ripple" />
          <div id={`hotspot-${spot.id}`} className="hotspot-tooltip" role="tooltip">
            <strong>{spot.title}</strong>
            <p>{spot.body}</p>
          </div>
        </div>
      </Html>
    </group>
  )
}

export default function Hotspots({ spots, model, dragging }) {
  const gl = useThree((state) => state.gl)
  const [openId, setOpenId] = useState(null)
  const close = (id) => setOpenId((current) => (current === id ? null : current))

  // 드래그를 시작하거나 핫스팟이 아닌 곳을 누르면 설명을 닫음
  useEffect(() => {
    if (dragging) setOpenId(null)
  }, [dragging])

  useEffect(() => {
    gl.domElement.style.cursor = openId ? 'pointer' : ''
  }, [gl, openId])

  return spots.map((spot) => (
    <Hotspot
      key={spot.id}
      spot={spot}
      model={model}
      open={openId === spot.id}
      onOpen={() => setOpenId(spot.id)}
      onClose={() => close(spot.id)}
    />
  ))
}
