"""작업 메뉴: 번호를 고르면 해당 기능을 실행한다.

모든 기능은 ① 설명 → ② 미리보기 → ③ 확인(y) → ④ 실행 순서로 진행한다.
미리보기 단계에서는 어떤 파일도 바꾸거나 지우지 않는다.

    python tool.py        (또는 '메뉴_실행.bat' 더블클릭)
"""
import os
import random
import subprocess
import sys
import tempfile
from pathlib import Path

BASE = Path(__file__).resolve().parent
PY = sys.executable
ENV = dict(os.environ, PYTHONIOENCODING="utf-8")

LINE = "─" * 60


# ───────────────────────── 공통 도우미 ─────────────────────────
def title(text):
    print(f"\n{LINE}\n  {text}\n{LINE}", flush=True)


def explain(what, result, note=None):
    print(f"\n  ▶ 하는 일 : {what}")
    print(f"  ▶ 결과    : {result}")
    if note:
        print(f"  ※ 주의    : {note}")


def ask(prompt, default=None):
    hint = f" (그냥 Enter = {default})" if default else ""
    try:
        v = input(f"\n  {prompt}{hint}: ").strip().strip('"')
    except EOFError:
        v = ""
    return v or (default if default is not None else "")


def confirm(question="위 내용대로 실제로 진행할까요?"):
    while True:
        v = ask(f"{question}  [y = 진행 / n = 취소]").lower()
        if v in ("y", "yes", "ㅛ", "예", "네"):
            return True
        if v in ("n", "no", "ㅜ", "아니오", "아니요", ""):
            print("\n  취소했습니다. 아무것도 바뀌지 않았습니다.")
            return False
        print("  y 또는 n 으로 답해 주세요.")


def run(args, label="실행"):
    """스크립트를 실행하고 성공 여부를 돌려준다."""
    print(f"\n  ── {label} ──\n", flush=True)
    r = subprocess.run([PY, *map(str, args)], cwd=BASE, env=ENV)
    if r.returncode != 0:
        print(f"\n  [!] 문제가 생겨 멈췄습니다 (위 메시지를 확인하세요).")
    return r.returncode == 0


def pick_path(prompt, default):
    p = Path(ask(prompt, rel(default)))
    p = p if p.is_absolute() else BASE / p
    if not p.exists():
        print(f"\n  [!] 찾을 수 없습니다: {p}")
        return None
    return p


def rel(p):
    try:
        return Path(p).relative_to(BASE).as_posix()
    except ValueError:
        return str(p)


def pad(text, width):
    """한글은 화면에서 두 칸을 차지하므로 그만큼 계산해 오른쪽을 채운다."""
    shown = sum(2 if ord(ch) > 0x1100 else 1 for ch in text)
    return text + " " * max(1, width - shown)


# ───────────────────────── 1. 신청서 합치기 ─────────────────────────
def menu_merge_forms():
    title("1. 신청서 엑셀 합치기 → 참가자명단.xlsx")
    explain("신청서 폴더의 엑셀 파일을 모두 합치고, 같은 사람(이름+연락처)이 두 번 있으면 한 번만 남깁니다.",
            "참가자명단.xlsx (참가자명단 · 중복제거 · 학과별/학년별 인원 시트)",
            "참가자명단.xlsx 가 이미 있으면 새 내용으로 바뀝니다.")
    src = pick_path("신청서 폴더", BASE / "신청서")
    if not src:
        return
    out = BASE / "참가자명단.xlsx"
    with tempfile.TemporaryDirectory() as td:
        if not run(["merge.py", src, Path(td) / "미리보기.xlsx"], "미리보기 (임시 파일에만 만들어 봄)"):
            return
    print(f"\n  저장할 곳: {rel(out)}" + ("  ← 기존 파일을 덮어씁니다" if out.exists() else ""))
    if confirm():
        run(["merge.py", src, out])


# ───────────────────────── 2. 수료증 만들기 ─────────────────────────
def menu_make_docs():
    import make_docs as md
    title("2. 수료증 만들기 (Word 파일 + 발급대장)")
    explain("참가자 명단의 이름·학과·학년을 수료증 템플릿에 채워 사람마다 Word 파일을 만듭니다.\n"
            "              수료번호(DCU-AI-2026-001 …)는 이름 가나다순으로 붙입니다.",
            f"{rel(md.OUT_DIR)}/수료증_이름.docx, {rel(md.LEDGER)}",
            f"{rel(md.OUT_DIR)}/ 안의 기존 수료증 Word 파일은 지워지고 새로 만들어집니다.")
    roster = pick_path("참가자 명단 엑셀", md.ROSTER)
    if not roster:
        return
    people = md.load_people(roster)
    md.assign_filenames(people)
    ordered = md.assign_numbers(people)
    dup = [p for p in people if p["파일명"].rsplit("_", 1)[-1][:-5].isdigit()]
    no_grade = [p["이름"] for p in people if not p["학년"]]
    old = len(list(md.OUT_DIR.glob("수료증_*.docx")))

    print("\n  ── 미리보기 (아직 아무 파일도 만들지 않았습니다) ──\n")
    print(f"  명단 : {rel(roster)}  → {len(people)}명")
    print(f"  템플릿 : {rel(md.TEMPLATE)}")
    print(f"  발급일 : {md.ISSUE_DATE}   과정명 : 명단에 '프로그램' 열이 없으면 '{md.DEFAULT_COURSE}'")
    print(f"\n  {pad('수료번호', 18)}{pad('이름', 10)}{pad('학과', 24)}파일 이름")
    for p in ordered[:5]:
        print(f"  {pad(p['수료번호'], 18)}{pad(p['이름'], 10)}{pad(p['학과'], 24)}{p['파일명']}")
    print(f"  … (총 {len(ordered)}명, 마지막: {ordered[-1]['수료번호']} {ordered[-1]['이름']})")
    if dup:
        print(f"\n  동명이인 → 번호 붙임: {', '.join(p['파일명'] for p in dup)}")
    if no_grade:
        print(f"  학년 없음 → '소속: 학과'로만 표시: {', '.join(no_grade)}")
    print(f"\n  기존 수료증 Word 파일 {old}개 → 지우고 새로 {len(people)}개 만듦")
    print("  (PDF 는 만들지 않습니다. 필요하면 메뉴 3번을 쓰세요.)")
    if confirm():
        args = ["make_docs.py", "--no-pdf"]
        if roster != md.ROSTER:
            args += ["--roster", roster]
        run(args)


# ───────────────────────── 3. 수료증 PDF ─────────────────────────
def menu_make_pdfs():
    from make_docs import OUT_DIR, PDF_DIR
    title("3. 수료증 PDF 만들기")
    explain("만들어 둔 수료증 Word 파일을 Microsoft Word 로 PDF 로 바꿉니다.",
            f"{rel(PDF_DIR)}/수료증_이름.pdf",
            "변환하는 동안 Word 가 화면 뒤에서 잠깐 실행됩니다. 1명에 1~2초 걸립니다.")
    docs = sorted(OUT_DIR.glob("수료증_*.docx"))
    if not docs:
        print(f"\n  [!] {rel(OUT_DIR)}/ 에 수료증 Word 파일이 없습니다. 먼저 메뉴 2번을 실행하세요.")
        return
    v = ask(f"몇 명을 만들까요? 숫자 또는 a(전체 {len(docs)}명)", "9").lower()
    if v in ("a", "all", "전체"):
        picked = docs
    elif v.isdigit() and int(v) > 0:
        picked = sorted(random.sample(docs, min(int(v), len(docs))))
    else:
        print("\n  [!] 숫자 또는 a 를 입력해 주세요.")
        return
    print(f"\n  ── 미리보기: 아래 {len(picked)}명을 PDF 로 만듭니다 ──\n")
    for d in picked:
        mark = "  (기존 PDF 바꿈)" if (PDF_DIR / (d.stem + ".pdf")).exists() else ""
        print(f"  · {d.stem}.pdf{mark}")
    if confirm():
        run(["make_pdfs.py", "--files", *[d.name for d in picked]])


# ───────────────────────── 4. PDF 합치기 ─────────────────────────
def menu_merge_pdfs():
    import merge_pdfs as mp
    from pypdf import PdfReader
    title("4. 수료증 PDF 하나로 합치기")
    explain("수료증 PDF 들을 이름(가나다)순으로 이어 붙여 한 파일로 만듭니다. 이름마다 책갈피가 붙습니다.",
            f"{rel(mp.RESULT)}",
            "같은 이름의 합친 파일이 있으면 새 파일로 바뀝니다.")
    files = sorted((f for f in mp.PDF_DIR.glob("수료증_*.pdf") if f.name != mp.RESULT.name), key=lambda f: f.stem)
    if not files:
        print(f"\n  [!] {rel(mp.PDF_DIR)}/ 에 수료증 PDF 가 없습니다. 먼저 메뉴 3번을 실행하세요.")
        return
    print(f"\n  ── 미리보기: 이 순서로 합칩니다 ──\n")
    total = 0
    for i, f in enumerate(files, 1):
        n = len(PdfReader(f).pages)
        total += n
        print(f"  {i:>3}. {f.name}  ({n}쪽)")
    print(f"\n  → {len(files)}개, 총 {total}쪽" + ("  (기존 합친 파일을 바꿈)" if mp.RESULT.exists() else ""))
    if confirm():
        run(["merge_pdfs.py"])


# ───────────────────────── 5. PDF 장별 나누기 ─────────────────────────
def menu_split_pdf():
    import split_pdf as sp
    title("5. PDF 를 목차 기준으로 장별로 나누기")
    explain("PDF 의 목차('제1장 …… 3' 형식)를 읽어서 장마다 따로 PDF 로 저장합니다.",
            "원본과 같은 폴더의 '<파일이름>_장별/' 폴더",
            "같은 이름의 장별 파일이 있으면 새 파일로 바뀝니다.")
    pdf = pick_path("나눌 PDF 파일", sp.DEFAULT_PDF)
    if not pdf:
        return
    if not run(["split_pdf.py", pdf], "미리보기 (장별 페이지 범위)"):
        return
    if confirm("위 페이지 범위대로 나눠 저장할까요?"):
        run(["split_pdf.py", pdf, "--yes"])


# ───────────────────────── 6. PDF 표 → 엑셀 ─────────────────────────
def menu_extract_table():
    import extract_table as et
    title("6. PDF 의 표를 엑셀로 옮기기")
    explain("PDF 에서 지정한 제목(예: '신청 자격') 바로 아래의 표를 찾아 엑셀로 옮기고, 원본과 행 수를 대조합니다.",
            "엑셀 파일 (기본: PDF 와 같은 폴더의 장학금_신청자격.xlsx)",
            "글자로 된 PDF 만 됩니다(스캔 이미지는 OCR 필요). 노란 칸은 띄어쓰기를 추측한 칸이니 원본과 대조하세요.\n"
            "              같은 이름의 엑셀이 있으면 바뀌고, 손으로 고친 내용도 사라집니다.")
    pdf = pick_path("PDF 파일", et.DEFAULT_PDF)
    if not pdf:
        return
    heading = ask("표 바로 위의 제목", "신청 자격")
    default_out = pdf.parent / "장학금_신청자격.xlsx"
    out = Path(ask("저장할 엑셀 파일", rel(default_out)))
    out = out if out.is_absolute() else BASE / out
    with tempfile.TemporaryDirectory() as td:
        if not run(["extract_table.py", pdf, "--heading", heading, "--out", Path(td) / "미리보기.xlsx"],
                   "미리보기 (임시 파일에만 옮겨 봄)"):
            return
    print(f"\n  저장할 곳: {rel(out)}" + ("  ← 기존 파일을 덮어씁니다 (손으로 고친 내용 포함)" if out.exists() else ""))
    if confirm():
        run(["extract_table.py", pdf, "--heading", heading, "--out", out])


# ───────────────────────── 7. 다운로드 폴더 정리 ─────────────────────────
def menu_organize():
    title("7. 다운로드 폴더 정리")
    explain("폴더 안 파일을 종류별 하위 폴더(Images, Documents …)로 옮기거나,\n"
            "              정리된 파일 이름을 '날짜_순번'(예: 2026-12-17_001.pdf)으로 바꿉니다.",
            "같은 폴더 안에서 정리됨. 옮긴 내역은 폴더의 log.txt 에 남습니다.",
            "같은 이름이 있으면 덮어쓰지 않고 번호를 붙입니다.")
    folder = pick_path("정리할 폴더", BASE / "sample_downloads")
    if not folder:
        return
    mode = ask("1 = 종류별 폴더로 옮기기, 2 = 파일 이름을 날짜_순번으로 바꾸기", "1")
    extra = ["--rename"] if mode == "2" else []
    if not run(["organize.py", folder, *extra], "미리보기 (실제로 옮기지 않음)"):
        return
    if confirm():
        run(["organize.py", folder, *extra, "--apply"])


# ───────────────────────── 8. 사진 이름 바꾸기 ─────────────────────────
def menu_rename_photos():
    title("8. 사진 이름을 촬영날짜_순번으로 바꾸기")
    explain("사진 속 촬영 날짜(없으면 파일 수정 날짜)로 이름을 '2026-12-01_001.jpg' 처럼 바꿉니다.",
            "같은 폴더 안에서 이름만 바뀜. 바로 앞 변경은 되돌릴 수 있습니다.")
    folder = pick_path("사진 폴더", BASE / "사진")
    if not folder:
        return
    mode = ask("1 = 이름 바꾸기, 2 = 마지막 변경 되돌리기", "1")
    if mode == "2":
        log = folder / ".rename_log.csv"
        if not log.exists():
            print("\n  [!] 되돌릴 기록이 없습니다.")
            return
        lines = log.read_text(encoding="utf-8").splitlines()[1:]
        print(f"\n  ── 미리보기: 마지막 변경 {len(lines)}건을 원래 이름으로 되돌립니다 ──\n")
        for l in lines[:10]:
            print("  · " + l.replace(",", "  ←  ", 1))
        if len(lines) > 10:
            print(f"  … 외 {len(lines) - 10}건")
        if confirm():
            run(["rename_photos.py", folder, "--undo"])
        return
    if not run(["rename_photos.py", folder], "미리보기 (실제로 바꾸지 않음)"):
        return
    if confirm():
        run(["rename_photos.py", folder, "--apply"])


# ───────────────────────── 메인 메뉴 ─────────────────────────
MENU = [
    ("참가자 명단", [("1", "신청서 엑셀 합치기 → 참가자명단.xlsx", menu_merge_forms)]),
    ("수료증", [("2", "수료증 만들기 (Word 파일 + 발급대장)", menu_make_docs),
               ("3", "수료증 PDF 만들기", menu_make_pdfs),
               ("4", "수료증 PDF 하나로 합치기", menu_merge_pdfs)]),
    ("PDF 도구", [("5", "PDF 를 목차 기준으로 장별로 나누기", menu_split_pdf),
                 ("6", "PDF 의 표를 엑셀로 옮기기", menu_extract_table)]),
    ("파일 정리", [("7", "다운로드 폴더 정리", menu_organize),
                 ("8", "사진 이름을 촬영날짜_순번으로 바꾸기", menu_rename_photos)]),
]
ACTIONS = {num: fn for _, items in MENU for num, _, fn in items}

WELCOME = """
  처음 쓰시나요? 사용 방법은 이렇습니다.
   1) 아래 목록에서 하고 싶은 일의 번호를 입력하고 Enter 를 누르세요.
   2) 파일·폴더를 물어보면, 괄호 안 기본값을 쓸 때는 그냥 Enter 를 누르면 됩니다.
      다른 파일을 쓰려면 경로를 입력하세요. (탐색기에서 파일을 끌어다 놓아도 됩니다)
   3) 먼저 '미리보기'로 무엇이 바뀌는지 보여 드립니다. 이때는 아무것도 바뀌지 않습니다.
   4) 괜찮으면 y, 그만두려면 n 을 입력하세요. y 를 눌러야만 실제로 실행됩니다.
"""


def show_menu():
    print(f"\n{'═' * 60}\n  작업 메뉴\n{'═' * 60}")
    for group, items in MENU:
        print(f"\n  [{group}]")
        for num, label, _ in items:
            print(f"   {num}. {label}")
    print("\n   0. 끝내기      h. 사용 방법 다시 보기")


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    os.chdir(BASE)
    print(WELCOME)
    while True:
        show_menu()
        choice = ask("번호를 입력하세요").lower()
        if choice in ("0", "q", "exit"):
            print("\n  끝냈습니다. 수고하셨습니다!\n")
            return
        if choice == "h":
            print(WELCOME)
            continue
        fn = ACTIONS.get(choice)
        if not fn:
            print(f"\n  [!] '{choice}' 는 없는 번호입니다. 목록의 번호(0~8)를 입력해 주세요.")
            continue
        try:
            fn()
        except KeyboardInterrupt:
            print("\n\n  중단했습니다.")
        except SystemExit as e:  # 하위 기능이 sys.exit 로 알린 문제
            if e.code not in (0, None):
                print(f"\n  [!] {e.code}")
        except Exception as e:
            print(f"\n  [!] 예상하지 못한 문제가 생겼습니다: {e}")
        ask("Enter 를 누르면 메뉴로 돌아갑니다")


if __name__ == "__main__":
    main()
