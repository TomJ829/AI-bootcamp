# day5: Supabase 실습

Supabase 데이터베이스에 연결한 웹페이지 두 가지입니다. 둘 다 질문과 관련된 내용을 데이터베이스에서 찾아 그 내용을 근거로 답하는 RAG 챗봇을 포함합니다.

| 폴더 | 만든 것 | 로그인 |
|---|---|---|
| [about-me](about-me/) | 자기소개 웹사이트: 소개, 방명록, 소개 챗봇 | 필요 없음 |
| [DB](DB/) | 회사 규정 관리 페이지와 규정 챗봇 | 필요함 |

## 사용한 기술

- **화면**: HTML 파일 하나에 스타일과 스크립트를 함께 작성
- **데이터베이스**: Supabase
- **챗봇**: Supabase Edge Function에서 Gemini로 임베딩과 답변 생성

## 실행

각 폴더의 `index.html`을 브라우저로 엽니다. 규정 챗봇은 `DB/chat.html`입니다. Supabase에 연결하므로 인터넷이 필요합니다.

자세한 설명은 [about-me/README.md](about-me/README.md)와 [DB/README.md](DB/README.md)에 있습니다.
