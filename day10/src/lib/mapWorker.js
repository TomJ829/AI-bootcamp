// 바닥 그림(숲·공원·하천·도로)을 그리는 별도 스레드. 그리는 동안에도 화면이 끊기지 않는다.
// 받는 메시지: { id, x, y, span, size } → 남서쪽 모서리가 (x, y)이고 한 변이 span(m)인 그림을 size(px)로 그린다.
// 보내는 메시지: { ready: true } | { error } | { id, pixels }
import { GROUND_COLOR, toCity } from './cityView.js';

const COLORS = {
  forest: '#9ccc86',
  park: '#b5dc9a',
  water: '#3b82d6',
  road: '#d5d9e0',
};
const WATERWAY_WIDTH = { river: 30, canal: 12, stream: 8 }; // m
// 도로 등급별 굵기(m)
const ROAD_WIDTH = {
  motorway: 34,
  trunk: 30,
  primary: 26,
  secondary: 18,
  tertiary: 12,
  motorway_link: 12,
  trunk_link: 12,
  primary_link: 12,
};
// 그리는 순서. 큰 도로를 나중에 그려 위로 올린다.
const LAYERS = [
  'forest',
  'park',
  'water',
  ...Object.keys(WATERWAY_WIDTH).map((subtype) => `waterway/${subtype}`),
  ...Object.keys(ROAD_WIDTH).reverse().map((subtype) => `road/${subtype}`),
];

const polygonsOf = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : coordinates);

// 도시 좌표(m)로 바꿔 그릴 준비를 마친 숲·공원·하천·도로 목록
function createShapes(features) {
  const shapes = [];
  for (const { geometry, properties } of features) {
    const { kind, subtype, tunnel } = properties;
    const isLine = kind === 'road' || kind === 'waterway';
    const layer = LAYERS.indexOf(isLine ? `${kind}/${subtype}` : kind);
    // 터널과 복개 구간은 땅 위에 보이지 않는다.
    if (layer < 0 || (isLine && tunnel && tunnel !== 'no')) continue;
    const width = kind === 'road' ? ROAD_WIDTH[subtype] : isLine ? WATERWAY_WIDTH[subtype] : 0;
    const path = new Path2D();
    const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    for (const line of isLine ? [geometry.coordinates] : polygonsOf(geometry).flat()) {
      line.forEach((lonLat, i) => {
        const [x, y] = toCity(lonLat);
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
        box.left = Math.min(box.left, x - width);
        box.right = Math.max(box.right, x + width);
        box.bottom = Math.min(box.bottom, y - width);
        box.top = Math.max(box.top, y + width);
      });
    }
    shapes.push({ layer, path, width, color: COLORS[kind === 'waterway' ? 'water' : kind], ...box });
  }
  return shapes.sort((a, b) => a.layer - b.layer);
}

function draw(shapes, { x, y, span, size }) {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  context.fillStyle = GROUND_COLOR;
  context.fillRect(0, 0, size, size);
  const scale = size / span;
  context.setTransform(scale, 0, 0, scale, -x * scale, -y * scale); // 단위: m, 첫 줄 = 남쪽(텍스처의 v = 0)
  context.lineCap = context.lineJoin = 'round';
  for (const { path, width, color, left, right, bottom, top } of shapes) {
    if (right < x || left > x + span || top < y || bottom > y + span) continue;
    if (width) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.stroke(path);
    } else {
      context.fillStyle = color;
      context.fill(path, 'evenodd');
    }
  }
  // 이미지 객체보다 픽셀 그대로가 그래픽 메모리로 빨리 옮겨진다.
  return new Uint8Array(context.getImageData(0, 0, size, size).data.buffer);
}

async function start() {
  const url = '/data/daegu-wide-map.geojson';
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
  const shapes = createShapes((await response.json()).features);
  self.onmessage = ({ data }) => {
    const pixels = draw(shapes, data);
    self.postMessage({ id: data.id, pixels }, [pixels.buffer]);
  };
  self.postMessage({ ready: true });
}

start().catch((error) => self.postMessage({ error: error.message }));
