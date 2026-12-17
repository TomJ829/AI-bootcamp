"""output/수료증/ 의 수료증 docx 중 일부를 골라 Word 로 PDF 변환한다.

사용법:
    python make_pdfs.py               # 무작위 9명
    python make_pdfs.py --count 5     # 무작위 5명
    python make_pdfs.py --all         # 전체
    python make_pdfs.py --files 수료증_강서연.docx 수료증_황현우.docx   # 지정한 파일만

PDF 는 output/수료증_PDF/ 에 같은 이름.pdf 로 저장한다.
변환에는 make_docs.py 의 PowerShell(Word COM) 스크립트를 그대로 쓴다.
"""
import argparse
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from make_docs import OUT_DIR, PDF_DIR, PS_CONVERT


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=9, help="무작위로 고를 인원 (기본 9)")
    ap.add_argument("--all", action="store_true", help="전체 변환")
    ap.add_argument("--files", nargs="+", help="변환할 docx 파일 이름 (output/수료증/ 안)")
    args = ap.parse_args()

    docs = sorted(OUT_DIR.glob("수료증_*.docx"))
    if not docs:
        sys.exit(f"{OUT_DIR} 에 수료증 docx 가 없습니다. make_docs.py 를 먼저 실행하세요.")
    if args.files:
        picked = [OUT_DIR / Path(f).name for f in args.files]
        lost = [p.name for p in picked if not p.exists()]
        if lost:
            sys.exit(f"없는 파일: {lost}")
    elif args.all:
        picked = docs
    else:
        picked = sorted(random.sample(docs, min(args.count, len(docs))))

    for d in picked:
        pdf = PDF_DIR / (d.stem + ".pdf")
        if pdf.exists():
            try:
                pdf.unlink()
            except PermissionError:
                sys.exit(f"'{pdf.name}' 이(가) PDF 뷰어 등에서 열려 있습니다. 닫고 다시 실행하세요.")

    PDF_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / "src"
        src.mkdir()
        for d in picked:
            shutil.copy2(d, src / d.name)
        ps1 = Path(td) / "convert.ps1"
        ps1.write_text(PS_CONVERT, encoding="ascii")
        res = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1),
             "-Src", str(src), "-Dst", str(PDF_DIR)],
            capture_output=True, text=True, encoding="utf-8", errors="replace")

    missing = [d.name for d in picked if not (PDF_DIR / (d.stem + ".pdf")).exists()]
    if res.returncode != 0 or missing:
        sys.exit(f"PDF 변환 실패: {missing}\n{res.stdout}\n{res.stderr}")

    print(f"PDF {len(picked)}개 생성 → {PDF_DIR}")
    for d in picked:
        print("  " + d.stem + ".pdf")


if __name__ == "__main__":
    main()
