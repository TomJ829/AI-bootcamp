"""PDF 에서 '신청 자격' 표를 찾아 엑셀로 옮기고, 원본과 행 수를 대조한다.

사용법:
    python extract_table.py
    python extract_table.py 다른공고.pdf --heading "신청 자격"

- 기본 대상: output/수료증_PDF/장학금_공고.pdf → 같은 폴더의 장학금_신청자격.xlsx
- 글자가 없는(스캔 이미지) PDF 는 OCR 이 필요하므로 멈추고 알린다
- 제목('신청 자격') 바로 아래에 있는 첫 번째 표를 고른다
- 셀 안 줄 합치기
  · 칸 중간에서 끝난 줄 → 원래 줄바꿈 → 공백 하나로 잇는다
  · 칸 끝까지 찬 줄 → 자동 줄바꿈. Word 는 공백 자리에서 줄이 바뀌면 그 공백을 PDF 에
    남기지 않으므로 '재|학생'(단어 중간)과 '학기|등록금'(공백 자리)을 구분할 수 없다.
    한글|한글 이면 붙이고, 그 밖(숫자·기호 끝)이면 띄운 뒤, 이 칸들은 '추측'으로 표시한다
    (엑셀에서 노란색 + 메모, 실행 결과에 목록 출력) → 원본과 눈으로 대조할 것
- 행 수 대조: (1) PDF 표의 가로 괘선 수로 센 원본 행 수
              (2) 추출한 행 수  (3) 저장한 엑셀을 다시 읽은 행 수  → 셋이 같아야 통과
"""
import argparse
import sys
from pathlib import Path

import openpyxl
import pdfplumber
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

BASE = Path(__file__).resolve().parent
DEFAULT_PDF = BASE / "output" / "수료증_PDF" / "장학금_공고.pdf"


def find_heading_top(page, heading):
    words = page.extract_words()
    target = heading.replace(" ", "")
    for i in range(len(words)):
        joined = ""
        for w in words[i:i + 4]:
            joined += w["text"]
            if target in joined:
                return words[i]["top"]
    return None


def cell_text(page, bbox, fallback):
    """셀 안 글자를 줄 단위로 모아, 자동 줄바꿈과 원래 줄바꿈을 구분해 합친다."""
    if bbox is None:
        return (fallback or "").replace("\n", " ").strip(), False
    x0, top, x1, bottom = bbox
    chars = [c for c in page.chars
             if x0 <= (c["x0"] + c["x1"]) / 2 <= x1 and top <= (c["top"] + c["bottom"]) / 2 <= bottom]
    lines = []
    for c in sorted(chars, key=lambda c: (round(c["top"]), c["x0"])):
        if lines and abs(c["top"] - lines[-1][0]["top"]) < 2:
            lines[-1].append(c)
        else:
            lines.append([c])
    lines = [l for l in lines if "".join(c["text"] for c in l).strip()]
    if not lines:
        return "", False
    text, guessed = "", False
    for i, line in enumerate(lines):
        raw = "".join(c["text"] for c in line)
        if i == 0:
            text = raw.strip()
            continue
        prev = lines[i - 1]
        prev_raw = "".join(c["text"] for c in prev)
        last_visible = max(c["x1"] for c in prev if c["text"].strip())
        auto_wrap = last_visible >= x1 - 6          # 앞 줄이 칸 끝까지 찼다
        cur = raw.strip()
        if not auto_wrap or prev_raw.endswith(" "):
            glue = " "
        else:
            guessed = True
            glue = "" if is_hangul(text[-1]) and is_hangul(cur[0]) else " "
        text = text + glue + cur
    return " ".join(text.split()), guessed


def is_hangul(ch):
    return "\uac00" <= ch <= "\ud7a3"


def count_ruled_rows(page, bbox):
    """표 영역 안 가로 괘선의 서로 다른 높이 수 - 1 = 행 수 (머리글 포함)."""
    x0, top, x1, bottom = bbox
    ys = sorted({round(e["top"], 1) for e in page.edges
                 if e["orientation"] == "h" and top - 1 <= e["top"] <= bottom + 1
                 and e["x0"] < x1 and e["x1"] > x0})
    merged = []
    for y in ys:  # 같은 선이 두께 때문에 두 번 잡히는 것을 합친다
        if not merged or y - merged[-1] > 2:
            merged.append(y)
    return len(merged) - 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?", default=str(DEFAULT_PDF))
    ap.add_argument("--heading", default="신청 자격")
    ap.add_argument("--out", help="엑셀 저장 경로 (기본: PDF 폴더/장학금_신청자격.xlsx)")
    args = ap.parse_args()

    src = Path(args.pdf)
    out = Path(args.out) if args.out else src.parent / "장학금_신청자격.xlsx"

    found = None
    with pdfplumber.open(src) as pdf:
        if not any(p.chars for p in pdf.pages):
            sys.exit("PDF 에 글자 정보가 없습니다 (스캔 이미지). OCR 로 글자를 먼저 인식해야 합니다.")
        for pno, page in enumerate(pdf.pages, 1):
            top = find_heading_top(page, args.heading)
            if top is None:
                continue
            below = [t for t in page.find_tables() if t.bbox[1] > top]
            if below:
                table = min(below, key=lambda t: t.bbox[1])
                rough = table.extract()
                cells = [[cell_text(page, cb, rough[ri][ci]) for ci, cb in enumerate(r.cells)]
                         for ri, r in enumerate(table.rows)]
                rows = [[t for t, _ in r] for r in cells]
                guesses = [(ri + 1, ci + 1) for ri, r in enumerate(cells) for ci, (_, g) in enumerate(r) if g]
                found = (pno, rows, count_ruled_rows(page, table.bbox), guesses)
                break
    if not found:
        sys.exit(f"'{args.heading}' 제목 아래에서 표를 찾지 못했습니다.")
    pno, rows, ruled_rows, guesses = found

    header, data = rows[0], rows[1:]
    bad = [i for i, r in enumerate(data, 2) if len(r) != len(header) or not any(r)]
    empty = [(i, header[j]) for i, r in enumerate(data, 2) for j, c in enumerate(r) if not c]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "신청자격"
    ws.append(header)
    for r in data:
        ws.append(r)
    thin = Side(style="thin", color="999999")
    for row in ws.iter_rows():
        for c in row:
            c.border = Border(top=thin, bottom=thin, left=thin, right=thin)
            c.alignment = Alignment(vertical="center", wrap_text=True)
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="D9E2F3")
        c.alignment = Alignment(horizontal="center", vertical="center")
    for col, w in zip("ABCDEFGHIJ", [8, 20, 38, 16, 22, 22, 16, 16, 16, 16]):
        ws.column_dimensions[col].width = w
    yellow = PatternFill("solid", fgColor="FFF2CC")
    for r, c in guesses:
        cell = ws.cell(r, c)
        cell.fill = yellow
        cell.comment = Comment("PDF 에서 자동 줄바꿈된 칸 - 띄어쓰기를 추측함. 원본과 대조하세요.", "extract_table")
    ws.freeze_panes = "A2"
    try:
        wb.save(out)
    except PermissionError:
        sys.exit(f"'{out.name}' 이(가) 엑셀에서 열려 있습니다. 닫고 다시 실행하세요.")

    excel_rows = openpyxl.load_workbook(out).active.max_row

    print(f"{src.name} {pno}쪽 '{args.heading}' 표 → {out}")
    print(f"  열: {header}")
    print("행 수 대조 (머리글 포함)")
    print(f"  원본 PDF 표 (괘선 기준) : {ruled_rows}행")
    print(f"  추출한 표               : {len(rows)}행")
    print(f"  저장한 엑셀             : {excel_rows}행")
    ok = ruled_rows == len(rows) == excel_rows and not bad
    print(f"  → {'일치' if ok else '불일치'} (데이터 {len(data)}행 + 머리글 1행)")
    if bad:
        print(f"  [주의] 열 수가 안 맞거나 빈 행: 엑셀 {bad}행")
    if empty:
        print(f"  [참고] 빈 칸: {empty}")
    if guesses:
        print(f"띄어쓰기 추측 칸 {len(guesses)}개 (엑셀에서 노란색) — 원본과 대조 필요:")
        for r, c in guesses:
            print(f"  {ws.cell(r, c).coordinate}  {header[c - 1]}: {rows[r - 1][c - 1]}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
