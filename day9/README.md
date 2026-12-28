# 3D 제품 쇼케이스

어두운 전시실의 유리 진열장에 놓인 신발을 둘러보는 3D 제품 소개 페이지입니다.

완성된 페이지: https://tomj829.github.io/3d-showcase/ (배포는 [3d-showcase](https://github.com/TomJ829/3d-showcase) 저장소에서 하며, 이 폴더는 배포하지 않습니다.)

![첫 화면](docs/screenshot.png)

## 기능

- **섹션 이동**: 스크롤, 스와이프, 키보드, 오른쪽 점으로 한 섹션씩 이동하며 카메라가 제품 주위를 돕니다.
- **드래그 회전**: 제품을 상하좌우로 돌려보고, 놓으면 원래 각도로 돌아옵니다.
- **핫스팟**: 신발끈, 바닥, 패드의 흰 점에 마우스를 올리면 설명이 나옵니다. 터치 화면에서는 누르면 열립니다.
- **색상 변경**: 그레이, 화이트, 브라운, 블랙으로 부드럽게 바뀝니다.
- **조명과 그림자**: 제품 위 조명과 3점 조명, 방향에 맞는 그림자를 표현합니다.
- **로딩 진행률**: 모델을 불러오는 동안 퍼센트를 표시합니다.

## 사용 기술

React, Vite, three.js, @react-three/fiber, @react-three/drei

## 실행 방법

Node.js 22.12 이상이 필요합니다.

```bash
cd day9
npm install
npm run dev
```

브라우저에서 http://localhost:5173 을 엽니다. 배포용 빌드는 `npm run build`로 만들며 `dist` 폴더에 생성됩니다.

## 수정할 때 볼 파일

| 파일 | 내용 |
|---|---|
| `src/steps.js` | 섹션 문구, 카메라 구도, 전환 시간 |
| `src/colors.js` | 색상 목록과 기본 색상 |
| `src/hotspots.js` | 핫스팟 위치와 설명 |
| `src/exhibit.js` | 진열장 크기와 배경색 |
| `src/components/Gallery.jsx` | 제품 위 조명과 바닥 |
| `src/components/StudioLights.jsx` | 3점 조명 |

## 저작권 및 출처

이 프로젝트의 3D 모델은 아래 작품을 수정해 사용했습니다. 모델을 다시 사용하거나 배포할 때도 출처를 표시해야 합니다.

| 작품 | 제작자 | 라이선스 | 수정한 내용 |
|---|---|---|---|
| [Salomon XT6 Sneaker Photo Scan](https://sketchfab.com/3d-models/salomon-xt6-sneaker-photo-scan-717a18bd58544842afbabc81523cda77) | Renderedbyzhai | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 색상과 밝기 수정, 경량화 |
| [Display case Maya](https://sketchfab.com/3d-models/display-case-maya-19640c7b26794f2f9115c06dae817650) | [Robert Craig](https://sketchfab.com/RCraig) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 크기와 재질 수정, 상판 추가 |

Salomon과 XT-6의 이름, 로고, 상표에 대한 권리는 해당 권리자에게 있습니다. 이 프로젝트는 Salomon과 관련이 없는 개인 프로젝트입니다.
