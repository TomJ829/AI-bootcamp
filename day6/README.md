# 카드뉴스 제작 스킬 (/cardnew)

주제를 주면 자료조사부터 팩트체크까지 거쳐 카드뉴스 이미지 8장(1080x1350)을 만드는 Claude Code 스킬입니다.

## 사용법

이 폴더에서 Claude Code를 열고 입력합니다.

```
/cardnew 주제
```

## 진행 순서

1. 자료조사: `card-researcher` 서브에이전트 (사실마다 출처 주소와 날짜)
2. 핵심 메시지 1개 확정
3. 장별 문구 8장 작성
4. 팩트체크: `card-factchecker` 서브에이전트 (출처 원문을 다시 열어 문장별로 판정)
5. HTML 카드 디자인
6. PNG 이미지 저장: `reports/cardnew-날짜-주제/`

## 준비

- Python 3.10 이상 (추가 패키지 없음)
- Edge 또는 Chrome

## 폴더 구성

```
day6/
├─ .claude/
│  ├─ skills/cardnew/          스킬 (SKILL.md, 카드 템플릿, 이미지 저장 스크립트)
│  └─ agents/                  자료조사·팩트체크 서브에이전트
└─ reports/                    만든 카드뉴스 (이미지, 문구, 출처)
```

## 만든 예시

[2026년 IT 이슈 정리](reports/cardnew-2026-12-22-2026년-IT-이슈-정리/): 2026-12-22에 확인한 내용이라 이후 바뀌었을 수 있습니다.

## GitHub 이슈로 만들기

[skills-agent](https://github.com/TomJ829/skills-agent) 저장소에서는 이슈 제목을 `/cardnew 주제`로 써서 열면 GitHub Actions가 카드를 만들어 댓글로 올립니다(저장소 소유자와 협업자만).
