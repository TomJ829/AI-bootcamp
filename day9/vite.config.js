import { statSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 모델을 바꿀 때는 src/components/Product.jsx의 import 경로도 함께 변경
const MODEL_FILE = new URL('./models/salomon_xt6_sneaker_photo_scan_compressed.glb', import.meta.url)

export default defineConfig({
  plugins: [react()],
  define: {
    // 로딩 진행률의 분모. 서버가 파일을 압축해 보내면 Content-Length와
    // 실제 크기가 달라지므로 빌드할 때 원본 크기를 넣어 둠
    __MODEL_BYTES__: statSync(MODEL_FILE).size,
  },
})
