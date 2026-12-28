import { Suspense, useCallback, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import CameraRig from './components/CameraRig.jsx'
import ColorPicker from './components/ColorPicker.jsx'
import DisplayCase from './components/DisplayCase.jsx'
import Gallery from './components/Gallery.jsx'
import LoadingOverlay from './components/LoadingOverlay.jsx'
import ModelErrorBoundary from './components/ModelErrorBoundary.jsx'
import Product from './components/Product.jsx'
import SectionDots from './components/SectionDots.jsx'
import Sections from './components/Sections.jsx'
import StudioEnvironment from './components/StudioEnvironment.jsx'
import { DEFAULT_COLOR } from './colors.js'

export default function App() {
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('loading')
  const supportPoints = useRef([]) // 제품이 상판에 닿는 높이를 구할 때 쓰는 바깥쪽 점들
  const caseOpacity = useRef(1) // 드래그로 돌리는 동안 유리 덮개를 투명하게 하는 값
  const stopDragging = () => setDragging(false)
  const handleReady = useCallback(() => setStatus('ready'), [])

  return (
    <>
      <div className="stage">
        {/* flat: 톤 매핑을 꺼서 지정한 색상이 그대로 보이게 함
            pan-y: 터치로 세로로 밀면 섹션 이동, 가로로 밀면 제품 회전 */}
        <Canvas
          flat
          gl={{ localClippingEnabled: true }}
          shadows="percentage"
          camera={{ fov: 30 }}
          style={{ touchAction: 'pan-y pinch-zoom' }}
          onPointerDown={(e) => e.button === 0 && setDragging(true)}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
          onLostPointerCapture={stopDragging}
        >
          <StudioEnvironment />
          <Gallery />
          <ModelErrorBoundary onError={() => setStatus('error')}>
            <Suspense fallback={null}>
              <DisplayCase opacity={caseOpacity} />
              <CameraRig supportPoints={supportPoints} caseOpacity={caseOpacity}>
                <Product
                  color={color}
                  dragging={dragging}
                  supportPoints={supportPoints}
                  onProgress={setProgress}
                  onReady={handleReady}
                />
              </CameraRig>
            </Suspense>
          </ModelErrorBoundary>
        </Canvas>
      </div>
      <LoadingOverlay status={status} progress={progress} />
      <Sections
        colorPicker={<ColorPicker value={color} onChange={setColor} />}
        credit={
          <footer className="credit">
            3D 모델:{' '}
            <a href="https://sketchfab.com/3d-models/salomon-xt6-sneaker-photo-scan-717a18bd58544842afbabc81523cda77">
              Salomon XT6 Sneaker Photo Scan
            </a>{' '}
            (Renderedbyzhai), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, 색상,
            밝기 수정 및 경량화
            <br />
            진열장:{' '}
            <a href="https://sketchfab.com/3d-models/display-case-maya-19640c7b26794f2f9115c06dae817650">
              Display case Maya
            </a>{' '}
            (<a href="https://sketchfab.com/RCraig">Robert Craig</a>),{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, 크기 및 재질 수정
            <br />
            Salomon과 관련 없는 개인 프로젝트입니다.
          </footer>
        }
      />
      <SectionDots />
    </>
  )
}
