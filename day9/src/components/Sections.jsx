import { useEffect, useRef } from 'react'
import { MathUtils } from 'three'
import { getTransition, goTo, isMoving, onNavigate } from '../navigation.js'
import { STEPS } from '../steps.js'
import useSectionInput from '../useSectionInput.js'

export default function Sections({ colorPicker, credit }) {
  const mainRef = useRef(null)
  useSectionInput()

  // 전환이 진행되는 동안에만 글자 위치를 갱신
  useEffect(() => {
    let frame = 0
    const update = () => {
      const { low, high, t } = getTransition()
      const eased = MathUtils.smootherstep(t, 0, 1)
      Array.from(mainRef.current.children).forEach((section, i) => {
        // 출발 섹션과 도착 섹션만 움직이고 나머지는 화면 밖에 둠
        let offset = i < high ? -1 : 1
        if (i === high) offset = 1 - eased
        else if (i === low) offset = -eased
        section.style.setProperty('--offset', offset.toFixed(4))
      })
      if (isMoving()) frame = requestAnimationFrame(update)
    }
    const start = () => {
      cancelAnimationFrame(frame)
      update()
    }
    start()
    const unsubscribe = onNavigate(start)
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
    }
  }, [])

  return (
    <main ref={mainRef} className="sections">
      {STEPS.map((step, i) => {
        const Heading = i === 0 ? 'h1' : 'h2'
        return (
          <section
            key={step.id}
            id={step.id}
            className={`section${step.camera.shift ? '' : ' section-narrow'}`}
            style={{ '--offset': i === 0 ? 0 : 1 }}
            onFocus={() => goTo(i)} // Tab 키로 들어온 요소가 화면에 보이도록 이동
          >
            <div className="section-content">
              <Heading>{step.title}</Heading>
              <p>{step.body}</p>
              {step.id === 'color' && colorPicker}
            </div>
            {step.id === 'outro' && credit}
          </section>
        )
      })}
    </main>
  )
}
