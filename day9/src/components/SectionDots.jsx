import { useSyncExternalStore } from 'react'
import { getTarget, goTo, onNavigate } from '../navigation.js'
import { STEPS } from '../steps.js'

export default function SectionDots() {
  const current = useSyncExternalStore(onNavigate, getTarget)

  return (
    <nav className="dots" aria-label="섹션 이동">
      {STEPS.map((step, i) => (
        <button
          key={step.id}
          type="button"
          className="dot"
          title={step.title}
          aria-label={step.title}
          aria-current={i === current ? 'true' : undefined}
          onClick={() => goTo(i)}
        />
      ))}
    </nav>
  )
}
