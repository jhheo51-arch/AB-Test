"""전자책 35쪽 시승 사례 실습팩을 표준 라이브러리만으로 재생성한다."""
import csv
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from practice_boundary import DEFAULT_COMPLETIONS, DEFAULT_WITHDRAWALS, boundary_table

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / "practice/jh-motors-test-drive-v13.zip"
SQL = """WITH customer_flags AS (
    SELECT a.arm, a.customer_id,
           MAX(CASE WHEN e.event_type = 'test_drive_completed' THEN 1 ELSE 0 END) AS completed,
           MAX(CASE WHEN e.event_type = 'booking' THEN 1 ELSE 0 END) AS booked,
           MAX(CASE WHEN e.event_type = 'opt_out' THEN 1 ELSE 0 END) AS opted_out
    FROM assignments AS a
    LEFT JOIN journey_events AS e ON e.assignment_id = a.assignment_id
     AND julianday(e.event_at) BETWEEN julianday(a.assigned_at) AND julianday(a.assigned_at) + 28
    WHERE a.experiment_id = 'EXP_TD_001'
    GROUP BY a.arm, a.customer_id
)
SELECT arm, COUNT(*) AS assigned,
       SUM(completed) AS completed, ROUND(100.0 * AVG(completed), 2) AS completion_percent,
       SUM(booked) AS booked, ROUND(100.0 * AVG(booked), 2) AS booking_percent,
       SUM(opted_out) AS opted_out, ROUND(100.0 * AVG(opted_out), 2) AS opt_out_percent
FROM customer_flags GROUP BY arm ORDER BY arm;
"""
GUIDE = """# JH Motors 시승 실험 실습팩 v13

전자책 35쪽의 기본 시승 사례입니다. 모든 행은 교육용 합성 자료입니다.
생성기는 scripts/build_db.py이며 난수 시드는 20261116입니다. 모집단 12,000명 중
문자 수신에 동의하고 이전 시승이 없는 잠재 고객 6,555명이 배정됐습니다.
2026년 9월 1일부터 28일까지 배정했고 전체 고객의 28일 관측을 마쳤습니다.

## 실습 순서

1. customers_28d.csv에서 arm으로 묶고 고객 수와 completed(완료), booked(예약), opted_out(수신 철회)의 합계를 각각 구합니다.
2. 각 지표의 고객 수를 배정 고객 수로 나누어 백분율로 표시합니다. 전달 실패 고객도 분모에 포함합니다.
3. SQLite 도구에서 jh_motors.sqlite를 열고 verify.sql을 실행하면 배정 명부와 사건 원장에서 같은 값을 계산합니다.
4. check.csv에서 군별 결과와 대조합니다. B와 A의 차이는 반올림 전 비율로 계산합니다.

5. Python 3.8 이상에서 압축을 푼 뒤 `python verify_stats.py`를 실행합니다. CSV와 SQLite의 군별 고객 수를 대조한 후 반올림 전 비율로 B−A, 개별 95% 신뢰구간과 양측 p값을 계산해 전자책 35쪽 기준표 ebook_check.csv와 비교합니다.

차이와 구간의 단위는 퍼센트포인트(%p)입니다. 신뢰구간은 두 군의 Wilson 구간을 결합하는 Newcombe 방식이며, p값은 두 군의 합동 비율을 사용하는 양측 z검정으로 구합니다. 세 지표를 함께 검정하는 데 따른 다중비교 보정은 적용하지 않았습니다.

## B안 가상 인원으로 확대 조건 실습

`python practice_boundary.py --intervals --compare`로 네 기준의 경계 전후 조합, 전체 95% 구간과 판정 이유를 한 번에 확인합니다. 같은 명령에 `--csv intervals.csv`를 추가하면 화면의 각 행을 기준과 함께 새 CSV 파일로 저장합니다. `python practice_boundary.py --intervals --min-improvement-pp 1 --max-withdrawal-pp 0.1`은 기준만으로 최소 완료 인원과 최대 철회 인원을 찾습니다. 최소 완료 직전과 최대 철회 직후도 조합해 B−A 전체 95% 신뢰구간과 확대 판정 이유를 보여줍니다. `--intervals`만 실행하면 0.8%p와 0.15%p를 적용합니다. `python practice_boundary.py --compare`를 실행하면 전자책 기본값(0.5%p, 0.2%p)과 최소 개선폭만 1%p, 철회 허용폭만 0.1%p, 둘 다 변경한 경우의 경계를 한 표로 확인합니다. 인원을 지정하지 않고 `python practice_boundary.py --find`를 실행하면 B안 예약 고객 수 범위에서 우세와 확대 검토에 필요한 최소 완료 인원을 찾고, 배정 고객 수 범위에서 허용되는 최대 철회 인원을 찾습니다. `python practice_boundary.py --find --min-improvement-pp 1 --max-withdrawal-pp 0.1`을 실행하면 기본 기준과 입력 기준을 한 표로 비교합니다. 두 숫자의 단위는 퍼센트포인트(%p)입니다. 압축을 푼 폴더에서 `python practice_boundary.py`를 실행하면 완료 346명, 347명, 363명, 364명과 철회 19명, 20명의 여덟 조합을 한 표로 비교합니다. 실행 없이 보려면 확대판정표.md를 여세요. 직접 바꾸려면 `python practice_boundary.py --completed 364 --withdrawals 19 20`에서 인원을 수정하세요. A안과 두 군의 분모는 원자료 값을 사용합니다. 가상 인원은 실행 중에만 적용합니다.

철회를 19명으로 고정하는 실습은 `python practice_boundary.py --completed 347 363 364 --withdrawals 19`로 실행합니다. 각 행에서 B−A 완료율 차이의 95% 하한이 0보다 크면 B안 우세입니다.

두 조건을 모두 충족하면 확대 검토입니다. B−A 완료율 차이의 개별 95% 신뢰구간 하한은 +0.500%p를 넘어야 하고, 철회율 차이의 개별 95% 신뢰구간 상한은 +0.200%p 이하여야 합니다. 판정에는 반올림 전 값을 사용합니다.

## 고객 단위 CSV 열 설명

| 열 | 뜻 |
| --- | --- |
| assignment_id | 배정 번호. 이 실험에서 고객당 하나 |
| experiment_id | 실험 식별자 EXP_TD_001 |
| customer_id | 가상 고객 식별자. CSV에서 한 행에 한 고객 |
| arm | A는 차량 가치 안내, B는 예약 편의 안내 |
| assigned_at | 한국 시간 배정 시각. 28일 관측 시작점 |
| dealer_id | 가상 판매점 식별자 |
| model_id | 관심 차종 식별자 |
| lead_source | 고객 유입 경로 |
| booked | 배정 시각부터 28일 뒤 같은 시각까지 예약 기록이 있으면 1, 없으면 0 |
| completed | 같은 기간 시승 완료 기록이 있으면 1, 없으면 0 |
| opted_out | 같은 기간 수신 철회 기록이 있으면 1, 없으면 0 |

SQLite의 experiment_outcomes가 CSV의 원본입니다. assignments는 배정 명부,
journey_events는 사건 시각과 유형, messages는 전달 상태를 담습니다.
검산표의 assigned는 배정 고객 수, completed는 완료 고객 수, completion_percent는
완료율(%)입니다. booked와 opted_out은 예약과 수신 철회 고객 수이며 booking_percent와 opt_out_percent는 각각의 비율(%)입니다. 예약한 뒤 취소해도 예약 고객에 포함됩니다. 실제 자동차 회사의 고객이나 캠페인 성과로 해석할 수 없습니다.
"""

def build():
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        subprocess.run([sys.executable, str(ROOT / "scripts/build_db.py")],
                       env={**os.environ, "OEM_OUTPUT_ROOT": tmp}, check=True)
        data = base / "data"
        db = data / "oem_crm.sqlite"
        with sqlite3.connect(db) as connection:
            cursor = connection.execute(SQL)
            columns = [field[0] for field in cursor.description]
            results = cursor.fetchall()
        connection.close()
        if results != [("A", 3269, 298, 9.12, 373, 11.41, 27, 0.83),
                       ("B", 3286, 332, 10.10, 456, 13.88, 41, 1.25)]:
            raise ValueError(f"전자책 기본 사례와 집계 불일치: {results}")
        with (base / "check.csv").open("w", encoding="utf-8-sig", newline="") as out:
            writer = csv.writer(out)
            writer.writerow(columns)
            for row in results:
                writer.writerow([f"{value:.2f}" if name.endswith("_percent") else value
                                 for name, value in zip(columns, row)])
        PACK.parent.mkdir(exist_ok=True)
        with ZipFile(PACK, "w", ZIP_DEFLATED) as archive:
            archive.write(data / "csv/experiment_outcomes.csv", "customers_28d.csv")
            archive.write(db, "jh_motors.sqlite")
            archive.write(base / "check.csv", "check.csv")
            archive.writestr("verify.sql", SQL)
            archive.write(ROOT / "scripts/practice_boundary.py", "practice_boundary.py")
            archive.write(ROOT / "scripts/verify_stats.py", "verify_stats.py")
            archive.writestr("ebook_check.csv", (
                "지표,B−A(%p),95% 하한(%p),95% 상한(%p),양측 p값\n"
                "시승 완료율,+0.99,-0.44,+2.42,0.1750\n"
                "시승 예약률,+2.47,+0.86,+4.08,0.0027\n"
                "수신 철회율,+0.42,-0.07,+0.93,0.0920\n"
            ).encode("utf-8-sig"))
            counts = {row[0]: dict(zip(columns, row)) for row in results}
            table = boundary_table(counts["A"], counts["B"], DEFAULT_COMPLETIONS, DEFAULT_WITHDRAWALS)
            archive.writestr("확대판정표.md", "# 전자책 35쪽 가상 인원 실습\n\n" + table +
                             "\n\nB−A 기준입니다. 완료율 차이의 하한이 0을 넘으면 B안 우세입니다. "
                             "확대 검토에는 완료율 차이 하한 > +0.500%p, 철회율 차이 상한 ≤ +0.200%p가 필요합니다.\n")
            archive.writestr("열 설명서.md", GUIDE)

if __name__ == "__main__":
    build()
