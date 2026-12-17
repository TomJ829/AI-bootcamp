"""PDF 의 목차를 읽어 장마다 따로 저장한다.

사용법:
    python split_pdf.py          # 목차에서 찾은 장별 페이지 범위만 보여줌 (파일 안 만듦)
    python split_pdf.py --yes    # 확인 후 실제로 나눠 저장
    python split_pdf.py 다른파일.pdf --yes

- 기본 대상: output/수료증_PDF/학과안내.pdf
- 결과: 같은 폴더의 학과안내_장별/학과안내_1장_대학소개.pdf ...
- 목차 줄 형식: '제N장 제목 ........ 시작쪽'
  장의 끝쪽 = 다음 장 시작쪽 - 1, 마지막 장은 PDF 마지막 쪽까지
- 목차의 쪽 번호가 PDF 의 실제 쪽 순서와 같다고 가정한다 (본문 꼬리말 쪽 번호로 검사)
"""
import argparse
import re
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter

BASE = Path(__file__).resolve().parent
DEFAULT_PDF = BASE / "output" / "수료증_PDF" / "학과안내.pdf"
TOC_LINE = re.compile(r"제\s*(\d+)\s*장\s+(.+?)\s*[.·…]{3,}\s*(\d+)")


def find_toc(reader):
    for idx, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        if re.search(r"목\s*차", text):
            entries = [(int(n), t.strip(), int(p)) for n, t, p in TOC_LINE.findall(text)]
            if entries:
                return idx + 1, entries
    sys.exit("목차 페이지를 찾지 못했습니다.")


def make_ranges(entries, total):
    ranges = []
    for i, (num, title, start) in enumerate(entries):
        end = entries[i + 1][2] - 1 if i + 1 < len(entries) else total
        if not (1 <= start <= end <= total):
            sys.exit(f"제{num}장 범위가 이상합니다: {start}~{end}쪽 (PDF 총 {total}쪽)")
        ranges.append((num, title, start, end))
    return ranges


def check_page_numbers(reader, ranges):
    """각 장 시작쪽 꼬리말의 '- N -' 이 목차 번호와 같은지 확인."""
    problems = []
    for num, _, start, _ in ranges:
        text = reader.pages[start - 1].extract_text() or ""
        m = re.search(r"-\s*(\d+)\s*-", text)
        if m and int(m.group(1)) != start:
            problems.append(f"제{num}장: 목차 {start}쪽, 실제 꼬리말 {m.group(1)}쪽")
        if f"제{num}장" not in text.replace(" ", "").replace("\u3000", ""):
            problems.append(f"제{num}장: {start}쪽에 '제{num}장' 제목이 보이지 않음")
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?", default=str(DEFAULT_PDF))
    ap.add_argument("--yes", action="store_true", help="확인했으니 실제로 나눠 저장")
    args = ap.parse_args()

    src = Path(args.pdf)
    reader = PdfReader(src)
    total = len(reader.pages)
    toc_page, entries = find_toc(reader)
    ranges = make_ranges(entries, total)

    print(f"{src.name}: 총 {total}쪽, 목차는 {toc_page}쪽")
    if ranges[0][2] > 1:
        print(f"  (앞부분 1~{ranges[0][2] - 1}쪽: 표지·목차 → 장에 포함하지 않음)")
    for num, title, s, e in ranges:
        print(f"  제{num}장 {title:<14} {s:>3} ~ {e:>3}쪽  ({e - s + 1}쪽)")
    problems = check_page_numbers(reader, ranges)
    for p in problems:
        print("  [주의] " + p)

    if not args.yes:
        print("\n범위를 확인한 뒤 --yes 를 붙여 다시 실행하면 저장합니다.")
        return

    out_dir = src.parent / f"{src.stem}_장별"
    out_dir.mkdir(exist_ok=True)
    for num, title, s, e in ranges:
        writer = PdfWriter()
        for i in range(s - 1, e):
            writer.add_page(reader.pages[i])
        safe = re.sub(r'[\\/:*?"<>|\s]', "", title)
        out = out_dir / f"{src.stem}_{num}장_{safe}.pdf"
        try:
            with open(out, "wb") as fp:
                writer.write(fp)
        except PermissionError:
            sys.exit(f"'{out.name}' 이(가) 열려 있습니다. 닫고 다시 실행하세요.")
        print(f"저장: {out.relative_to(src.parent)}  ({e - s + 1}쪽)")


if __name__ == "__main__":
    main()
