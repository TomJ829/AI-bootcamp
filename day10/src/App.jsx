import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { Loader } from '@react-three/drei';
import { FileLoader, MathUtils } from 'three';
import { ErrorBanner, HoverPanel, Legend } from './components/AirQualityPanels.jsx';
import CameraRig from './components/CameraRig.jsx';
import CctvIcons from './components/CctvIcons.jsx';
import CctvPlayer from './components/CctvPlayer.jsx';
import City from './components/City.jsx';
import DistrictPanel from './components/DistrictPanel.jsx';
import Districts from './components/Districts.jsx';
import Globe from './components/Globe.jsx';
import KoreaModel from './components/KoreaModel.jsx';
import KoreaPins from './components/KoreaPins.jsx';
import Moon from './components/Moon.jsx';
import Stars from './components/Stars.jsx';
import Subway from './components/Subway.jsx';
import Sun from './components/Sun.jsx';
import { useAirQuality } from './lib/airQuality.js';
import { useCctvs } from './lib/cctv.js';
import { useCity } from './lib/cityData.js';
import { CCTV_OVERVIEW, CITY_OVERVIEW } from './lib/cityView.js';
import { lonLatToVector3 } from './lib/geo.js';
import { KOREA_CENTER } from './lib/koreaView.js';
import { advanceMotion, createMotion } from './lib/motion.js';

const FOV = 45;
const HOME_DISTANCE = 3.9; // 지구본 위의 달까지 화면에 들어오는 거리

// 세로로 긴 화면에서도 지구본 전체가 보이는 시작 거리
function initialCameraPosition() {
  const aspect = Math.min(1, window.innerWidth / window.innerHeight);
  const halfFov = Math.atan(Math.tan(MathUtils.degToRad(FOV / 2)) * aspect);
  return lonLatToVector3(...KOREA_CENTER, MathUtils.clamp(1 / Math.sin(halfFov * 0.87), HOME_DISTANCE, 6));
}

const homePosition = initialCameraPosition();
const camera = { position: homePosition.toArray(), fov: FOV, near: 1e-7, far: 100 }; // near는 약 0.6m

// mode: globe → toKorea → korea → toGlobe → globe
//                        korea → toCity → city → leaveCity → korea
//                                         city → toDistrict → district → toOverview → city
function Scene({
  mode, setMode, airQuality, city, showDistricts, district, onDistrictSelect, cctvs, onCctvSelect, onHover,
}) {
  const progress = useRef(0); // 0 = 지구본, 1 = 한반도 모형
  const cityProgress = useRef(0); // 0 = 한반도 모형, 1 = 도시
  const districtBrightness = useRef({}); // 구 이름 → 건물 밝기
  const motion = useRef(null); // 자전·공전 각도
  motion.current ??= createMotion();
  const provinces = useLoader(FileLoader, '/data/provinces.geojson', (loader) => loader.setResponseType('json'));

  useFrame(({ camera }, delta) => {
    advanceMotion(motion.current, Math.min(delta, 0.1), camera.position.length() - 1, mode === 'globe');
  });

  return (
    <>
      <Stars progress={progress} motion={motion} />
      <Globe progress={progress} motion={motion} onKoreaClick={() => mode === 'globe' && setMode('toKorea')} />
      <KoreaModel
        provinces={provinces}
        progress={progress}
        cityProgress={cityProgress}
        airQuality={airQuality}
        interactive={mode === 'korea'}
        onHover={onHover}
        onCityClick={() => {
          onHover(null);
          setMode('toCity');
        }}
      />
      <KoreaPins provinces={provinces} progress={progress} cityProgress={cityProgress} />
      {city && (
        <>
          <City
            city={city}
            progress={cityProgress}
            brightness={districtBrightness}
            onDistrictClick={showDistricts && (mode === 'city' || mode === 'district') ? onDistrictSelect : undefined}
          />
          <Districts
            districts={city.districts}
            active={showDistricts}
            selected={district}
            brightness={districtBrightness}
          />
        </>
      )}
      {city && <Subway subway={city.subway} progress={cityProgress} />}
      {cctvs && <CctvIcons cctvs={cctvs} heightAt={city.heightAt} onSelect={onCctvSelect} />}
      <CameraRig
        mode={mode}
        provinces={provinces}
        city={city}
        overview={cctvs ? CCTV_OVERVIEW : CITY_OVERVIEW}
        district={city?.districts.find(({ name }) => name === district)}
        progress={progress}
        cityProgress={cityProgress}
        motion={motion}
        homePosition={homePosition}
        onArrive={setMode}
      />
      <Moon progress={progress} motion={motion} />
      <Sun progress={progress} motion={motion} />
    </>
  );
}

function Toggle({ label, on, onClick }) {
  return (
    <button type="button" className="toggle-button" aria-pressed={on} onClick={onClick}>
      {label}
      <i />
    </button>
  );
}

const NO_CCTVS = [];
const CCTV_ENABLED = import.meta.env.DEV; // 배포한 화면에서는 CCTV를 쓰지 않는다. (npm run dev에서만 표시)

export default function App() {
  const [mode, setMode] = useState('globe');
  const [showDistricts, setShowDistricts] = useState(false);
  const [district, setDistrict] = useState(null); // 정보 패널을 띄운 구 이름
  const [showCctvs, setShowCctvs] = useState(false);
  const [cctv, setCctv] = useState(null); // 영상을 보고 있는 CCTV
  const { list: cctvList, loading: cctvLoading, error: cctvError, load: loadCctvs, refreshUrl } = useCctvs();
  const [hover, setHover] = useState(null); // { name, x, y }
  const { provinces: airQuality, error } = useAirQuality();
  const exploringCity = ['city', 'toDistrict', 'district', 'toOverview'].includes(mode);
  const inCity = mode === 'toCity' || exploringCity;
  // 한반도 화면에 도착하면 미리 불러온다. 실패했으면 다시 도착했을 때 재시도한다.
  const { city, error: cityError } = useCity(mode === 'korea' || inCity);

  const selectDistrict = (name) => {
    if (name === district) return;
    setDistrict(name);
    setMode('toDistrict');
  };
  // 정보 패널을 닫고 도시 전체 화면으로 돌아간다.
  const closeDistrict = () => {
    if (!district) return;
    setDistrict(null);
    setMode('toOverview');
  };
  // 켜면 멀리 물러나고, 끄면 원래의 도시 화면으로 돌아온다.
  const toggleCctvs = () => {
    if (!showCctvs) loadCctvs();
    setShowCctvs(!showCctvs);
    setCctv(null);
    setDistrict(null);
    setMode('toOverview');
  };
  const closeCctv = useCallback(() => setCctv(null), []);
  const daeguCctvs = useMemo(
    () => (city && cctvList ? cctvList.filter(({ lonLat }) => city.districtOf(lonLat)) : NO_CCTVS),
    [city, cctvList],
  );

  return (
    <>
      <Canvas flat shadows="percentage" camera={camera} gl={{ logarithmicDepthBuffer: true }} dpr={[1, 2]}>
        <color attach="background" args={['#000']} />
        <Suspense fallback={null}>
          <Scene
            mode={mode}
            setMode={setMode}
            airQuality={airQuality}
            city={city}
            showDistricts={showDistricts}
            district={district}
            onDistrictSelect={selectDistrict}
            cctvs={showCctvs ? daeguCctvs : null}
            onCctvSelect={setCctv}
            onHover={(name, x, y) => setHover(name && { name, x, y })}
          />
        </Suspense>
      </Canvas>
      {mode === 'korea' && (
        <>
          <button
            type="button"
            className="back-button"
            onClick={() => {
              setHover(null);
              setMode('toGlobe');
            }}
          >
            지구본으로
          </button>
          <Legend />
          {hover && <HoverPanel hover={hover} air={airQuality?.[hover.name]} />}
        </>
      )}
      {exploringCity && (
        <>
          <button
            type="button"
            className="back-button"
            onClick={() => {
              setShowDistricts(false);
              setDistrict(null);
              setShowCctvs(false);
              setCctv(null);
              setMode('leaveCity');
            }}
          >
            한반도로
          </button>
          {city && (
            <div className="toggle-bar">
              <Toggle
                label="구 영역"
                on={showDistricts}
                onClick={() => {
                  setShowDistricts(!showDistricts);
                  if (showDistricts) closeDistrict();
                }}
              />
              {CCTV_ENABLED && <Toggle label="CCTV" on={showCctvs} onClick={toggleCctvs} />}
            </div>
          )}
          {district && <DistrictPanel name={district} population={city.population} onClose={closeDistrict} />}
          {cctv && (
            <CctvPlayer
              key={cctv.id}
              cctv={cctv}
              district={city.districtOf(cctv.lonLat)}
              refreshUrl={refreshUrl}
              onClose={closeCctv}
            />
          )}
          {showCctvs && (cctvLoading || cctvError) && (
            <div className="panel city-status" role="status">
              {cctvLoading ? 'CCTV 목록을 불러오는 중…' : `CCTV 목록을 받지 못했습니다: ${cctvError}`}
            </div>
          )}
        </>
      )}
      {inCity && !city && (
        <div className="panel city-status">
          {cityError ? `대구 데이터를 불러오지 못했습니다: ${cityError}` : '대구 지형을 불러오는 중…'}
        </div>
      )}
      {error && <ErrorBanner error={error} hasData={airQuality != null} />}
      <footer className="credits">
        지도 자료: NASA · Natural Earth · © OpenStreetMap contributors · VWorld · AWS Terrain Tiles
      </footer>
      <Loader />
    </>
  );
}
