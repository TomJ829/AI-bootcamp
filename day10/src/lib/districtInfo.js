// 더미 데이터: 구별 날씨·기온·미세먼지는 실제 관측값이 아니라 화면 구성을 위해 만든 값이다.
const DUMMY_WEATHER = {
  중구: { weather: '맑음', temperature: 4.8, pm10: 38, pm25: 19 },
  동구: { weather: '구름많음', temperature: 3.6, pm10: 34, pm25: 17 },
  서구: { weather: '맑음', temperature: 4.5, pm10: 46, pm25: 24 },
  남구: { weather: '맑음', temperature: 4.1, pm10: 29, pm25: 14 },
  북구: { weather: '흐림', temperature: 3.9, pm10: 41, pm25: 21 },
  수성구: { weather: '구름많음', temperature: 4.3, pm10: 27, pm25: 13 },
  달서구: { weather: '맑음', temperature: 4.6, pm10: 44, pm25: 22 },
  군위군: { weather: '맑음', temperature: 2.1, pm10: 25, pm25: 12 },
  달성군: { weather: '흐림', temperature: 3.2, pm10: 32, pm25: 16 },
};

export const weatherOf = (name) => DUMMY_WEATHER[name];
