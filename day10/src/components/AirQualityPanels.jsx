import { useLayoutEffect, useRef } from 'react';
import { GRADES, gradeOf, HIGHLIGHT } from '../lib/airQuality.js';

const OFFSET = 16;

export function Legend() {
  return (
    <aside className="panel legend">
      <strong>
        미세먼지 PM10 <small>㎍/㎥</small>
      </strong>
      <ul>
        {GRADES.map(({ label, range, color }) => (
          <li key={label}>
            <i style={{ background: color }} />
            {label}
            <span>{range}</span>
          </li>
        ))}
        <li>
          <i style={{ background: HIGHLIGHT.color }} />
          {HIGHLIGHT.name}
        </li>
      </ul>
      <small>출처: 한국환경공단 에어코리아</small>
    </aside>
  );
}

export function ErrorBanner({ error, hasData }) {
  return (
    <div className="error-banner" role="alert">
      미세먼지 데이터를 받지 못했습니다: {error}
      {hasData && ' · 마지막으로 저장된 값을 표시합니다'}
    </div>
  );
}

// 마우스를 따라다니는 패널. 화면 가장자리에서는 안쪽으로 밀어 넣는다.
export function HoverPanel({ hover: { name, x, y }, air }) {
  const ref = useRef();
  const grade = gradeOf(air?.pm10);

  useLayoutEffect(() => {
    const { offsetWidth, offsetHeight, style } = ref.current;
    const left = Math.min(x + OFFSET, window.innerWidth - offsetWidth - 8);
    const top = y + OFFSET + offsetHeight > window.innerHeight - 8 ? y - OFFSET - offsetHeight : y + OFFSET;
    style.transform = `translate(${left}px, ${top}px)`;
  });

  return (
    <div ref={ref} className="panel hover-panel">
      <strong>{name}</strong>
      {air ? (
        <dl>
          <dt>미세먼지</dt>
          <dd>
            {air.pm10} ㎍/㎥ <b style={{ color: grade.color }}>{grade.label}</b>
          </dd>
          <dt>초미세먼지</dt>
          <dd>{air.pm25 == null ? '정보 없음' : `${air.pm25} ㎍/㎥`}</dd>
          <dt>측정 시각</dt>
          <dd>{air.time}</dd>
        </dl>
      ) : (
        <p>측정값이 없습니다</p>
      )}
    </div>
  );
}
