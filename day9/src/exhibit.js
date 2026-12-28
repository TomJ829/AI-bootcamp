// 전시 공간의 치수. 제품 중심이 원점, 제품 길이 2.4 기준
export const CASE_SCALE = 0.36 // 진열장 크기. 제품이 꼭 맞게 들어가는 정도
export const CASE_TOP = 4.74 // 진열장 원본 단위로 바닥부터 상판 윗면까지의 높이

export const SURFACE_Y = -0.51 // 제품이 놓이는 상판 높이
export const FLOOR_Y = SURFACE_Y - CASE_TOP * CASE_SCALE
export const BACKGROUND = '#0d0c0b'
