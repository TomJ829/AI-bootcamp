import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PresentationControls } from '@react-three/drei'
import { MathUtils, Vector3 } from 'three'
import StudioLights from './StudioLights.jsx'
import { SURFACE_Y } from '../exhibit.js'
import { getTransition } from '../navigation.js'
import { STEPS } from '../steps.js'

// 전환 시간(0~1) 중 각 움직임이 일어나는 구간. 회전은 빠르게 끝나고 접근은 끝까지 서서히 이어짐
const TURN_RANGE = [0, 0.65]
const APPROACH_RANGE = [0, 1]

const DRAG_TILT_RANGE = [-Math.PI / 3.6, Math.PI / 3.6] // 위아래로 돌릴 수 있는 범위
const DRAG_FOLLOW = 0.12 // 드래그를 따라오는 시간(초). 작을수록 즉각적
const DRAG_RETURN = 0.13 // 놓았을 때 원래 각도로 돌아가는 시간(초). 작을수록 빠름
const COVER_FADE = [0.04, 0.28] // 유리 덮개가 사라지기 시작하고 다 사라지는 드래그 각도(라디안)
const PORTRAIT_LIFT = 0.16 // 세로 화면에서 문구 위로 제품을 올리는 정도 (화면 높이 비율)

const point = new Vector3()

// 섹션을 건너뛸 때는 여러 바퀴 돌지 않고 가까운 쪽으로 회전
function getNearestAngle(from, to) {
  return from + MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI
}

// 화면이 좁을수록 카메라를 뒤로 물려 제품이 잘리지 않게 함
function getDistance(camera, aspect) {
  return aspect > 1
    ? camera.distance[0] * Math.max(1, 1.75 / aspect)
    : camera.distance[1] * Math.max(0.6, 0.5625 / aspect)
}

export default function CameraRig({ supportPoints, caseOpacity, children }) {
  const lightsRef = useRef(null)
  const facingRef = useRef(null)
  const unfacingRef = useRef(null)
  const poseRef = useRef(null)
  const shadowKey = useRef('')

  useFrame(({ camera, size, gl }) => {
    // 모든 값이 전환 진행도 하나로 정해지므로 이전 섹션으로 가면 같은 경로로 되돌아감
    const { low, high, t, motion } = getTransition()
    const from = STEPS[low].camera
    const to = STEPS[high].camera
    const toAzimuth =
      high - low === 1 ? to.azimuth : getNearestAngle(from.azimuth, to.azimuth)

    const turnT = MathUtils.smootherstep(t, ...TURN_RANGE)
    const arc = Math.sin(turnT * Math.PI)
    const azimuth = MathUtils.lerp(from.azimuth, toAzimuth, turnT)
    const elevation =
      MathUtils.lerp(from.elevation, to.elevation, turnT) + motion.swoop * arc

    const approachT = MathUtils.smoothstep(t, ...APPROACH_RANGE)
    const mix = (a, b) => MathUtils.lerp(a, b, approachT)
    const aspect = size.width / size.height
    const distance =
      mix(getDistance(from, aspect), getDistance(to, aspect)) + motion.pull * arc
    const [tx, ty, tz] = from.target.map((value, i) => mix(value, to.target[i]))

    camera.position.set(
      tx + distance * Math.cos(elevation) * Math.sin(azimuth),
      ty + distance * Math.sin(elevation),
      tz + distance * Math.cos(elevation) * Math.cos(azimuth),
    )
    camera.lookAt(tx, ty, tz)

    // 구도는 그대로 두고 화면 안에서의 위치만 옮김
    const shiftX = aspect > 1 ? MathUtils.lerp(from.shift, to.shift, turnT) : 0
    const shiftY = aspect > 1 ? 0 : PORTRAIT_LIFT
    camera.setViewOffset(
      size.width,
      size.height,
      -shiftX * size.width,
      shiftY * size.height,
      size.width,
      size.height,
    )

    // 3점 조명은 카메라를 따라 돌아 보이는 면이 밝게 유지됨
    lightsRef.current.rotation.y = azimuth

    // 카메라가 어느 쪽에 있든 드래그와 기울기가 화면 기준으로 움직이도록 축을 카메라에 맞춤
    facingRef.current.rotation.set(0, azimuth, motion.roll * arc, 'YXZ')
    unfacingRef.current.rotation.y = -azimuth
    poseRef.current.rotation.z = MathUtils.lerp(from.lean ?? 0, to.lean ?? 0, turnT)

    // 돌린 제품이 유리에 부딪혀 보이지 않도록 돌린 만큼 덮개를 투명하게 함
    const drag = unfacingRef.current.parent.rotation
    caseOpacity.current = 1 - MathUtils.smoothstep(Math.hypot(drag.x, drag.y), ...COVER_FADE)

    // 어떤 각도로 돌려도 상판을 뚫지 않도록, 가장 낮은 점을 상판 높이에 맞춤
    const facing = facingRef.current
    facing.position.y = 0
    facing.updateMatrixWorld(true)
    let lowest = Infinity
    for (const support of supportPoints.current) {
      lowest = Math.min(lowest, point.copy(support).applyMatrix4(poseRef.current.matrixWorld).y)
    }
    const hover = MathUtils.lerp(from.hover ?? 0, to.hover ?? 0, turnT) + motion.lift * arc
    facing.position.y = SURFACE_Y - lowest + hover

    // 제품이나 조명이 움직였을 때만 그림자를 다시 그려 그래픽 부담을 줄임
    facing.updateMatrixWorld(true)
    const key = [azimuth, ...poseRef.current.matrixWorld.elements]
      .map((value) => value.toFixed(4))
      .join()
    gl.shadowMap.autoUpdate = false
    if (key !== shadowKey.current) {
      shadowKey.current = key
      gl.shadowMap.needsUpdate = true
    }
  })

  return (
    <>
      <group ref={lightsRef}>
        <StudioLights />
      </group>
      <group ref={facingRef}>
        {/* global: 제품 바깥을 드래그해도 회전, snap: 놓으면 섹션의 구도로 돌아옴 */}
        <PresentationControls
          global
          snap={DRAG_RETURN}
          damping={DRAG_FOLLOW}
          speed={1.5}
          polar={DRAG_TILT_RANGE}
        >
          <group ref={unfacingRef}>
            <group ref={poseRef}>{children}</group>
          </group>
        </PresentationControls>
      </group>
    </>
  )
}
