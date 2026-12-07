"""Reproduce the exact CSV and ZIP pair advertised together in the public README."""
import csv
import hashlib
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
readme = (ROOT / "README.md").read_text(encoding="utf-8")
row, = [line for line in readme.splitlines() if line.startswith("| JH Motors 시승 실험 실습팩 |")]
links = dict(re.findall(r"\[([^\]]+)\]\(([^)]+)\)", row))


def artifact(label, suffix):
    # Read the published main-branch paths at the exact commit being tested.
    prefix = "https://raw.githubusercontent.com/jhheo51-arch/AB-Test/main/practice/"
    url = links[label]
    if not url.startswith(prefix):
        raise ValueError(f"Unexpected publication URL: {url}")
    filename = url[len(prefix):]
    if not re.fullmatch(r"[\w.-]+", filename) or not filename.endswith(suffix):
        raise ValueError(f"Unexpected artifact name: {filename}")
    return ROOT / "practice" / filename


archive = artifact("ZIP 바로 받기", ".zip")
reference = artifact("검증한 16행 CSV 바로 받기", ".csv")
with tempfile.TemporaryDirectory() as directory:
    with zipfile.ZipFile(archive) as pack:
        pack.extractall(directory)
    output = Path(directory) / "reproduced.csv"
    subprocess.run([sys.executable, "practice_boundary.py", "--intervals", "--compare",
                    "--min-improvement-pp", "0.8", "--max-withdrawal-pp", "0.15",
                    "--csv", str(output)], cwd=directory, check=True)
    with output.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    data = output.read_bytes()
    if len(rows) != 16 or data != reference.read_bytes():
        raise SystemExit(f"CSV mismatch or unexpected row count ({len(rows)})")
    print(f"Matched {len(rows)} rows, {len(data)} bytes, SHA-256 {hashlib.sha256(data).hexdigest()}")
