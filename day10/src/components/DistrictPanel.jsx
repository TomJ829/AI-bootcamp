import { useState } from 'react';
import { gradeOf } from '../lib/airQuality.js';
import { weatherOf } from '../lib/districtInfo.js';

const WIDTH = 272;
const HEIGHT = 150;
const PLOT = { left: 40, right: 262, top: 24, bottom: 124 };
const TICK_STEPS = [2000, 5000, 10000, 20000, 50000];

const inTenThousands = (value) => `${+(value / 10000).toFixed(1)}만`;

// 연도별 인구 꺾은선 그래프. 변화가 보이도록 세로축은 0이 아니라 자료의 범위에 맞춘다.
function PopulationChart({ rows }) {
  const [hovered, setHovered] = useState(null);
  const values = rows.map(({ value }) => value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = TICK_STEPS.find((s) => (high - low) / s <= 3) ?? 100000;
  const start = Math.floor(low / step) * step;
  const end = Math.ceil(high / step) * step;
  const ticks = Array.from({ length: Math.round((end - start) / step) + 1 }, (_, i) => start + i * step);

  const x = (i) => PLOT.left + 6 + (i / (rows.length - 1)) * (PLOT.right - PLOT.left - 18);
  const y = (value) => PLOT.bottom - ((value - start) / (end - start)) * (PLOT.bottom - PLOT.top);
  const active = hovered ?? rows.length - 1;
  const { year, value } = rows[active];

  const onPointerMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * WIDTH;
    const nearest = rows.reduce((best, _, i) => (Math.abs(x(i) - position) < Math.abs(x(best) - position) ? i : best), 0);
    setHovered(nearest);
  };

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`연도별 인구: ${rows.map((row) => `${row.year}년 ${row.value.toLocaleString()}명`).join(', ')}`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setHovered(null)}
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="grid" x1={PLOT.left} x2={PLOT.right} y1={y(tick)} y2={y(tick)} />
          <text x={PLOT.left - 6} y={y(tick)} textAnchor="end" dominantBaseline="central">
            {inTenThousands(tick)}
          </text>
        </g>
      ))}
      {rows.map((row, i) => (
        (i === 0 || i === rows.length - 1 || i === Math.floor(rows.length / 2)) && (
          <text key={row.year} x={x(i)} y={HEIGHT - 8} textAnchor="middle">
            {row.year}
          </text>
        )
      ))}
      <line className="crosshair" x1={x(active)} x2={x(active)} y1={PLOT.top} y2={PLOT.bottom} />
      <polyline className="trend" points={rows.map((row, i) => `${x(i)},${y(row.value)}`).join(' ')} />
      <circle className="marker" cx={x(active)} cy={y(value)} r={5} />
      <text className="reading" x={PLOT.right} y={10} textAnchor="end">
        {year}년 {value.toLocaleString()}명
      </text>
    </svg>
  );
}

const Dummy = () => <em className="dummy">예시</em>;

export default function DistrictPanel({ name, population, onClose }) {
  const rows = population.population[name];
  const { weather, temperature, pm10, pm25 } = weatherOf(name);
  const grade = gradeOf(pm10);
  const first = rows[0];
  const last = rows.at(-1);
  const change = ((last.value - first.value) / first.value) * 100;

  return (
    <aside className="panel district-panel" aria-label={`${name} 정보`}>
      <button type="button" className="close-button" aria-label="닫기" onClick={onClose}>
        ✕
      </button>
      <h2>
        {name} <small>대구광역시</small>
      </h2>

      <h3>인구</h3>
      <p className="population">
        {last.value.toLocaleString()}명{' '}
        <small>
          {first.year}년보다 {Math.abs(change).toFixed(1)}% {change < 0 ? '감소' : '증가'}
        </small>
      </p>
      <PopulationChart key={name} rows={rows} />
      <small>출처: {population.source}</small>

      <h3>
        날씨·대기 <Dummy />
      </h3>
      <dl>
        <dt>날씨</dt>
        <dd>{weather}</dd>
        <dt>기온</dt>
        <dd>{temperature.toFixed(1)}℃</dd>
        <dt>미세먼지</dt>
        <dd>
          <i style={{ background: grade.color }} />
          {pm10} ㎍/㎥ {grade.label}
        </dd>
        <dt>초미세먼지</dt>
        <dd>{pm25} ㎍/㎥</dd>
      </dl>
      <small>날씨·대기 값은 실제 관측값이 아닌 더미 데이터입니다.</small>
    </aside>
  );
}
