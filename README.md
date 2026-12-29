# AI-bootcamp

AI 부트캠프에서 만든 실습 결과물을 날짜별 폴더로 모아 둔 저장소입니다.

| 폴더 | 만든 것 | 주요 기술 |
|---|---|---|
| [day3](day3/) | 업무 자동화 도구 | Python, openpyxl, pypdf, pdfplumber |
| [day5/about-me](day5/about-me/) | 자기소개 웹사이트 + 소개 챗봇 | HTML, Supabase, Gemini |
| [day5/DB](day5/DB/) | 회사 규정 관리 페이지 + 규정 챗봇 | HTML, Supabase, Gemini |
| [day6](day6/) | 카드뉴스 제작 스킬 `/cardnew` | Claude Code 스킬·서브에이전트, Python |
| [day7](day7/) | 대구 버스·지하철 도착 알림 챗봇 | JavaScript, Supabase, Gemini, PWA |
| day8 | day7 결과물 발표 | [발표 자료(PDF)](day7/docs/daegu-arrival-presentation.pdf) |
| [day9](day9/) | 3D 제품 쇼케이스 | React, Vite, three.js |
| [day10](day10/) | 대한민국 실시간 관제 시스템 | React, Vite, three.js, 공공데이터 API, Vercel |

## day3: 업무 자동화 도구

행사 신청서 취합부터 수료증 발급까지를 메뉴 하나에서 처리하는 Python 도구입니다. 실행 전에 미리보기로 결과를 확인할 수 있습니다.

- 여러 신청서 엑셀을 합쳐 참가자 명단 만들기
- 수료증 Word·PDF 일괄 생성과 발급대장 작성
- PDF 장별로 나누기, PDF 표를 엑셀로 옮기기
- 다운로드 폴더 정리, 사진 이름을 촬영 날짜로 바꾸기

```
cd day3
python -m pip install openpyxl pypdf pdfplumber Pillow
python tool.py
```

자세한 사용법: [day3/README.md](day3/README.md)

## day5: Supabase 실습

두 결과물 모두 질문과 관련된 내용을 데이터베이스에서 찾아 그 내용을 근거로 답하는 RAG 챗봇을 포함합니다. 폴더 소개: [day5/README.md](day5/README.md)

### about-me: 자기소개 웹사이트

소개 내용을 데이터베이스에서 불러오는 한 장짜리 웹페이지입니다. 방명록과 소개 챗봇이 있습니다. `day5/about-me/index.html`을 브라우저로 열면 됩니다.

자세한 설명: [day5/about-me/README.md](day5/about-me/README.md)

### DB: 규정 관리와 규정 챗봇

이메일과 비밀번호로 로그인해서 쓰는 페이지입니다. 계정은 Supabase에 미리 등록되어 있어야 합니다.

| 파일 | 역할 |
|---|---|
| [index.html](day5/DB/index.html) | 내 규정을 조회하고 수정하는 페이지 |
| [chat.html](day5/DB/chat.html) | 인사·보안·행정 규정을 묻는 챗봇. 답변에 근거 규정을 함께 표시 |
| [ask-rules](day5/DB/supabase/functions/ask-rules/index.ts) | 질문과 비슷한 규정을 찾아 답변을 만드는 Edge Function |
| [embed-data](day5/DB/supabase/functions/embed-data/index.ts) | 규정 내용을 검색용 임베딩으로 바꿔 저장하는 Edge Function |

자세한 설명: [day5/DB/README.md](day5/DB/README.md)

## day6: 카드뉴스 제작 스킬

주제를 주면 자료조사, 문구 작성, 팩트체크를 거쳐 카드뉴스 이미지 8장(1080x1350)을 만드는 Claude Code 스킬입니다. `day6` 폴더에서 Claude Code를 열고 입력합니다.

```
/cardnew 주제
```

<img src="day6/reports/cardnew-2026-12-22-2026년-IT-이슈-정리/01.png" width="280" alt="예시 카드뉴스 표지: 2026년 IT 이슈 정리">

예시 전체 보기: [2026년 IT 이슈 정리](day6/reports/cardnew-2026-12-22-2026년-IT-이슈-정리/) · 자세한 사용법: [day6/README.md](day6/README.md)

## day7: 대구 도착 알림

대구 버스와 지하철이 언제 오는지 알려주고, 도착하기 7·5·3·1분 전에 휴대폰으로 알림을 보내는 챗봇입니다. 채팅으로 묻거나 정류소 목록과 지하철 노선도에서 눌러 고를 수 있습니다.

- 버스는 실시간 정보, 지하철 1~3호선은 공식 시간표 기준
- 목적지로 가는 버스 찾기, 길찾기와 지도, 환승 알림
- 웹과 앱(안드로이드, 아이폰 홈 화면)으로 사용

<img src="day7/docs/images/home.png" width="240" alt="대구 도착 알림 첫 화면"> <img src="day7/docs/images/chat.png" width="240" alt="챗봇 화면">

원본 저장소: [daegu-arrival](https://github.com/TomJ829/daegu-arrival) · 자세한 설명과 설치 방법: [day7/README.md](day7/README.md)

## day8: day7 결과물 발표

day7에서 만든 대구 도착 알림 챗봇을 발표했습니다. 발표 자료: [PDF 보기](day7/docs/daegu-arrival-presentation.pdf)

## day9: 3D 제품 쇼케이스

유리 진열장에 놓인 신발을 둘러보는 3D 제품 소개 페이지입니다. 스크롤로 섹션을 넘기고, 드래그로 신발을 돌려보고, 색상을 바꿀 수 있습니다. Node.js 22.12 이상이 필요합니다.

```
cd day9
npm install
npm run dev
```

<img src="day9/docs/screenshot.png" width="480" alt="유리 진열장 안에 놓인 신발이 보이는 첫 화면">

자세한 설명과 3D 모델 출처: [day9/README.md](day9/README.md)

## day10: 대한민국 실시간 관제 시스템

지구본에서 한반도, 대구까지 카메라가 이어서 날아가며 공공데이터를 3D 지도 위에 보여 주는 관제 화면입니다. 완성된 페이지: https://korea-monitoring-system.vercel.app

- 17개 시도의 실시간 미세먼지를 색과 숫자로 표시
- 대구 전체의 지형, 건물 약 29만 채, 지하철 1~3호선을 3D로 표시
- 구를 클릭하면 연도별 인구 추이를 그래프로 표시

```
cd day10
npm install
npm run dev
```

<img src="day10/docs/korea.jpg" width="400" alt="시도별 미세먼지를 표시한 한반도 모형"> <img src="day10/docs/daegu.jpg" width="400" alt="대구 지형과 건물, 지하철 노선">

원본 저장소: [korea-monitoring-system](https://github.com/TomJ829/korea-monitoring-system) · 인증키 설정과 데이터 출처: [day10/README.md](day10/README.md)

## 개인정보와 키

- 실습용 명단과 결과 문서 같은 개인정보 파일은 올리지 않습니다.
- Gemini API 키는 코드에 넣지 않고 Supabase Secrets에 저장합니다. HTML에 있는 Supabase 키는 브라우저 공개용 키입니다.
