// status: 'loading' | 'ready' | 'error'
export default function LoadingOverlay({ status, progress }) {
  if (status === 'ready') return null

  if (status === 'error') {
    return (
      <div className="loading" role="alert">
        <p>3D 모델을 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>
      </div>
    )
  }

  const percent = Math.floor(progress * 100)
  return (
    <div className="loading">
      <p className="loading-percent">{percent}%</p>
      <div
        className="loading-track"
        role="progressbar"
        aria-label="3D 모델 불러오는 중"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="loading-bar" style={{ transform: `scaleX(${progress})` }} />
      </div>
    </div>
  )
}
