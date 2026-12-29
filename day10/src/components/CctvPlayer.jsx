import { useEffect, useRef, useState } from 'react';

const FIRST_FRAME_TIMEOUT = 15000; // 이 시간 안에 첫 화면이 나오지 않으면 재생 실패로 본다.

// url을 video에 연결한다. 정리 함수를 돌려준다.
function connect(video, url, onFail) {
  let hls = null;
  let closed = false;
  const fail = () => {
    if (closed) return;
    close();
    onFail();
  };
  const timer = setTimeout(fail, FIRST_FRAME_TIMEOUT);
  const onFrame = () => clearTimeout(timer);
  const close = () => {
    closed = true;
    clearTimeout(timer);
    video.removeEventListener('loadeddata', onFrame);
    video.removeEventListener('error', fail);
    hls?.destroy();
    video.removeAttribute('src');
    video.load();
  };
  video.addEventListener('loadeddata', onFrame);

  import('hls.js').then(({ default: Hls }) => {
    if (closed) return;
    if (Hls.isSupported()) {
      hls = new Hls();
      hls.on(Hls.Events.ERROR, (_, { fatal }) => fatal && fail());
      hls.loadSource(url);
      hls.attachMedia(video);
    } else {
      video.addEventListener('error', fail);
      video.src = url; // Safari는 HLS를 직접 재생한다.
    }
  }, fail);
  return close;
}

export default function CctvPlayer({ cctv, district, refreshUrl, onClose }) {
  const video = useRef();
  const [url, setUrl] = useState(cctv.url);
  const [status, setStatus] = useState('connecting'); // connecting | playing | failed
  const refreshed = useRef(false); // 창을 한 번 여는 동안 주소는 한 번만 새로 받는다.

  useEffect(() => {
    let active = true;
    const onFail = async () => {
      setStatus('connecting');
      const fresh = refreshed.current ? null : await refreshUrl({ id: cctv.id, url });
      refreshed.current = true;
      if (!active) return;
      if (fresh) setUrl(fresh);
      else setStatus('failed');
    };
    const close = connect(video.current, url, onFail);
    return () => {
      active = false;
      close();
    };
  }, [cctv.id, url, refreshUrl]);

  useEffect(() => {
    const onKeyDown = (event) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const [lon, lat] = cctv.lonLat;
  return (
    <section className="panel cctv-player" role="dialog" aria-label={`${cctv.name} CCTV`}>
      <button type="button" className="close-button" aria-label="닫기" onClick={onClose}>
        ✕
      </button>
      <h2>{cctv.name}</h2>
      <p>
        대구광역시 {district} · 위도 {lat.toFixed(4)}, 경도 {lon.toFixed(4)}
      </p>
      <div className="screen">
        <video ref={video} autoPlay muted playsInline onLoadedData={() => setStatus('playing')} />
        {status !== 'playing' && (
          <div role="status">
            {status === 'connecting' ? '영상 연결 중...' : '영상을 재생할 수 없습니다. 카메라가 꺼져 있거나 점검 중일 수 있습니다.'}
          </div>
        )}
      </div>
      <small>출처: 국가교통정보센터(ITS)</small>
    </section>
  );
}
