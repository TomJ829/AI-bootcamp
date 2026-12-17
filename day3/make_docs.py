"""수료증 일괄 생성 스크립트.

수료증_템플릿.docx 의 {{이름}} {{학과}} {{학년}} {{과정명}} {{발급일}} 자리를
참가자 명단(기본: 연습3_문서생성/참가자명단_백업.xlsx)의 값으로 채워
output/수료증/수료증_이름.docx 로 저장하고, 누구에게 몇 번을 발급했는지
output/발급대장.xlsx 에 남긴다 (수료번호, 이름, 학과, 발급일, 파일이름).

사용법:
    python make_docs.py            # 전체 생성
    python make_docs.py --limit 3  # 수료번호 앞에서 3명만 생성 (미리보기)
    python make_docs.py --roster 참가자명단.xlsx --sheet 참가자명단   # 다른 명단 사용
    python make_docs.py --no-pdf   # PDF 는 만들지 않음

- 과정명: 명단에 '프로그램' 열이 있으면 그 값, 없으면 DEFAULT_COURSE('AI 부트캠프 과정')
- 수료번호: DCU-AI-2026-001 형식, 이름 가나다순으로 부여 (전체 명단 기준)
  동명이인은 명단 순서대로 앞사람이 먼저 번호를 받는다
- 템플릿에 {{수료번호}} 자리가 있으면 거기에 넣고, 없으면 맨 위 빈 줄에
  '수료번호: DCU-AI-2026-001' 을 왼쪽 정렬로 넣는다 (템플릿 파일은 수정하지 않음)
- 동명이인 파일명: 명단 순서대로 모두 번호를 붙임 (수료증_이름_1.docx, 수료증_이름_2.docx ...)
- 학년이 비어 있거나 숫자가 아니면(예: '미기재') '소속: 학과 학년학년' 대신 '소속: 학과' 로만 표시
- 실행할 때마다 output/수료증/ 의 기존 수료증_*.docx 를 지우고 새로 만든다
  (폴더 내용과 발급대장이 항상 일치하도록)
- PDF: 만든 docx 를 Microsoft Word(PowerShell COM)로 변환해 output/수료증_PDF/ 에 저장
  (기존 수료증_*.pdf 는 지우고 새로 만든다. Word 가 설치돼 있어야 함)
- 외부 라이브러리는 openpyxl 만 사용 (docx 는 zip/XML 직접 치환)
"""
import argparse
import re
import subprocess
import sys
import tempfile
import zipfile
from collections import Counter
from pathlib import Path
from xml.sax.saxutils import escape

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

BASE = Path(__file__).resolve().parent
TEMPLATE = BASE / "templates" / "수료증_템플릿.docx"
ROSTER = BASE / "연습3_문서생성" / "참가자명단_백업.xlsx"
SHEET = None  # None 이면 첫 번째 시트
DEFAULT_COURSE = "AI 부트캠프 과정"
OUT_DIR = BASE / "output" / "수료증"
LEDGER = BASE / "output" / "발급대장.xlsx"
PDF_DIR = BASE / "output" / "수료증_PDF"

# Word 로 docx -> pdf 변환하는 PowerShell 스크립트 (경로는 인자로 받으므로 본문은 ASCII 만 사용)
PS_CONVERT = r"""
param([string]$Src, [string]$Dst)
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$n = 0
try {
  foreach ($f in Get-ChildItem -LiteralPath $Src -Filter '*.docx') {
    $out = Join-Path $Dst ([IO.Path]::ChangeExtension($f.Name, '.pdf'))
    $doc = $word.Documents.Open($f.FullName, $false, $true)
    try { $doc.SaveAs2([string]$out, 17) } finally { $doc.Close(0) }
    $n++
  }
} finally {
  $word.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}
Write-Output "converted=$n"
"""
ISSUE_DATE = "2026년 12월 17일"
NUMBER_PREFIX = "DCU-AI-2026-"

PLACEHOLDER = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


def load_people(roster=None, sheet=None):
    roster = Path(roster) if roster else ROSTER
    sheet = sheet or SHEET
    wb = openpyxl.load_workbook(roster, data_only=True)
    ws = wb[sheet] if sheet else wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip() if h is not None else "" for h in next(rows)]
    col = {h: i for i, h in enumerate(header)}
    for need in ("이름", "학과"):
        if need not in col:
            sys.exit(f"명단에 '{need}' 열이 없습니다: {header}")

    def cell(r, name):
        if name not in col:
            return ""
        v = r[col[name]]
        return "" if v is None else str(v).strip()

    people = []
    for r in rows:
        if not cell(r, "이름"):
            continue
        people.append({
            "이름": cell(r, "이름"),
            "학번": cell(r, "학번"),
            "학과": cell(r, "학과"),
            "학년": cell(r, "학년") if cell(r, "학년").isdigit() else "",
            "과정명": cell(r, "프로그램") or DEFAULT_COURSE,
            "발급일": ISSUE_DATE,
        })
    return people


def assign_filenames(people):
    total = Counter(p["이름"] for p in people)
    seen = Counter()
    for p in people:
        seen[p["이름"]] += 1
        n = seen[p["이름"]]
        safe = re.sub(r'[\\/:*?"<>|]', "_", p["이름"])
        # 동명이인이면 첫 사람부터 모두 _1, _2 ... 를 붙인다
        p["파일명"] = f"수료증_{safe}_{n}.docx" if total[p["이름"]] > 1 else f"수료증_{safe}.docx"


def assign_numbers(people):
    """이름 가나다순으로 수료번호를 매기고, 번호 순으로 정렬한 목록을 돌려준다.

    한글 음절은 유니코드 순서가 가나다순과 같다. sorted 는 안정 정렬이라
    동명이인은 명단 순서(= 파일명 _1, _2 순서)를 그대로 따른다.
    """
    ordered = sorted(people, key=lambda p: p["이름"])
    width = max(3, len(str(len(ordered))))
    for i, p in enumerate(ordered, 1):
        p["수료번호"] = f"{NUMBER_PREFIX}{i:0{width}d}"
    return ordered


def number_paragraph(number):
    return ('<w:p><w:pPr><w:jc w:val="left"/></w:pPr>'
            f'<w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>수료번호: {escape(number)}</w:t></w:r></w:p>')


def fill_xml(xml, person, is_main):
    # 학년이 비어 있으면 ' {{학년}}학년' 덩어리를 통째로 제거
    if not person["학년"]:
        xml = re.sub(r"\s*\{\{\s*학년\s*\}\}학년", "", xml)

    # 템플릿에 {{수료번호}} 자리가 없으면 본문 맨 위 빈 줄을 번호 줄로 바꾼다
    if is_main and not re.search(r"\{\{\s*수료번호\s*\}\}", xml):
        para = number_paragraph(person["수료번호"])
        new, n = re.subn(r"(<w:body>)<w:p/>", lambda m: m.group(1) + para, xml, count=1)
        if not n:  # 맨 위가 빈 줄이 아니면 맨 앞에 새 줄로 끼워 넣는다
            new, n = re.subn(r"(<w:body>)", lambda m: m.group(1) + para, xml, count=1)
        xml = new

    missing = []

    def repl(m):
        key = m.group(1)
        if key not in person:
            missing.append(key)
            return m.group(0)
        return escape(person[key])

    xml = PLACEHOLDER.sub(repl, xml)
    if missing:
        sys.exit(f"명단에 없는 자리표시자: {sorted(set(missing))}")
    return xml


def make_doc(template_zip, person, out_path):
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as out:
        for item in template_zip.infolist():
            data = template_zip.read(item.filename)
            if item.filename.startswith("word/") and item.filename.endswith(".xml"):
                is_main = item.filename == "word/document.xml"
                text = data.decode("utf-8")
                if "{{" in text or is_main:
                    data = fill_xml(text, person, is_main).encode("utf-8")
            # writestr 는 넘긴 ZipInfo 를 수정하므로 템플릿 쪽 정보를 보호하려고 새로 만든다
            info = zipfile.ZipInfo(item.filename, date_time=item.date_time)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = item.external_attr
            out.writestr(info, data)


def write_ledger(issued):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "발급대장"
    cols = ["수료번호", "이름", "학과", "발급일", "파일이름"]
    widths = [20, 10, 24, 16, 28]
    ws.append(cols)
    for p in issued:
        ws.append([p["수료번호"], p["이름"], p["학과"], p["발급일"], p["파일명"]])
    head_fill = PatternFill("solid", fgColor="DDEBF7")
    for c, w in zip(ws[1], widths):
        c.font = Font(bold=True)
        c.fill = head_fill
        c.alignment = Alignment(horizontal="center")
        ws.column_dimensions[c.column_letter].width = w
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    try:
        wb.save(LEDGER)
    except PermissionError:
        sys.exit(f"발급대장이 다른 프로그램(엑셀 등)에서 열려 있어 저장하지 못했습니다: {LEDGER}")


def convert_pdfs(expected):
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    for old in PDF_DIR.glob("수료증_*.pdf"):
        try:
            old.unlink()
        except PermissionError:
            sys.exit(f"'{old.name}' 이(가) PDF 뷰어 등에서 열려 있습니다. 닫고 다시 실행하세요.")
    with tempfile.TemporaryDirectory() as td:
        ps1 = Path(td) / "convert.ps1"
        ps1.write_text(PS_CONVERT, encoding="ascii")
        res = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1),
             "-Src", str(OUT_DIR), "-Dst", str(PDF_DIR)],
            capture_output=True, text=True, encoding="utf-8", errors="replace")
    made = sorted(PDF_DIR.glob("수료증_*.pdf"))
    if res.returncode != 0 or len(made) != expected:
        sys.exit(f"PDF 변환 실패 ({len(made)}/{expected}개)\n{res.stdout}\n{res.stderr}")
    return len(made)


def doc_text(path):
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml").decode("utf-8")
    paras = re.findall(r"<w:p[ >].*?</w:p>", xml, re.S)
    lines = ["".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p)) for p in paras]
    return [l for l in lines if l.strip()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, help="수료번호 앞에서 N명만 생성")
    ap.add_argument("--roster", help="명단 엑셀 파일 (기본: 참가자명단_백업.xlsx)")
    ap.add_argument("--sheet", help="시트 이름 (기본: 첫 번째 시트)")
    ap.add_argument("--no-pdf", action="store_true", help="PDF 변환을 건너뜀")
    args = ap.parse_args()

    people = load_people(args.roster, args.sheet)
    assign_filenames(people)          # 파일명 번호: 전체 명단 순서 기준
    ordered = assign_numbers(people)  # 수료번호: 전체 명단 이름 가나다순 기준
    if len({p["파일명"] for p in people}) != len(people):
        sys.exit("파일명이 겹치는 사람이 있습니다. 이름에 특수문자가 있는지 확인하세요.")
    targets = ordered[: args.limit] if args.limit else ordered

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in OUT_DIR.glob("수료증_*.docx"):
        try:
            old.unlink()
        except PermissionError:
            sys.exit(f"'{old.name}' 이(가) Word 등에서 열려 있습니다. 닫고 다시 실행하세요.")
    with zipfile.ZipFile(TEMPLATE) as tz:
        for p in targets:
            make_doc(tz, p, OUT_DIR / p["파일명"])
    write_ledger(targets)

    print(f"{len(targets)}/{len(people)}명 생성 → {OUT_DIR}")
    print(f"발급대장 → {LEDGER}  ({targets[0]['수료번호']} ~ {targets[-1]['수료번호']})")
    if not args.no_pdf:
        print(f"PDF {convert_pdfs(len(targets))}개 생성 → {PDF_DIR}")
    dup = sum(1 for p in people if re.search(r"_\d+\.docx$", p["파일명"]))
    no_grade = sum(1 for p in people if not p["학년"])
    print(f"(전체 기준) 동명이인 번호 붙은 파일: {dup}개, 학년 빈칸: {no_grade}명")

    if args.limit:
        for p in targets:
            print(f"\n--- {p['파일명']} ---")
            for line in doc_text(OUT_DIR / p["파일명"]):
                print("  " + line)


if __name__ == "__main__":
    main()
