"""압축을 푼 폴더에서 python verify_stats.py 로 실행합니다."""
import csv
import math
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from statistics import NormalDist

METRICS = {"completed": "시승 완료율", "booked": "시승 예약률", "opted_out": "수신 철회율"}


def wilson(events, total):
    z = NormalDist().inv_cdf(0.975)
    rate = events / total
    scale = 1 + z**2 / total
    center = (rate + z**2 / (2 * total)) / scale
    half = z * math.sqrt(rate * (1 - rate) / total + z**2 / (4 * total**2)) / scale
    return center - half, center + half


def difference_interval(a, b, total_a, total_b):
    rate_a, rate_b = a / total_a, b / total_b
    diff = rate_b - rate_a
    low_a, high_a = wilson(a, total_a)
    low_b, high_b = wilson(b, total_b)
    lower = diff - math.hypot(rate_b - low_b, high_a - rate_a)
    upper = diff + math.hypot(high_b - rate_b, rate_a - low_a)
    return diff, lower, upper


def compare(a, b, total_a, total_b):
    diff, lower, upper = difference_interval(a, b, total_a, total_b)
    pooled = (a + b) / (total_a + total_b)
    error = math.sqrt(pooled * (1 - pooled) * (1 / total_a + 1 / total_b))
    p = math.erfc(abs(diff) / (math.sqrt(2) * error))
    return [f"{100 * x:+.2f}" for x in (diff, lower, upper)] + [f"{p:.4f}"]


def customer_counts(folder):
    counts = {"A": Counter(), "B": Counter()}
    with (folder / "customers_28d.csv").open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            group = counts[row["arm"]]
            group["assigned"] += 1
            for metric in METRICS:
                group[metric] += int(row[metric])
    with closing(sqlite3.connect((folder / "jh_motors.sqlite").as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        sql = {r["arm"]: r for r in db.execute((folder / "verify.sql").read_text(encoding="utf-8"))}
    if set(sql) != set(counts):
        raise ValueError("CSV와 SQLite의 배정군이 다릅니다.")
    for arm, group in counts.items():
        for key in ("assigned", *METRICS):
            if group[key] != sql[arm][key]:
                raise ValueError(f"{arm}안 {key}: CSV와 SQLite의 고객 수가 다릅니다.")
    return counts


def verify(folder):
    counts = customer_counts(folder)
    with (folder / "ebook_check.csv").open(encoding="utf-8-sig", newline="") as source:
        expected = list(csv.reader(source))[1:]
    rows = []
    for metric, label in METRICS.items():
        a, b = counts["A"], counts["B"]
        rows.append([label, *compare(a[metric], b[metric], a["assigned"], b["assigned"])])
    if rows != expected:
        raise ValueError(f"전자책 35쪽 표와 계산 결과가 다릅니다: {rows}")
    print("지표 | B−A(%p) | 95% 하한(%p) | 95% 상한(%p) | 양측 p값")
    for row in rows:
        print(" | ".join(row))


if __name__ == "__main__":
    verify(Path(__file__).resolve().parent)
