import { toLonLat } from './cityView.js';

// Terrarium 높이 지도를 읽는다. { bounds, width, height, elevations }
export async function loadElevations() {
  const [{ bounds, width, height }, blob] = await Promise.all(
    ['/data/daegu-terrain.json', '/data/daegu-terrain.png'].map(async (url, i) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
      return i ? response.blob() : response.json();
    }),
  );
  // 색이 곧 높이이므로 색 보정 없이 읽는다.
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const elevations = new Float32Array(width * height);
  for (let i = 0; i < elevations.length; i++) {
    elevations[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768;
  }
  return { bounds, width, height, elevations };
}

// 도시 좌표(m)에서 해발 고도(m)를 돌려주는 함수를 만든다.
export function createGround({ bounds, width, height, elevations }) {
  return (x, y) => {
    const [lon, lat] = toLonLat(x, y);
    const column = ((lon - bounds.west) / (bounds.east - bounds.west)) * (width - 1);
    const row = ((bounds.north - lat) / (bounds.north - bounds.south)) * (height - 1);
    // 높이 지도 밖은 가장자리 값을 쓴다.
    const c = Math.max(0, Math.min(width - 2, Math.floor(column)));
    const r = Math.max(0, Math.min(height - 2, Math.floor(row)));
    const u = Math.max(0, Math.min(1, column - c));
    const v = Math.max(0, Math.min(1, row - r));
    const i = r * width + c;
    return (
      (elevations[i] * (1 - u) + elevations[i + 1] * u) * (1 - v) +
      (elevations[i + width] * (1 - u) + elevations[i + width + 1] * u) * v
    );
  };
}
