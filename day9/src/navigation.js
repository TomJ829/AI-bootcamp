import { STEPS } from './steps.js'

// 현재 섹션과 전환 진행도를 관리. 진행도는 스크롤 양이 아니라 시간으로만 정해짐
const LAST = STEPS.length - 1

// 두 칸 이상 건너뛸 때의 움직임. 중간 섹션을 거치지 않고 목적지로 바로 감
const JUMP = { duration: 1000, roll: 0.1, lift: 0.1, swoop: 0, pull: 0.5 }

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set()

let from = 0
let to = 0
let startTime = 0
let duration = 0

const getMotion = (low, high) => (high - low === 1 ? STEPS[high].enter : JUMP)

export function isMoving() {
  return performance.now() - startTime < duration
}

// 전환 상태. t는 low 섹션(0)에서 high 섹션(1)까지의 진행도.
// 위로 갈 때는 t가 1에서 0으로 줄어 같은 움직임을 거꾸로 재생함
export function getTransition() {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const elapsed = isMoving() ? (performance.now() - startTime) / duration : 1
  return { low, high, t: to >= from ? elapsed : 1 - elapsed, motion: getMotion(low, high) }
}

// 전환 중에는 새 이동을 받지 않아 스크롤 한 번에 한 섹션씩만 움직임
export function goTo(index) {
  const next = Math.min(Math.max(index, 0), LAST)
  if (isMoving() || next === to) return

  from = to
  to = next
  const motion = getMotion(Math.min(from, to), Math.max(from, to))
  duration = reducedMotion.matches ? 0 : motion.duration
  startTime = performance.now()
  listeners.forEach((listener) => listener())
}

// 멈춰 있거나 이동 중인 목적지 섹션
export const getTarget = () => to

export const goBy = (direction) => goTo(to + direction)
export const goToFirst = () => goTo(0)
export const goToLast = () => goTo(LAST)

export function onNavigate(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
