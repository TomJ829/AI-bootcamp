export const CLICK_TOLERANCE = 4; // px. 이보다 많이 움직였으면 클릭이 아니라 드래그

// 누른 채 움직인 최대 거리를 기록한다. 드래그 후 제자리로 돌아와 놓아도 클릭으로 보지 않기 위함.
export function trackDrag(event, dragged) {
  const { clientX, clientY } = event;
  const stop = new AbortController();
  dragged.current = 0;
  const onMove = (e) => {
    dragged.current = Math.max(dragged.current, Math.hypot(e.clientX - clientX, e.clientY - clientY));
  };
  window.addEventListener('pointermove', onMove, { signal: stop.signal });
  window.addEventListener('pointerup', () => stop.abort(), { signal: stop.signal });
  window.addEventListener('pointercancel', () => stop.abort(), { signal: stop.signal });
}
