// 그림자를 만드는 조명의 공통 설정. 진열장 안쪽만 담아 그림자를 또렷하게 함
const SHADOW = {
  castShadow: true,
  'shadow-mapSize': [1024, 1024],
  'shadow-camera-left': -3.4,
  'shadow-camera-right': 3.4,
  'shadow-camera-top': 3.4,
  'shadow-camera-bottom': -3.4,
  'shadow-camera-near': 0.5,
  'shadow-camera-far': 14,
  'shadow-radius': 4,
  'shadow-bias': -0.0005,
  'shadow-normalBias': 0.02,
}

// 제품 사진 스튜디오의 3점 조명. CameraRig 안에서 카메라와 함께 돌아
// 어느 각도에서 보든 주 조명은 앞, 윤곽 조명은 뒤에 있음 (카메라 방향이 +z)
// 어두운 전시실에서 제품 위 조명이 돋보이도록 세기를 낮춤
export default function StudioLights() {
  return (
    <>
      {/* 주 조명: 왼쪽 앞 위에서 형태와 명암을 만듦 */}
      <directionalLight position={[-3, 4, 4]} intensity={0.95} color="#fffaf3" {...SHADOW} />
      {/* 보조 조명: 반대쪽에서 약하게 비춰 그늘을 풀어 줌. 그림자가 겹치지 않게 만들지 않음 */}
      <directionalLight position={[4, 1.5, 3]} intensity={0.7} color="#f1f5ff" />
      {/* 윤곽 조명: 뒤쪽 위에서 가장자리를 밝혀 배경과 분리 */}
      <directionalLight position={[2, 4, -5]} intensity={0.9} {...SHADOW} />
    </>
  )
}
