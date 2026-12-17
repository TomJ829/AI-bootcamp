"""신청서/ 폴더의 엑셀 파일을 모두 합쳐 참가자명단.xlsx 를 만든다.

규칙
- 열 이름 통일: '전화번호' -> '연락처' (그 밖의 같은 뜻 열 이름도 함께 통일)
- 빈 행은 버린다
- 이름 + 연락처가 같으면 중복으로 보고 처음 나온 한 행만 남긴다
- 지운 중복 행은 '중복제거' 시트에 기록한다

사용법: python merge.py [신청서폴더] [출력파일]
"""
import re
import sys
import datetime as dt
import unicodedata
from collections import Counter
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Font, PatternFill, Alignment

BASE = Path(__file__).resolve().parent
SRC_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE / "신청서"
OUT_FILE = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE / "참가자명단.xlsx"

# 원본 열 이름 -> 통일된 열 이름
COLUMN_MAP = {
    "전화번호": "연락처", "연락처": "연락처", "휴대폰": "연락처",
    "이름": "이름", "성명": "이름",
    "학번": "학번",
    "학과": "학과", "소속학과": "학과",
    "학년": "학년",
    "이메일": "이메일", "e-mail": "이메일", "email": "이메일",
    "신청일": "신청일", "접수일자": "신청일",
    "프로그램": "프로그램", "프로그램명": "프로그램", "신청 프로그램": "프로그램", "1지망": "프로그램",
    "2지망": "2지망",
    "개인정보동의": "개인정보동의",
    "비고": "비고",
}
IGNORED = {"번호"}  # 파일마다 다시 매기는 일련번호라 버린다
OUTPUT_COLUMNS = ["이름", "학번", "학과", "학년", "연락처", "이메일",
                  "프로그램", "신청일"]
# 2지망·개인정보동의·비고는 일부 양식에만 있어 결과에서 뺀다 (원본 파일에는 그대로 남아 있음)


def norm_header(v):
    return str(v).strip().lower() if v is not None else ""


def is_empty(values):
    return all(v is None or str(v).strip() == "" for v in values)


def find_header_row(rows):
    """'이름' 또는 '성명'이 들어 있는 첫 행을 머리글로 본다 (위에 제목 행이 있어도 됨)."""
    for i, row in enumerate(rows[:10]):
        names = {norm_header(v) for v in row}
        if "이름" in names or "성명" in names:
            return i
    return None


def clean_phone(v):
    """숫자만 남긴 뒤 010-1234-5678 형식으로 맞춘다."""
    if v is None:
        return ""
    digits = re.sub(r"\D", "", str(v))
    if len(digits) == 10 and not digits.startswith("0"):  # 엑셀이 앞자리 0을 지운 경우
        digits = "0" + digits
    if len(digits) == 11:
        return f"{digits[:3]}-{digits[3:7]}-{digits[7:]}"
    return digits


def clean_date(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date) or v is None:
        return v
    m = re.match(r"\s*(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})", str(v))
    return dt.date(int(m[1]), int(m[2]), int(m[3])) if m else v


def clean_grade(v):
    if v is None:
        return None
    m = re.search(r"\d", str(v))
    return int(m[0]) if m else v


def read_file(path):
    """파일의 모든 시트에서 신청자 행을 읽는다. (레코드 목록, 버린 빈 행 수)"""
    records, empty = [], 0
    wb = load_workbook(path, data_only=True)
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        h = find_header_row(rows)
        if h is None:  # '작성안내' 같은 시트는 건너뜀
            continue
        headers = [norm_header(v) for v in rows[h]]
        for offset, row in enumerate(rows[h + 1:], start=h + 2):
            if is_empty(row):
                empty += 1
                continue
            rec = {"출처파일": path.name, "시트": ws.title, "원본행": offset}
            for key, val in zip(headers, row):
                if not key or key in IGNORED:
                    continue
                col = COLUMN_MAP.get(key, key)
                if isinstance(val, str):
                    val = val.strip() or None
                rec[col] = val
            rec["연락처"] = clean_phone(rec.get("연락처"))
            rec["신청일"] = clean_date(rec.get("신청일"))
            rec["학년"] = clean_grade(rec.get("학년"))
            if rec.get("학번") is not None:
                rec["학번"] = str(rec["학번"])
            records.append(rec)
    return records, empty


HEADER_FONT = Font(bold=True, color="FFFFFF")
HEADER_FILL = PatternFill("solid", fgColor="1F3864")  # 남색


NUMBER_FORMAT = "#,##0"   # 천 단위 쉼표
MISSING_FILL = PatternFill("solid", start_color="FFFF00", end_color="FFFF00")  # 노란색
# 비어 있으면 '미기재'로 노란색 표시할 열
# (학년·이메일·신청일은 그 열이 없는 양식이 있어서 빈 칸이 흔하므로 제외)
REQUIRED_COLUMNS = {"이름", "학번", "학과", "연락처", "프로그램"}


def display_width(v):
    """엑셀 열 너비 단위로 본 글자 폭. 한글 등 전각 문자는 2칸으로 센다."""
    if v is None:
        return 0
    if isinstance(v, (dt.date, dt.datetime)):
        return 10  # yyyy-mm-dd
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return len(f"{v:,}")  # 쉼표 포함 폭
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in str(v))


def style_sheet(ws, date_columns=(), required_columns=()):
    """머리글 서식, 열 너비 자동, 첫 행 고정, 숫자 쉼표, 미기재 칸 노란색."""
    for c in ws[1]:
        c.font = HEADER_FONT
        c.fill = HEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center")
    for col_cells in ws.columns:
        letter = col_cells[0].column_letter
        header = col_cells[0].value
        width = max(display_width(c.value) for c in col_cells)
        ws.column_dimensions[letter].width = min(width + 3, 50)
        for cell in col_cells[1:]:
            if header in date_columns:
                cell.number_format = "yyyy-mm-dd"
            elif isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool):
                cell.number_format = NUMBER_FORMAT
        if header in required_columns and ws.max_row > 1:
            # 조건부 서식: 빈 칸(공백만 있는 칸 포함)을 노란색으로. 엑셀에서 값을 채우면 색이 사라진다.
            rng = f"{letter}2:{letter}{ws.max_row}"
            ws.conditional_formatting.add(
                rng, FormulaRule(formula=[f'LEN(TRIM({letter}2))=0'], fill=MISSING_FILL))
    ws.freeze_panes = "A2"


def write_sheet(ws, columns, rows, required_columns=()):
    ws.append(columns)
    for r in rows:
        ws.append([r.get(c) for c in columns])
    style_sheet(ws, date_columns={"신청일"}, required_columns=required_columns)


MISSING_LABEL = "(미기재)"


def add_count_sheet(wb, sheet_name, label, items, title, horizontal):
    """(항목, 인원) 표와 막대 차트를 담은 집계 시트를 추가한다.

    items: 표에 넣을 순서대로 정렬한 (항목, 인원) 목록
    horizontal: True 면 가로 막대(항목 이름이 길거나 많을 때), False 면 세로 막대
    """
    ws = wb.create_sheet(sheet_name)
    ws.append([label, "인원", "비율"])
    total = sum(n for _, n in items)
    for name, n in items:
        ws.append([name, n, n / total if total else 0])
    total_row = ws.max_row + 1
    ws.append(["합계", total, 1 if total else 0])
    for col in range(1, 4):
        ws.cell(row=total_row, column=col).font = Font(bold=True)
    style_sheet(ws)
    for row in ws.iter_rows(min_row=2, min_col=3, max_col=3):
        row[0].number_format = "0.0%"
    ws.column_dimensions["C"].width = 9  # '100.0%' 폭. 자동 계산은 소수 원값 기준이라 너무 넓어짐
    # 값이 비어 있던 사람들의 '(미기재)' 행은 노란색으로
    ws.conditional_formatting.add(
        f"A2:C{total_row - 1}", FormulaRule(formula=[f'$A2="{MISSING_LABEL}"'], fill=MISSING_FILL))

    n = len(items)
    chart = BarChart()
    chart.type = "bar" if horizontal else "col"
    chart.title = title
    chart.y_axis.title = "인원(명)"
    if horizontal:
        chart.x_axis.scaling.orientation = "maxMin"  # 표 순서대로 위에서 아래로
    chart.add_data(Reference(ws, min_col=2, min_row=1, max_row=n + 1), titles_from_data=True)
    chart.set_categories(Reference(ws, min_col=1, min_row=2, max_row=n + 1))
    chart.legend = None
    chart.dataLabels = DataLabelList()
    chart.dataLabels.showVal = True
    chart.series[0].graphicalProperties.solidFill = "1F3864"
    chart.x_axis.delete = False
    chart.y_axis.delete = False
    chart.width = 18
    chart.height = max(8, n * 0.55) if horizontal else 9
    ws.add_chart(chart, "E2")


def add_dept_sheet(wb, rows):
    """학과별 인원: 인원 많은 순, 가로 막대."""
    counts = Counter(r.get("학과") or MISSING_LABEL for r in rows)
    items = sorted(counts.items(), key=lambda kv: (kv[0] == MISSING_LABEL, -kv[1], kv[0]))
    add_count_sheet(wb, "학과별인원", "학과", items, "학과별 참가 인원", horizontal=True)


def add_grade_sheet(wb, rows):
    """학년별 인원: 1~4학년 순서(인원이 0이어도 표시), 미기재는 맨 끝, 세로 막대."""
    counts = Counter(r.get("학년") for r in rows)
    items = [(f"{g}학년", counts.get(g, 0)) for g in range(1, 5)]
    # 1~4 밖의 값(예: 5학년)이 있으면 그대로 표시
    items += [(f"{g}학년", n) for g, n in sorted(counts.items(), key=lambda kv: str(kv[0]))
              if g is not None and g not in range(1, 5)]
    if counts.get(None):
        items.append((MISSING_LABEL, counts[None]))
    add_count_sheet(wb, "학년별인원", "학년", items, "학년별 참가 인원", horizontal=False)


def main():
    files = sorted(p for p in SRC_DIR.glob("*.xlsx")
                   if not p.name.startswith("~$") and p.resolve() != OUT_FILE.resolve())
    if not files:
        sys.exit(f"엑셀 파일이 없습니다: {SRC_DIR}")

    all_rows, empty_total = [], 0
    for f in files:
        recs, empty = read_file(f)
        print(f"  {f.name}: {len(recs)}행" + (f" (빈 행 {empty}개 버림)" if empty else ""))
        all_rows += recs
        empty_total += empty

    kept, removed, seen = [], [], {}
    for r in all_rows:
        name, phone = (r.get("이름") or "").strip(), r.get("연락처") or ""
        # 연락처가 비어 있으면 같은 사람인지 확인할 수 없으므로 중복으로 보지 않는다
        key = (name, phone) if name and phone else None
        if key and key in seen:
            first = seen[key]
            removed.append({**r, "남긴행": f'{first["출처파일"]} {first["원본행"]}행',
                            "사유": "이름+연락처 중복"})
        else:
            if key:
                seen[key] = r
            kept.append(r)

    wb = Workbook()
    ws = wb.active
    ws.title = "참가자명단"
    write_sheet(ws, ["순번"] + OUTPUT_COLUMNS + ["출처파일"],
                [{"순번": i, **r} for i, r in enumerate(kept, start=1)],
                required_columns=REQUIRED_COLUMNS)
    write_sheet(wb.create_sheet("중복제거"),
                ["출처파일", "시트", "원본행", "이름", "연락처", "학번", "프로그램", "신청일", "남긴행", "사유"],
                removed)
    add_dept_sheet(wb, kept)
    add_grade_sheet(wb, kept)
    try:
        wb.save(OUT_FILE)
    except PermissionError:
        sys.exit(f"\n저장 실패: {OUT_FILE.name} 파일이 엑셀에서 열려 있습니다. 엑셀을 닫고 다시 실행하세요.")

    no_phone = sum(1 for r in kept if not r.get("연락처"))
    print()
    print(f"읽은 파일 수   : {len(files)}개")
    print(f"원본 총 행 수  : {len(all_rows)}행 (머리글 제외, 빈 행 {empty_total}개는 별도로 버림)")
    print(f"중복 수        : {len(removed)}행")
    print(f"최종 인원      : {len(kept)}명")
    if no_phone:
        print(f"참고: 연락처가 비어 있어 중복 검사에서 빠진 행 {no_phone}개")
    print(f"저장: {OUT_FILE}")


if __name__ == "__main__":
    main()
