import { useEffect } from 'react'
import { goBy, goToFirst, goToLast, isMoving } from './navigation.js'

const WHEEL_GESTURE_GAP = 150 // 이 시간(ms) 이상 휠이 멈췄다 움직이면 새로운 스크롤로 봄
const SWIPE_DISTANCE = 30

// 휠, 터치, 키보드 입력을 "섹션 한 칸 이동"으로 변환. 입력의 세기나 양은 무시함
export default function useSectionInput() {
  useEffect(() => {
    let lastWheelTime = -Infinity
    let wheelLevel = 0

    const onWheel = (event) => {
      if (event.ctrlKey) return // 브라우저 확대/축소
      event.preventDefault()

      const amount = Math.abs(event.deltaY)
      if (amount < 1 || amount < Math.abs(event.deltaX)) return

      // 트랙패드는 손을 뗀 뒤에도 점점 약해지는 관성 신호를 보냄.
      // 신호가 끊겼다 오거나 갑자기 세질 때만 새 스크롤로 인정
      const now = performance.now()
      const isNewGesture =
        now - lastWheelTime > WHEEL_GESTURE_GAP || (amount > 20 && amount > wheelLevel * 2.5)
      lastWheelTime = now
      wheelLevel = isNewGesture ? amount : wheelLevel * 0.7 + amount * 0.3

      if (isNewGesture && !isMoving()) goBy(Math.sign(event.deltaY))
    }

    let touch = null
    const onTouchStart = (event) => {
      const { clientX, clientY } = event.touches[0]
      touch = event.touches.length === 1 ? { x: clientX, y: clientY } : null
    }
    const onTouchMove = (event) => {
      if (!touch) return
      const dx = event.touches[0].clientX - touch.x
      const dy = event.touches[0].clientY - touch.y
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        touch = null // 가로로 밀면 제품 회전
      } else if (Math.abs(dy) > SWIPE_DISTANCE) {
        touch = null // 손가락을 뗄 때까지 한 번만 이동
        goBy(-Math.sign(dy))
      }
    }

    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // 색상 버튼의 방향키, 링크의 스페이스 등 원래 동작을 유지
      const onInput = event.target.closest?.('input')
      const onControl = event.target.closest?.('a, button, input')
      const action = {
        PageDown: () => goBy(1),
        PageUp: () => goBy(-1),
        Home: goToFirst,
        End: goToLast,
        ...(!onInput && {
          ArrowDown: () => goBy(1),
          ArrowUp: () => goBy(-1),
        }),
        ...(!onControl && { ' ': () => goBy(event.shiftKey ? -1 : 1) }),
      }[event.key]
      if (!action) return
      event.preventDefault()
      if (!event.repeat) action()
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}
