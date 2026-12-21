# 자기소개 웹사이트 (정양헌 · 톰앤젤리)

컴퓨터공학과 학생 정양헌을 소개하는 한 장짜리 웹페이지예요.
내용은 Supabase 데이터베이스에서 불러오고, 오른쪽 아래 챗봇에게 저에 대해 물어볼 수 있어요.

## 주요 기능

- **자기소개**: 기본 정보, 소개글, 좋아하는 것, 걸어온 길, 할 줄 아는 것, 연락처
- **방명록**: 방문자가 이름과 글을 남길 수 있어요.
- **소개 챗봇**: 오른쪽 아래 로봇 버튼을 누르면 채팅창이 열려요. 질문과 관련된 소개 내용을 찾아서(RAG) Gemini가 답해요.

## 실행 방법

`index.html`을 브라우저로 열면 돼요. 서버나 설치할 것은 없어요.
내용과 챗봇은 인터넷으로 Supabase에 연결해서 불러오므로 인터넷이 필요해요.

## 폴더 구성

```
about-me/
├─ index.html                  페이지 전체 (화면, 스타일, 스크립트)
├─ README.md                   이 파일
├─ .mcp.json                   Claude Code가 Supabase에 연결하는 설정
└─ supabase/
   ├─ schema.sql               데이터베이스 전체 (테이블, 권한, 챗봇용 함수, 내용)
   └─ functions/               Supabase Edge Function 소스
      ├─ _shared/gemini.ts     Gemini 임베딩·답변 호출 (두 함수가 같이 씀)
      ├─ chat/index.ts         챗봇 함수 (페이지가 부름)
      └─ embed/index.ts        관리용 함수 (임베딩 채우기, 검색 품질 확인)
```

## 구성도

```
브라우저 (index.html)
 ├─ 소개 내용·방명록 ──▶ Supabase REST API ──▶ 테이블 (profile, likes, ...)
 └─ 챗봇 질문 ────────▶ Edge Function chat
                         ├─ 질문을 임베딩 (gemini-embedding-2)
                         ├─ knowledge에서 가까운 조각 4개 찾기 (match_knowledge)
                         └─ 찾은 조각을 보고 답 만들기 (Gemini)
```

## 데이터베이스

| 테이블 | 내용 | 누가 쓰나요 |
|---|---|---|
| `profile` | 이름, 닉네임, 한 줄 소개, 소개글, 사는 곳, 하는 일, 학년 (한 줄만) | 관리자 |
| `likes` | 좋아하는 것 (아이콘, 제목, 설명) | 관리자 |
| `timeline` | 걸어온 길 | 관리자 |
| `skills` | 할 줄 아는 것과 수준 (0~100) | 관리자 |
| `contacts` | 연락처 | 관리자 |
| `guestbook` | 방명록 | 방문자 (이름과 글만) |
| `knowledge` | 챗봇이 검색하는 문장 조각과 임베딩 | 자동 |

- 방문자는 모든 테이블을 **읽기만** 할 수 있어요. 방명록만 글을 쓸 수 있고, 남긴 글은 고치거나 지울 수 없어요.
- `likes.icon`에 쓸 수 있는 값: `game`, `watch`, `run`, `bread`, `cam`, `book` (다른 값이면 별 모양이 나와요)
- `sort_order`가 작을수록 앞에 나와요.

## 내용 고치는 법

1. [Supabase 대시보드](https://supabase.com/dashboard) → 이 프로젝트 → **Table Editor**를 열어요.
2. 바꾸고 싶은 테이블에서 값을 고쳐요.
3. 페이지를 새로고침하면 바로 반영돼요.

챗봇도 따로 할 일이 없어요. 원본 테이블이 바뀌면 트리거가 `knowledge` 조각을 다시 만들고,
바뀐 조각은 다음 챗봇 질문 때 자동으로 다시 임베딩돼요.

방명록 글을 지우려면 Table Editor의 `guestbook`에서 지우면 돼요.

## 챗봇 자세히

- **임베딩**: Gemini `gemini-embedding-2`, 768차원.
  처음엔 Supabase 내장 무료 모델 gte-small(384차원)을 썼지만 영어 전용이라 한국어 질문을 잘 못 찾아서 바꿨어요.
  (한국어 질문 7개로 시험: gte-small 2개 정답 → Gemini 7개 모두 정답)
- **답변 모델**: 아래 순서로 시도하고, 실패하거나 12초 안에 답이 없으면 다음 모델로 넘어가요.
  1. `gemini-3.1-flash-lite` (생각 최소, 가장 빠름: 약 1초)
  2. `gemini-flash-lite-latest`
  3. `gemini-flash-latest`
- **답하는 방식**: 찾은 소개 자료만 근거로 짧고 친근하게 답해요. 자료에 없는 건 지어내지 않고 연락처를 안내해요.
  소개와 관계없는 질문(코드 작성, 숙제 등)은 정중히 거절해요.
- **사용 제한**: 방문자 한 명당 1분에 10번, 질문은 500자까지. 대화는 브라우저 탭을 닫기 전까지 기억해요.

### 챗봇 함수 다시 배포하기

Gemini 키는 Supabase **Edge Functions → Secrets**에 `GEMINI_API_KEY`라는 이름으로 넣어 두었어요. 코드에는 키가 없어요.

Supabase CLI가 있다면 `about-me` 폴더에서:

```
supabase functions deploy chat --no-verify-jwt
supabase functions deploy embed
```

- `chat`은 누구나 부를 수 있어야 해서 JWT 검사를 꺼요.
- 두 함수 모두 `_shared/gemini.ts`를 쓰므로 그 파일을 고쳤다면 두 함수를 모두 다시 배포해요.
- 임베딩 모델이나 크기(`DIMS`)를 바꾸면 `knowledge.embedding`과 `match_knowledge`의 벡터 크기도 같이 바꾸고, 임베딩을 모두 비워 다시 만들어야 해요.

### 검색 품질 확인하기

`embed` 함수에 질문을 보내면 조각별 유사도 순위를 돌려줘요. 공개 anon 키가 필요해요.

```
curl -X POST https://ibxglsajybsbtjngfahs.supabase.co/functions/v1/embed \
  -H "Authorization: Bearer <anon 키>" \
  -H "Content-Type: application/json" \
  -d '{"query": "취미가 뭐야?"}'
```

`{}`만 보내면 비어 있는 임베딩을 채우고 몇 개를 채웠는지 알려 줘요.

## 데이터베이스 처음부터 다시 만들기

빈 Supabase 프로젝트의 **SQL Editor**에서 `supabase/schema.sql`을 위에서부터 실행하면 지금과 같은 상태가 돼요.
그다음 `GEMINI_API_KEY` 비밀값을 넣고 두 함수를 배포한 뒤, `embed` 함수를 한 번 부르면 임베딩이 채워져요.

> 이 Supabase 프로젝트는 새 테이블에 방문자 권한을 자동으로 주지 않아요.
> 테이블을 새로 만들 때는 `grant select ... to anon, authenticated;`를 꼭 같이 넣어야 페이지에서 보여요.

## 알아 둘 점

- `index.html`에 들어 있는 Supabase 키는 **공개해도 되는 키**예요. 이 키로는 읽기와 방명록 쓰기만 할 수 있어요.
- 챗봇을 쓸 때마다 Gemini 사용량이 내 키에서 나가요.
- 방명록은 누구나 쓸 수 있어서 도배를 막는 장치는 없어요.
- 할 줄 아는 것의 수준(Java 60 등)은 임시로 넣은 값이에요. 실제에 맞게 고쳐 주세요.
