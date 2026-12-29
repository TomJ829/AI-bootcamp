import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { CELL } from './cityRegion.js';
import { TILE_SIZE, UV_SCALE } from './cityTerrain.js';

const LOW = 512; // 멀리서 볼 때의 바닥 그림(약 10m/px)
const HIGH = 2048; // 가까이서 볼 때(약 2.6m/px)
const DETAIL_DISTANCE = 11000; // m. 카메라에서 이보다 가까운 타일을 선명하게 그린다.
const DETAIL_WANTED = 12;
const DETAIL_KEPT = 16; // 그래픽 메모리에 남겨 두는 선명한 타일 수
// 이웃 타일과 이어지고, 경계에 맞춰 옮긴 점까지 덮도록 타일보다 조금 넓게 그린다.
const MARGIN = CELL;
const SPAN = TILE_SIZE + 2 * MARGIN;

// 바닥 그림을 그리는 스레드를 시작한다. (타일, 크기) → RGBA 픽셀 함수를 돌려준다.
export async function startMapPainter() {
  const worker = new Worker(new URL('./mapWorker.js', import.meta.url), { type: 'module' });
  await new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve());
    worker.onerror = () => reject(new Error('지도를 그리는 프로그램을 시작하지 못함'));
  }).catch((error) => {
    worker.terminate();
    throw error;
  });
  const waiting = new Map();
  let lastId = 0;
  worker.onmessage = ({ data: { id, pixels } }) => {
    waiting.get(id)(pixels);
    waiting.delete(id);
  };
  return ({ left, bottom }, size) =>
    new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      worker.postMessage({ id: lastId, x: left - MARGIN, y: bottom - MARGIN, span: SPAN, size });
    });
}

// 타일마다 바닥 그림을 관리한다. 모든 타일은 흐린 그림을 갖고, 카메라 가까이 있는 타일만 선명한 그림으로 바꾼다.
// apply(타일, 텍스처): 타일에 그림을 입힌다.
export function createTileTextures(gl, tiles, paint, apply) {
  const low = new Map();
  const high = new Map();
  const queue = [...tiles];
  let painting = false; // 한 번에 한 장씩 그린다.
  let disposed = false;

  const request = async (tile, size, done) => {
    painting = true;
    const pixels = await paint(tile, size);
    painting = false;
    if (!disposed) {
      const texture = new DataTexture(pixels, size, size);
      texture.generateMipmaps = true;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = gl.capabilities.getMaxAnisotropy();
      texture.repeat.setScalar(UV_SCALE / SPAN);
      texture.offset.set((MARGIN - tile.left) / SPAN, (MARGIN - tile.bottom) / SPAN);
      texture.needsUpdate = true;
      gl.initTexture(texture);
      texture.image.data = null; // 그림은 이미 그래픽 메모리로 옮겼다.
      done(texture);
    }
  };

  return {
    // 프레임마다 부른다. camera: 도시 좌표의 카메라 위치
    update(camera) {
      if (painting) return;
      const distanceTo = ({ left, bottom }) =>
        Math.hypot(
          Math.max(left - camera.x, camera.x - left - TILE_SIZE, 0),
          Math.max(bottom - camera.y, camera.y - bottom - TILE_SIZE, 0),
          camera.z,
        );
      if (queue.length) {
        const tile = queue.shift();
        request(tile, LOW, (texture) => {
          low.set(tile.key, texture);
          apply(tile, texture);
        });
        return;
      }
      const wanted = tiles
        .map((tile) => ({ tile, distance: distanceTo(tile) }))
        .filter(({ distance }) => distance < DETAIL_DISTANCE)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, DETAIL_WANTED)
        .map(({ tile }) => tile);
      const missing = wanted.find(({ key }) => !high.has(key));
      if (!missing) return;
      if (high.size >= DETAIL_KEPT) {
        const unused = tiles.filter((tile) => high.has(tile.key) && !wanted.includes(tile));
        const farthest = unused.reduce((far, tile) => (distanceTo(tile) > distanceTo(far) ? tile : far));
        apply(farthest, low.get(farthest.key));
        high.get(farthest.key).dispose();
        high.delete(farthest.key);
      }
      request(missing, HIGH, (texture) => {
        high.set(missing.key, texture);
        apply(missing, texture);
      });
    },
    dispose() {
      disposed = true;
      for (const texture of [...low.values(), ...high.values()]) texture.dispose();
    },
  };
}
