"""전자책 35쪽의 가상 B안 인원으로 확대 조건을 실습합니다."""
import argparse
import csv
from pathlib import Path

from verify_stats import customer_counts, difference_interval


MIN_IMPROVEMENT = 0.005
MAX_WITHDRAWAL_INCREASE = 0.002
DEFAULT_COMPLETIONS = (346, 347, 363, 364)
DEFAULT_WITHDRAWALS = (19, 20)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    parser.add_argument("--intervals", action="store_true", help="입력 기준에서 확대 경계를 찾아 인접 인원의 전체 95%% 구간과 판정 이유를 표시합니다.")
    modes.add_argument("--compare", action="store_true", help="기본 기준과 각 폭을 하나씩 또는 함께 바꾼 네 기준을 비교합니다.")
    modes.add_argument("--find", action="store_true", help="원자료의 가능 인원을 순회해 판정 경계를 찾습니다.")
    parser.add_argument("--completed", type=int, nargs="+", help="가정할 B안 시승 완료 고객 수")
    parser.add_argument("--withdrawals", type=int, nargs="+", help="비교할 B안 수신 철회 고객 수")
    parser.add_argument("--min-improvement-pp", type=float, default=None,
                        help="완료율 차이의 최소 개선폭(퍼센트포인트, 기본 0.5, --compare의 변경값 1.0)")
    parser.add_argument("--max-withdrawal-pp", type=float, default=None,
                        help="철회율 차이의 허용 상한(퍼센트포인트, 기본 0.2, --compare의 변경값 0.1)")
    parser.add_argument("--csv", type=Path, metavar="FILE", help="네 기준의 구간 비교표를 새 CSV 파일에 저장합니다.")
    args = parser.parse_args()
    if args.csv and not (args.intervals and args.compare):
        parser.error("--csv는 --intervals --compare와 함께 사용하세요.")
    if args.find and args.intervals:
        parser.error("--intervals와 함께 네 기준을 보려면 --compare를 사용하세요.")
    if args.intervals and not args.compare:
        if args.min_improvement_pp is None:
            args.min_improvement_pp = 0.8
        if args.max_withdrawal_pp is None:
            args.max_withdrawal_pp = 0.15
    if args.min_improvement_pp is None:
        args.min_improvement_pp = 1.0 if args.compare else 100 * MIN_IMPROVEMENT
    if args.max_withdrawal_pp is None:
        args.max_withdrawal_pp = 0.1 if args.compare else 100 * MAX_WITHDRAWAL_INCREASE
    if not (0 <= args.min_improvement_pp <= 100 and 0 <= args.max_withdrawal_pp <= 100):
        parser.error("두 폭은 각각 0 이상 100 이하의 유한한 퍼센트포인트로 입력하세요.")
    minimum = args.min_improvement_pp / 100
    maximum = args.max_withdrawal_pp / 100
    counts = customer_counts(Path(__file__).resolve().parent)
    a, b = counts["A"], counts["B"]
    if args.find or args.compare:
        if args.completed or args.withdrawals:
            parser.error("경계 비교는 완료 및 철회 인원을 지정하지 않고 사용합니다.")
        scenarios = [("전자책 기본", MIN_IMPROVEMENT, MAX_WITHDRAWAL_INCREASE)]
        if args.compare:
            scenarios.extend([
                ("최소 개선폭만 변경", minimum, MAX_WITHDRAWAL_INCREASE),
                ("철회 허용폭만 변경", MIN_IMPROVEMENT, maximum),
                ("두 기준 모두 변경", minimum, maximum),
            ])
        elif (minimum, maximum) != (MIN_IMPROVEMENT, MAX_WITHDRAWAL_INCREASE):
            scenarios.append(("입력 기준", minimum, maximum))
        if args.intervals:
            export_rows = []
            for label, improvement, withdrawal in scenarios:
                print(f"\n{label} (최소 개선폭 {100*improvement:g}%p, 철회 허용폭 {100*withdrawal:g}%p)")
                rows = neighbor_rows(a, b, improvement, withdrawal)
                print(render_intervals(rows))
                for row in rows:
                    export_rows.append((label, f"{100*improvement:g}", f"{100*withdrawal:g}", *row))
            if args.csv:
                try:
                    with args.csv.open("x", encoding="utf-8-sig", newline="") as output:
                        writer = csv.writer(output)
                        writer.writerow(("기준", "최소 개선폭(%p)", "철회 허용폭(%p)", *INTERVAL_COLUMNS))
                        writer.writerows(export_rows)
                except OSError as error:
                    parser.error(f"CSV 저장 실패: {error}")
                print(f"CSV 저장 완료: {args.csv} ({len(export_rows)}행)")
            return
        print("| 기준 | 최소 개선폭(%p) | 철회 허용폭(%p) | B안 우세 최소 완료 | 확대 검토 최소 완료 | 최대 철회 |")
        print("| --- | ---: | ---: | ---: | ---: | ---: |")
        for label, improvement, withdrawal in scenarios:
            limits = find_boundaries(a, b, improvement, withdrawal)
            cells = [f"{n}명" if n is not None else "조건 충족 인원 없음" for n in limits]
            print(f"| {label} | {100*improvement:g} | {100*withdrawal:g} | " + " | ".join(cells) + " |")
        return
    if any(not 0 <= n <= b["booked"] for n in (args.completed or ())):
        parser.error(f"완료 인원은 0명에서 기존 예약 고객 {b['booked']}명 사이여야 합니다.")
    if any(not 0 <= n <= b["assigned"] for n in (args.withdrawals or ())):
        parser.error(f"철회 인원은 0명에서 배정 고객 {b['assigned']}명 사이여야 합니다.")

    print(f"합성 원자료의 B안은 완료 {b['completed']}명, 철회 {b['opted_out']}명입니다.")
    print(f"가상 실습 기준(B−A): 완료율 차이 하한 > +{args.min_improvement_pp:g}%p, 철회율 차이 상한 ≤ +{args.max_withdrawal_pp:g}%p")
    if args.intervals:
        print(render_intervals(neighbor_rows(a, b, minimum, maximum, args.completed, args.withdrawals)))
    else:
        print(boundary_table(a, b, args.completed or DEFAULT_COMPLETIONS,
                             args.withdrawals or DEFAULT_WITHDRAWALS, minimum, maximum))


def neighbor_rows(a, b, minimum, maximum, completed=None, withdrawals=None):
    if completed is None or withdrawals is None:
        _, first_completion, last_withdrawal = find_boundaries(a, b, minimum, maximum)
        if first_completion is None or last_withdrawal is None:
            return []
        if completed is None:
            completed = range(max(0, first_completion - 1), first_completion + 1)
        if withdrawals is None:
            withdrawals = range(last_withdrawal, min(b["assigned"], last_withdrawal + 1) + 1)
    return interval_rows(a, b, completed, withdrawals, minimum, maximum)


def interval_rows(a, b, completions, withdrawals, minimum, maximum):
    rows = []
    for completed in completions:
        _, low, high = difference_interval(a["completed"], completed, a["assigned"], b["assigned"])
        for withdrawn in withdrawals:
            _, low_w, high_w = difference_interval(a["opted_out"], withdrawn, a["assigned"], b["assigned"])
            reasons = []
            if low <= minimum:
                reasons.append("완료율 하한이 최소 개선폭 이하")
            if high_w > maximum:
                reasons.append("철회율 상한이 허용폭 초과")
            verdict = "확대 보류" if reasons else "확대 검토"
            reason = ", ".join(reasons) or "두 기준 충족"
            rows.append((f"{completed}명", f"{withdrawn}명", f"{100*low:+.3f} ~ {100*high:+.3f}",
                         f"{100*low_w:+.3f} ~ {100*high_w:+.3f}", verdict, reason))
    return rows


INTERVAL_COLUMNS = ("B안 완료", "B안 철회", "완료율 차이 95% 구간(%p)", "철회율 차이 95% 구간(%p)", "판정", "이유")


def render_intervals(rows):
    if not rows:
        return "입력한 두 기준을 만족하는 확대 검토 경계가 없습니다."
    table = [INTERVAL_COLUMNS, ("---:", "---:", "---", "---", "---", "---"), *rows]
    return "\n".join("| " + " | ".join(row) + " |" for row in table)


def find_boundaries(a, b, minimum, maximum):
    first_win = None
    first_improvement = None
    for n in range(b["booked"] + 1):
        _, lower, _ = difference_interval(a["completed"], n, a["assigned"], b["assigned"])
        if first_win is None and lower > 0:
            first_win = n
        if lower > minimum:
            first_improvement = n
            break

    max_withdrawals = None
    for n in range(b["assigned"], -1, -1):
        _, _, upper = difference_interval(a["opted_out"], n, a["assigned"], b["assigned"])
        if upper <= maximum:
            max_withdrawals = n
            break

    can_expand = first_improvement is not None and max_withdrawals is not None
    return (first_win, first_improvement if can_expand else None, max_withdrawals if can_expand else None)


def boundary_table(a, b, completions, withdrawals, minimum=MIN_IMPROVEMENT, maximum=MAX_WITHDRAWAL_INCREASE):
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
            row.append("확대 검토" if lower > minimum and upper <= maximum else "확대 보류")
        rows.append(row)
    return "\n".join("| " + " | ".join(row) + " |" for row in rows)


if __name__ == "__main__":
    main()
