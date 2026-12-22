"""Render a card-news JSON file to 8 PNG cards (1080x1350) with installed Edge/Chrome.

Usage:
    python render.py <cards.json> [--out-root reports]

Input JSON:
{
  "topic": "주제",
  "date": "YYYY-MM-DD",
  "message": "핵심 메시지 한 문장",
  "cards": [                        # exactly 8
    {"title": "표지 제목", "subtitle": "부제"},                  # card 1
    {"title": "소제목", "lines": ["문장", ...]},                 # cards 2-7
    {"title": "정리", "lines": ["문장", ...], "sources": ["표시용 출처명", ...]}  # card 8
  ],
  "sources": [{"fact": "사실", "url": "https://...", "date": "YYYY-MM-DD"}]
}

Output: <out-root>/cardnew-<date>-<topic>/01.png..08.png, copy.md, sources.md
Cards 2-8 need 1-3 "lines"; card 8 also needs "sources".
Files are saved only when all 8 cards succeed; on error an earlier result is left untouched.
Only the Python standard library and an installed Edge/Chrome are used.
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

for _s in (sys.stdout, sys.stderr):
    _s.reconfigure(encoding="utf-8", errors="replace")

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "template.html"
RENDER_TIMEOUT = 120  # seconds per card
WIDTH, HEIGHT = 1080, 1350

# Same lookup as it-news-telegram/scripts/build_report.py
BROWSER_CANDIDATES = [
    os.environ.get("REPORT_BROWSER", ""),
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    shutil.which("google-chrome") or "", shutil.which("chromium") or "",
    shutil.which("msedge") or "", shutil.which("chrome") or "",
]


def find_browser():
    for p in BROWSER_CANDIDATES:
        if p and Path(p).exists():
            return p
    return None


def esc(s):
    return html.escape(str(s), quote=True)


def slugify(topic):
    s = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "", topic)  # Windows-invalid characters
    s = re.sub(r"\s+", "-", s.strip()).strip(".-")
    return s[:40].strip(".-") or "topic"


def card_html(card, idx, template, topic):
    n = f"{idx:02d}"
    if idx == 1:
        kind = "cover"
        body = f"<h1>{esc(card['title'])}</h1>"
        if card.get("subtitle"):
            body += f"<p class=\"sub\">{esc(card['subtitle'])}</p>"
    else:
        kind = "summary" if idx == 8 else "body"
        body = f"<h1>{esc(card['title'])}</h1>"
        if card.get("lines"):
            body += "<ul>" + "".join(f"<li>{esc(t)}</li>" for t in card["lines"]) + "</ul>"
        if card.get("sources"):
            body += "<ul class=\"src\">" + "".join(f"<li>{esc(t)}</li>" for t in card["sources"]) + "</ul>"
    return (template.replace("__KIND__", kind).replace("__NUM__", n)
            .replace("__BODY__", body).replace("__FOOT__", esc(topic)))


def check_texts(card, i, key, most=None):
    """Require a list of non-empty strings: a bare string would render one character per line."""
    v = card.get(key)
    if not isinstance(v, list) or not v or not all(isinstance(t, str) and t.strip() for t in v):
        sys.exit(f"{i}번 카드의 {key}는 비어 있지 않은 문장의 목록이어야 합니다. 예: [\"문장\"]")
    if most and len(v) > most:
        sys.exit(f"{i}번 카드의 {key}는 최대 {most}개입니다(현재 {len(v)}개).")


def validate(data):
    for key in ("topic", "date", "message", "cards", "sources"):
        if not data.get(key):
            sys.exit(f"JSON에 '{key}'가 없습니다.")
    try:
        valid_date = date.fromisoformat(data["date"]).isoformat() == data["date"]
    except (TypeError, ValueError):
        valid_date = False
    if not valid_date:
        sys.exit(f"date는 YYYY-MM-DD 형식의 실제 날짜여야 합니다: {data['date']!r}")
    if len(data["cards"]) != 8:
        sys.exit(f"카드는 정확히 8장이어야 합니다(현재 {len(data['cards'])}장).")
    for i, c in enumerate(data["cards"], 1):
        if not str(c.get("title", "")).strip():
            sys.exit(f"{i}번 카드에 title이 없습니다.")
        if i > 1:
            check_texts(c, i, "lines", most=3)
        if i == 8:
            check_texts(c, i, "sources")
    for s in data["sources"]:
        if not (s.get("fact") and s.get("url") and s.get("date")):
            sys.exit("sources의 모든 항목에 fact, url, date가 필요합니다.")


def run_browser(browser, args, url):
    """Run headless browser once; return (stdout bytes, log text)."""
    # Browser child processes may still hold profile files on Windows.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
               "--force-device-scale-factor=1", f"--user-data-dir={profile}",
               f"--window-size={WIDTH},{HEIGHT}", *args, url]
        out_file = Path(profile) / "stdout.bin"
        log = Path(profile) / "stderr.log"
        try:  # files, not pipes: child processes could keep a pipe open past the timeout
            with out_file.open("wb") as out, log.open("wb") as err:
                subprocess.run(cmd, stdout=out, stderr=err, timeout=RENDER_TIMEOUT)
        except subprocess.TimeoutExpired:
            return None, f"timed out after {RENDER_TIMEOUT}s"
        return out_file.read_bytes(), log.read_bytes().decode("utf-8", "replace")


def png_size(path):
    head = path.read_bytes()[:24]
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")


def main():
    argv = sys.argv[1:]
    out_root = Path("reports")
    if "--out-root" in argv:
        i = argv.index("--out-root")
        out_root = Path(argv[i + 1])
        del argv[i:i + 2]
    if len(argv) != 1:
        print(__doc__)
        sys.exit(2)

    data = json.loads(Path(argv[0]).read_text(encoding="utf-8-sig"))
    validate(data)
    browser = find_browser()
    if not browser:
        sys.exit("Edge/Chrome을 찾지 못했습니다. 환경변수 REPORT_BROWSER에 Chromium 계열 브라우저 경로를 지정하세요.")

    out = out_root / f"cardnew-{data['date']}-{slugify(data['topic'])}"
    template = TEMPLATE.read_text(encoding="utf-8")

    problems = []
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work:
        for idx, card in enumerate(data["cards"], 1):
            page = Path(work) / f"{idx:02d}.html"
            page.write_text(card_html(card, idx, template, data["topic"]), encoding="utf-8")
            url = page.resolve().as_uri()
            png = Path(work) / f"{idx:02d}.png"

            # 1) overflow check: the template sets data-overflow after shrinking text to fit
            dom, log = run_browser(browser, ["--dump-dom", "--virtual-time-budget=2000"], url)
            if dom is None or b"data-overflow" not in dom:
                problems.append(f"{idx:02d}: 레이아웃 검사 실패 ({log[-300:].strip()})")
                continue
            if b'data-overflow="yes"' in dom:
                problems.append(f"{idx:02d}: 글이 너무 길어 최소 글자 크기에서도 넘칩니다. 문구를 줄이세요.")
                continue

            # 2) screenshot
            _, log = run_browser(browser, [f"--screenshot={png.resolve()}", "--virtual-time-budget=2000"], url)
            if not png.exists() or png.stat().st_size == 0:
                problems.append(f"{idx:02d}: PNG 저장 실패 ({log[-300:].strip()})")
                continue
            size = png_size(png)
            if size != (WIDTH, HEIGHT):
                problems.append(f"{idx:02d}: PNG 크기가 {size}입니다({WIDTH}x{HEIGHT} 필요).")

        if problems:
            for p in problems:
                print("ERROR", p)
            print("이번 결과는 저장하지 않았습니다.")
            sys.exit(1)

        out.mkdir(parents=True, exist_ok=True)
        for idx in range(1, 9):
            shutil.copyfile(Path(work) / f"{idx:02d}.png", out / f"{idx:02d}.png")

    copy = [f"# {data['topic']}", "", f"핵심 메시지: {data['message']}", ""]
    for idx, c in enumerate(data["cards"], 1):
        copy.append(f"## {idx:02d}. {c['title']}")
        if c.get("subtitle"):
            copy.append(c["subtitle"])
        copy += [f"- {t}" for t in c.get("lines", [])]
        copy.append("")
    (out / "copy.md").write_text("\n".join(copy), encoding="utf-8")

    src = [f"# 출처 목록 - {data['topic']}", ""]
    for i, s in enumerate(data["sources"], 1):
        src.append(f"{i}. {s['fact']}  \n   {s['url']} ({s['date']})")
    (out / "sources.md").write_text("\n".join(src) + "\n", encoding="utf-8")

    print(f"OK {out.as_posix()} (01.png~08.png, copy.md, sources.md)")


if __name__ == "__main__":
    main()
