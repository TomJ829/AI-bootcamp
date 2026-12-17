"""output/수료증_PDF/ 의 수료증 PDF 를 이름(가나다)순으로 합쳐 수료증_전체.pdf 를 만든다.

사용법:
    python merge_pdfs.py

- 합칠 대상: output/수료증_PDF/수료증_*.pdf (결과 파일 수료증_전체.pdf 는 제외)
- 각 수료증 첫 페이지에 이름으로 책갈피를 단다
"""
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter

BASE = Path(__file__).resolve().parent
PDF_DIR = BASE / "output" / "수료증_PDF"
RESULT = PDF_DIR / "수료증_전체.pdf"


def main():
    files = sorted(
        (f for f in PDF_DIR.glob("수료증_*.pdf") if f.name != RESULT.name),
        key=lambda f: f.stem,  # '수료증_이름' 이라 이름 가나다순과 같다
    )
    if not files:
        sys.exit(f"{PDF_DIR} 에 합칠 수료증 PDF 가 없습니다.")

    writer = PdfWriter()
    for f in files:
        start = len(writer.pages)
        for page in PdfReader(f).pages:
            writer.add_page(page)
        writer.add_outline_item(title=f.stem.removeprefix("수료증_"), page_number=start)

    try:
        with open(RESULT, "wb") as fp:
            writer.write(fp)
    except PermissionError:
        sys.exit(f"'{RESULT.name}' 이(가) PDF 뷰어 등에서 열려 있습니다. 닫고 다시 실행하세요.")

    print(f"{len(files)}개 PDF, {len(writer.pages)}쪽 → {RESULT}")
    for i, f in enumerate(files, 1):
        print(f"  {i}. {f.name}")


if __name__ == "__main__":
    main()
