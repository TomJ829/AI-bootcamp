"""sample_downloads 폴더의 파일을 확장자별 하위 폴더로 정리합니다.

기본은 미리보기(dry-run)라서 어디로 갈지 목록만 보여주고 아무것도 옮기지 않습니다.
실제로 옮기려면 --apply 를 붙이세요.
같은 이름의 파일은 절대 덮어쓰지 않고, 옮긴 내역은 정리한 폴더의 log.txt 에 남깁니다.

    python organize.py                       # 미리보기
    python organize.py --apply               # 실제로 이동
    python organize.py 다른폴더 --apply      # 다른 폴더 정리

--rename 을 붙이면 분류 폴더(Images, Documents, ...) 안의 파일 이름을
'날짜_순번' 형식으로 바꿉니다.  예) 과제_최종_최종2.docx -> 2026-12-17_001.docx
날짜는 파일 수정 날짜이고, 폴더마다 같은 날짜 안에서 수정 시각 순으로 번호를 매깁니다.
이미 이 형식인 파일은 그대로 두고, 새 파일은 그 다음 번호부터 받습니다.

    python organize.py --rename              # 이름 변경 미리보기
    python organize.py --rename --apply      # 실제로 이름 변경
"""

import argparse
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

# 규칙: 대상 폴더 이름 -> 확장자 목록 (소문자, 점 포함)
# 규칙을 바꾸려면 여기만 고치면 됩니다.
RULES = {
    "Images": [".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".svg", ".heic", ".ico"],
    "Documents": [".pdf", ".doc", ".docx", ".hwp", ".hwpx", ".txt", ".md", ".rtf", ".ppt", ".pptx"],
    "Spreadsheets": [".xls", ".xlsx", ".csv", ".tsv"],
    "Archives": [".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz"],
    "Videos": [".mp4", ".mov", ".avi", ".mkv", ".wmv", ".webm"],
    "Audio": [".mp3", ".wav", ".flac", ".aac", ".m4a", ".ogg"],
    "Installers": [".exe", ".msi", ".dmg", ".pkg", ".apk"],
    "Code": [".py", ".js", ".ts", ".html", ".css", ".json", ".java", ".c", ".cpp", ".ipynb"],
}
OTHERS = "Others"  # 어떤 규칙에도 맞지 않는 파일

# 안전 규칙
# 1) 덮어쓰기 금지: 같은 이름이 있으면 'name (1).ext' 처럼 번호를 붙이고, 옮기기 직전에도 다시 확인
# 2) 로그 남기기: --apply 로 옮긴 내역을 정리한 폴더의 log.txt 에 계속 이어서 기록
#    (log.txt 자신은 정리 대상에서 빠집니다)
LOG_NAME = "log.txt"

# 이름 형식: 2026-12-17_001.docx
NAME_PATTERN = re.compile(r"^(\d{4}-\d{2}-\d{2})_(\d{3})$")

EXT_TO_FOLDER = {ext: folder for folder, exts in RULES.items() for ext in exts}


def target_folder(path: Path) -> str:
    return EXT_TO_FOLDER.get(path.suffix.lower(), OTHERS)


def unique_destination(dest: Path, taken: set) -> Path:
    """같은 이름이 이미 있으면 'name (1).ext' 처럼 번호를 붙입니다."""
    candidate = dest
    n = 1
    while candidate.exists() or candidate in taken:
        candidate = dest.with_name(f"{dest.stem} ({n}){dest.suffix}")
        n += 1
    return candidate


def plan_moves(root: Path):
    """(원본, 목적지) 목록을 만듭니다. 하위 폴더, 숨김 파일, 로그 파일은 건드리지 않습니다."""
    moves = []
    taken = set()
    for f in sorted(root.iterdir(), key=lambda p: p.name.lower()):
        if not f.is_file() or f.name.startswith(".") or f.name.lower() == LOG_NAME:
            continue
        dest = unique_destination(root / target_folder(f) / f.name, taken)
        taken.add(dest)
        moves.append((f, dest))
    return moves


def safe_move(src: Path, dest: Path, taken: set):
    """덮어쓰기 금지: 옮기기 직전에 다시 확인하고, 이름이 겹치면 번호를 붙입니다.
    (최종 목적지, 결과) 를 돌려줍니다. 결과는 '이동', '이동(이름변경)', '실패: ...'."""
    final = unique_destination(dest, taken)
    try:
        final.parent.mkdir(exist_ok=True)
        if final.exists():  # 만에 하나 그 사이에 생긴 파일이 있으면 절대 덮어쓰지 않음
            raise FileExistsError(f"이미 있음: {final.name}")
        shutil.move(str(src), str(final))
    except Exception as e:
        return dest, f"실패: {e}"
    return final, "이동" if final.name == src.name else "이동(이름변경)"


def write_log(root: Path, started: datetime, title: str, rows):
    """이번 실행의 기록을 log.txt 끝에 이어서 적습니다 (이전 기록은 지우지 않음).
    rows: (시각, 원래, 바뀐 결과, 결과) 목록. 실패 개수를 돌려줍니다."""
    counts = {}
    for *_, r in rows:
        key = "실패" if r.startswith("실패") else r
        counts[key] = counts.get(key, 0) + 1
    width = max(len(src) for _, src, _, _ in rows)
    lines = [f"===== {started:%Y-%m-%d %H:%M:%S}  {title} 시작: {root.resolve()}  (파일 {len(rows)}개) ====="]
    for t, src, dest, result in rows:
        lines.append(f"[{t}] {result:<10} {src:<{width}}  ->  {dest}")
    lines.append("===== 완료: " + ", ".join(f"{k} {v}개" for k, v in counts.items()) + " =====")
    with open(root / LOG_NAME, "a", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n\n")
    return counts.get("실패", 0)


# ---------------------------------------------------------------- 이름 정리 (--rename)

def plan_renames(root: Path):
    """분류 폴더마다 (원본, 새 경로) 목록을 만듭니다. 이미 형식에 맞는 파일은 건너뜁니다."""
    plan = []
    for folder_name in list(RULES) + [OTHERS]:
        folder = root / folder_name
        if not folder.is_dir():
            continue
        files = [f for f in folder.iterdir() if f.is_file() and not f.name.startswith(".")]

        used = {}  # 날짜 -> 이미 쓰인 번호들
        todo = []
        for f in files:
            m = NAME_PATTERN.match(f.stem)
            if m:
                used.setdefault(m.group(1), set()).add(int(m.group(2)))
            else:
                todo.append(f)

        todo.sort(key=lambda f: (f.stat().st_mtime, f.name.lower()))
        for f in todo:
            day = datetime.fromtimestamp(f.stat().st_mtime).strftime("%Y-%m-%d")
            nums = used.setdefault(day, set())
            n = 1
            while n in nums:
                n += 1
            nums.add(n)
            plan.append((f, folder / f"{day}_{n:03d}{f.suffix.lower()}"))
    return plan


def apply_renames(plan):
    """덮어쓰기 금지: 임시 이름을 거쳐 두 단계로 바꾸고, 새 이름이 이미 있으면 원래대로 되돌립니다.
    [(원본, 새 경로, 결과)] 를 돌려줍니다."""
    results = []
    staged = []
    for i, (src, dest) in enumerate(plan):
        tmp = src.with_name(f".tmp_rename_{i}{src.suffix}")
        try:
            src.rename(tmp)
            staged.append((tmp, src, dest))
        except Exception as e:
            results.append((src, dest, f"실패: {e}"))
    for tmp, src, dest in staged:
        try:
            if dest.exists():
                tmp.rename(src)
                results.append((src, dest, f"실패: 이미 있음 {dest.name}"))
            else:
                tmp.rename(dest)
                results.append((src, dest, "이름변경"))
        except Exception as e:
            results.append((src, dest, f"실패: {e} (임시 파일: {tmp.name})"))
    return results


def rename_command(root: Path, apply: bool):
    plan = plan_renames(root)
    if not plan:
        print(f"이름을 바꿀 파일이 없습니다 (모두 형식에 맞거나 분류 폴더가 없음): {root.resolve()}")
        return

    mode = "이름 변경" if apply else "이름 변경 미리보기 (실제로 바꾸지 않음)"
    print(f"[{mode}] {root.resolve()}  -  파일 {len(plan)}개\n")

    rel = lambda p: p.relative_to(root).as_posix()
    width = max(len(rel(src)) for src, _ in plan)
    for src, dest in plan:
        print(f"  {rel(src):<{width}}  ->  {dest.name}")

    if apply:
        started = datetime.now()
        results = apply_renames(plan)
        rows = [(f"{datetime.now():%H:%M:%S}", rel(src), rel(dest), r) for src, dest, r in results]
        failed = write_log(root, started, "이름 정리", rows)
        print(f"\n로그 저장: {(root / LOG_NAME).resolve()}" + (f"  (실패 {failed}개)" if failed else ""))
        print("원래 이름은 log.txt 에 남아 있습니다.")
    else:
        print("\n실제로 바꾸려면:  python organize.py --rename --apply")


# ---------------------------------------------------------------- 실행

def main():
    parser = argparse.ArgumentParser(description="다운로드 폴더를 확장자별로 정리합니다.")
    parser.add_argument("folder", nargs="?", default="sample_downloads", help="정리할 폴더 (기본: sample_downloads)")
    parser.add_argument("--apply", action="store_true", help="실제로 실행합니다 (없으면 미리보기만)")
    parser.add_argument("--rename", action="store_true", help="분류 폴더 안의 파일 이름을 날짜_순번 형식으로 바꿉니다")
    args = parser.parse_args()

    root = Path(args.folder)
    if not root.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {root.resolve()}")

    if args.rename:
        rename_command(root, args.apply)
        return

    moves = plan_moves(root)
    if not moves:
        print(f"정리할 파일이 없습니다: {root.resolve()}")
        return

    mode = "이동" if args.apply else "미리보기 (실제로 옮기지 않음)"
    print(f"[{mode}] {root.resolve()}  -  파일 {len(moves)}개\n")

    width = max(len(src.name) for src, _ in moves)
    started = datetime.now()
    log_rows = []
    for src, dest in moves:
        if args.apply:
            dest, result = safe_move(src, dest, set())
            log_rows.append((f"{datetime.now():%H:%M:%S}", src.name,
                             dest.relative_to(root).as_posix(), result))
        print(f"  {src.name:<{width}}  ->  {dest.relative_to(root).as_posix()}")

    if args.apply:
        failed = write_log(root, started, "정리", log_rows)
        print(f"\n로그 저장: {(root / LOG_NAME).resolve()}" + (f"  (실패 {failed}개)" if failed else ""))

    # 폴더별 요약
    counts = {}
    for _, dest in moves:
        counts[dest.parent.name] = counts.get(dest.parent.name, 0) + 1
    print("\n요약: " + ", ".join(f"{k} {v}개" for k, v in sorted(counts.items())))

    if not args.apply:
        print("\n실제로 옮기려면:  python organize.py --apply")


if __name__ == "__main__":
    main()
