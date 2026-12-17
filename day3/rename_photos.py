"""사진 파일 이름을 '촬영날짜_순번' 형식으로 바꿉니다.  예) 2026-12-01_001.jpg

촬영날짜는 사진 속 EXIF 정보(DateTimeOriginal)를 먼저 쓰고,
없으면 파일 수정 시각을 씁니다. 같은 날짜 안에서는 촬영 시각 순으로 번호를 매깁니다.

기본은 미리보기라서 아무것도 바꾸지 않습니다. 실제로 바꾸려면 --apply.

    python rename_photos.py 사진              # 미리보기
    python rename_photos.py 사진 --apply      # 실제로 이름 변경
    python rename_photos.py 사진 --undo       # 마지막 변경 되돌리기

EXIF를 읽으려면 Pillow가 필요합니다:  python -m pip install Pillow
(없으면 모든 사진이 파일 수정 시각 기준으로 처리됩니다)
"""

import argparse
import csv
import sys
from datetime import datetime
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    Image = None

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".heic", ".webp", ".gif", ".bmp", ".tif", ".tiff"}
LOG_NAME = ".rename_log.csv"  # 되돌리기용 기록 (숨김 파일)

EXIF_DATETIME_ORIGINAL = 36867
EXIF_DATETIME = 306
EXIF_IFD = 0x8769


def exif_datetime(path: Path):
    if Image is None:
        return None
    try:
        with Image.open(path) as img:
            exif = img.getexif()
            value = exif.get_ifd(EXIF_IFD).get(EXIF_DATETIME_ORIGINAL) or exif.get(EXIF_DATETIME)
        if value:
            return datetime.strptime(str(value).strip("\x00 ")[:19], "%Y:%m:%d %H:%M:%S")
    except Exception:
        pass
    return None


def taken_at(path: Path):
    """(촬영 시각, 출처) 를 돌려줍니다. 출처는 'EXIF' 또는 '수정시각'."""
    dt = exif_datetime(path)
    if dt:
        return dt, "EXIF"
    return datetime.fromtimestamp(path.stat().st_mtime), "수정시각"


def plan_renames(root: Path):
    photos = [p for p in root.iterdir()
              if p.is_file() and p.suffix.lower() in PHOTO_EXTS and not p.name.startswith(".")]
    infos = sorted(((taken_at(p), p) for p in photos), key=lambda x: (x[0][0], x[1].name.lower()))

    plan = []
    counter = {}
    for (dt, source), p in infos:
        day = dt.strftime("%Y-%m-%d")
        counter[day] = counter.get(day, 0) + 1
        new_name = f"{day}_{counter[day]:03d}{p.suffix.lower()}"
        plan.append((p, root / new_name, dt, source))
    return plan


def check_conflicts(root: Path, plan):
    """이름을 바꿀 대상이 아닌 다른 파일과 새 이름이 겹치는지 확인합니다."""
    renamed = {src.name.lower() for src, *_ in plan}
    existing = {p.name.lower() for p in root.iterdir()} - renamed
    return [dest.name for _, dest, *_ in plan if dest.name.lower() in existing]


def apply(root: Path, plan):
    todo = [(src, dest) for src, dest, *_ in plan if src.name != dest.name]
    # 서로 이름이 겹칠 수 있으니 임시 이름을 거쳐 두 단계로 바꿉니다.
    temps = []
    for i, (src, dest) in enumerate(todo):
        tmp = root / f".tmp_rename_{i}{src.suffix}"
        src.rename(tmp)
        temps.append((tmp, src, dest))
    for tmp, _, dest in temps:
        tmp.rename(dest)
    with open(root / LOG_NAME, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["old", "new"])
        for _, src, dest in temps:
            w.writerow([src.name, dest.name])
    return len(todo)


def undo(root: Path):
    log = root / LOG_NAME
    if not log.exists():
        sys.exit("되돌릴 기록이 없습니다.")
    with open(log, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    temps = []
    for i, r in enumerate(rows):
        cur = root / r["new"]
        tmp = root / f".tmp_undo_{i}{cur.suffix}"
        cur.rename(tmp)
        temps.append((tmp, cur.name, root / r["old"]))
    for tmp, new_name, old in temps:
        tmp.rename(old)
        print(f"  {new_name} -> {old.name}")
    log.unlink()
    print(f"\n{len(rows)}개 파일을 원래 이름으로 되돌렸습니다.")


def main():
    parser = argparse.ArgumentParser(description="사진 이름을 촬영날짜_순번 형식으로 바꿉니다.")
    parser.add_argument("folder", nargs="?", default="사진", help="사진 폴더 (기본: 사진)")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--apply", action="store_true", help="실제로 이름을 바꿉니다")
    group.add_argument("--undo", action="store_true", help="마지막 변경을 되돌립니다")
    args = parser.parse_args()

    root = Path(args.folder)
    if not root.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {root.resolve()}")

    if args.undo:
        undo(root)
        return

    plan = plan_renames(root)
    if not plan:
        print(f"사진 파일이 없습니다: {root.resolve()}")
        return

    mode = "이름 변경" if args.apply else "미리보기 (실제로 바꾸지 않음)"
    print(f"[{mode}] {root.resolve()}  -  사진 {len(plan)}개\n")
    width = max(len(src.name) for src, *_ in plan)
    for src, dest, dt, source in plan:
        same = "  (그대로)" if src.name == dest.name else ""
        print(f"  {src.name:<{width}}  ->  {dest.name}   [{dt:%Y-%m-%d %H:%M}, {source}]{same}")

    no_exif = sum(1 for *_, s in plan if s != "EXIF")
    if no_exif:
        note = " (Pillow가 설치되지 않아 EXIF를 읽지 못했습니다)" if Image is None else ""
        print(f"\n주의: {no_exif}개는 EXIF 촬영날짜가 없어 파일 수정 시각을 썼습니다{note}.")

    conflicts = check_conflicts(root, plan)
    if conflicts:
        sys.exit(f"\n중단: 다른 파일과 이름이 겹칩니다: {', '.join(conflicts)}")

    if args.apply:
        n = apply(root, plan)
        print(f"\n{n}개 파일 이름을 바꿨습니다. 되돌리려면:  python rename_photos.py {args.folder} --undo")
    else:
        print(f"\n실제로 바꾸려면:  python rename_photos.py {args.folder} --apply")


if __name__ == "__main__":
    main()
