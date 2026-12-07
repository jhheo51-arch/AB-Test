"""전자책 35쪽의 가상 B안 인원으로 확대 조건을 실습합니다."""
import argparse
from pathlib import Path

from verify_stats import customer_counts, difference_interval


DEFAULT_COMPLETIONS = (346, 347, 363, 364)
DEFAULT_WITHDRAWALS = (19, 20)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--completed", type=int, nargs="+", default=DEFAULT_COMPLETIONS, help="가정할 B안 시승 완료 고객 수")
    parser.add_argument("--withdrawals", type=int, nargs="+", default=DEFAULT_WITHDRAWALS, help="비교할 B안 수신 철회 고객 수")
    args = parser.parse_args()
    counts = customer_counts(Path(__file__).resolve().parent)
    a, b = counts["A"], counts["B"]
    if any(not 0 <= n <= b["booked"] for n in args.completed):
        parser.error(f"완료 인원은 0명에서 기존 예약 고객 {b['booked']}명 사이여야 합니다.")
    if any(not 0 <= n <= b["assigned"] for n in args.withdrawals):
        parser.error(f"철회 인원은 0명에서 배정 고객 {b['assigned']}명 사이여야 합니다.")

    print(f"합성 원자료의 B안은 완료 {b['completed']}명, 철회 {b['opted_out']}명입니다.")
    print("가상 실습 기준: 완료율 차이 하한 > +0.500%p, 철회율 차이 상한 ≤ +0.200%p")
    print(boundary_table(a, b, args.completed, args.withdrawals))


def boundary_table(a, b, completions, withdrawals):
    guardrails = []
    headers = ["B안 완료", "완료율 차이 95% 하한", "완료율 우세 판정"]
    for n in withdrawals:
        _, _, upper = difference_interval(a["opted_out"], n, a["assigned"], b["assigned"])
        guardrails.append(upper)
        headers.append(f"철회 {n}명 (95% 상한 {100*upper:+.3f}%p)")
    rows = [headers, ["---"] * len(headers)]
    for completed in completions:
        _, lower, completion_upper = difference_interval(a["completed"], completed, a["assigned"], b["assigned"])
        if lower > 0:
            comparison = "B안 우세"
        elif completion_upper < 0:
            comparison = "A안 우세"
        else:
            comparison = "우세 판단 보류"
        row = [f"{completed}명", f"{100*lower:+.3f}%p", comparison]
        for upper in guardrails:
            row.append("확대 검토" if lower > 0.005 and upper <= 0.002 else "확대 보류")
        rows.append(row)
    return "\n".join("| " + " | ".join(row) + " |" for row in rows)


if __name__ == "__main__":
    main()
