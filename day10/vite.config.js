import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// 인증키를 요청을 보내는 순간에만 붙인다. 주소를 바꾸는 rewrite에서 붙이면 오류 로그에 키가 그대로 찍힌다.
const withKey = (query) => (proxy) => {
  proxy.on('proxyReq', (proxyReq) => {
    proxyReq.path += `${proxyReq.path.includes('?') ? '&' : '?'}${query}`;
  });
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const key = env.VITE_AIRKOREA_KEY ?? '';
  const serviceKey = key.includes('%') ? key : encodeURIComponent(key);

  const cctvQuery = new URLSearchParams({
    type: 'all',
    cctvType: '4', // HLS(HTTPS)
    getType: 'json',
    // 대구광역시 전체를 감싸는 범위
    minX: '128.34',
    maxX: '128.95',
    minY: '35.6',
    maxY: '36.34',
  });

  return {
    plugins: [react()],
    server: {
      proxy: {
        // 인증키는 이 서버에서만 붙인다. 클라이언트 코드에서 import.meta.env로 읽으면 브라우저에 노출된다.
        '^/api/airkorea\\?': {
          target: 'https://apis.data.go.kr',
          changeOrigin: true,
          rewrite: (path) => path.replace('/api/airkorea', '/B552584/ArpltnStatsSvc/getCtprvnMesureLIst'),
          configure: withKey(`serviceKey=${serviceKey}`),
        },
        '^/api/cctv$': {
          target: 'https://openapi.its.go.kr:9443',
          changeOrigin: true,
          rewrite: () => `/cctvInfo?${cctvQuery}`,
          configure: withKey(new URLSearchParams({ apiKey: env.VITE_ITS_KEY ?? '' })),
        },
      },
    },
  };
});
