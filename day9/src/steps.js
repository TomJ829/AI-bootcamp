// 섹션별 문구와 카메라 구도. 항목을 추가하면 섹션도 함께 늘어남
//
// camera: 이 섹션에 도착했을 때의 구도
//   azimuth   제품을 도는 각도(라디안). 0 = 정면, PI/2 = 옆면. 2*PI를 더하면 한 바퀴 돌아서 도착
//   elevation 카메라 높이 각도. 음수면 아래에서 올려다봄
//   distance  [가로 화면, 세로 화면] 카메라와 제품의 거리. 작을수록 클로즈업
//   target    카메라가 바라보는 부위 [x, y, z] (제품 중심이 원점, 앞코가 +z, 길이 2.4)
//   lean      제품을 옆으로 눕히는 각도(라디안). 밑창을 보여줄 때 사용
//   hover     제품을 상판에서 띄우는 높이
//   shift     가로 화면에서 제품을 오른쪽으로 미는 정도 (0 = 가운데, 화면 너비 비율)
// enter: 이전 섹션에서 넘어올 때의 움직임. 되돌아갈 때는 같은 움직임을 거꾸로 재생
//   duration 전환 시간(ms)
//   roll 기울기, lift 떠오름, swoop 카메라가 위아래로 휘는 정도, pull 카메라가 잠깐 물러나는 거리
const FIRST_VIEW = {
  elevation: 0.2,
  distance: [6.4, 8.4],
  target: [0, 0.3, 0],
  shift: 0,
}

export const STEPS = [
  {
    id: 'intro',
    title: 'Salomon XT-6',
    body: '산길을 달리던 트레일 러닝화, 이제 도심의 일상까지 함께합니다.',
    camera: { ...FIRST_VIEW, azimuth: 0 },
  },
  {
    id: 'feature-1',
    title: '한 번에 조이는 끈',
    body: '묶을 필요 없이 당겨서 고정하는 퀵레이스로 빠르게 신고 벗을 수 있습니다.',
    camera: {
      azimuth: 1.35,
      elevation: 0.24,
      distance: [5.4, 9],
      target: [0, 0.2, 0],
      shift: 0.2,
    },
    enter: { duration: 1000, roll: -0.14, lift: 0.12, swoop: 0, pull: 0 },
  },
  {
    id: 'feature-2',
    title: '지면을 붙잡는 밑창',
    body: '깊게 파인 돌기가 흙길과 젖은 길에서도 안정적인 접지를 돕습니다.',
    camera: {
      azimuth: 1.25,
      elevation: 0.18,
      distance: [4.1, 6.2],
      target: [0, 0.2, 0.35],
      lean: 1.2,
      hover: 0.15,
      shift: 0.22,
    },
    enter: { duration: 1000, roll: 0, lift: 0.1, swoop: 0.1, pull: 0.4 },
  },
  {
    id: 'color',
    title: '색상',
    body: '마음에 드는 색상을 골라보세요. 제품에 바로 적용됩니다.',
    camera: {
      azimuth: Math.PI * 2 - 1.05,
      elevation: 0.42,
      distance: [7, 10.6],
      target: [0, 0.1, 0],
      shift: 0,
    },
    enter: { duration: 1000, roll: -0.14, lift: 0.12, swoop: 0.2, pull: 1.8 },
  },
  {
    id: 'outro',
    title: '다음 걸음으로',
    body: '산길에서도 도심에서도, 당신의 걸음에 늘 함께합니다.',
    camera: { ...FIRST_VIEW, azimuth: Math.PI * 2 },
    enter: { duration: 1000, roll: 0.1, lift: 0.08, swoop: -0.1, pull: 0 },
  },
]
