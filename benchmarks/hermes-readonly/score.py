"""Combine Hermes workflow checks with blinded answer reviews."""
import argparse
from collections import Counter
import json
from pathlib import Path
from statistics import median


def read_rows(path):
    rows = {}
    if path.exists():
        for line in path.read_text().splitlines():
            row = json.loads(line)
            key = (row['case'], row['turn'])
            if key in rows:
                raise ValueError(f'Duplicate row in {path.name}: {key}')
            rows[key] = row
    return rows


def summarize(directory, review_path):
    run = json.loads((directory / 'run.json').read_text())
    observed = read_rows(directory / 'turns.jsonl')
    reviews = read_rows(review_path)
    expected = {tuple(key) for key in run['expected_turns']}
    if (observed.keys() | reviews.keys()) - expected:
        raise ValueError('Unexpected case or turn in score inputs')
    totals = Counter()
    timings = []
    cases = []
    for key in run['expected_turns']:
        case_id, turn = key
        row = observed.get(tuple(key))
        review = reviews.get(tuple(key), {}).get('answer_pass')
        notes = reviews.get(tuple(key), {}).get('review_note')
        if review is not None and (type(review) is not bool or not notes):
            raise ValueError(f'{case_id}/{turn}: supply true/false and a review_note based on evidence')
        failed = [name for name, passed in row['checks'].items() if not passed] if row else []
        if row:
            timings.append(row['seconds'])
        if row is None:
            status = 'UNRUN'
        elif failed or review is False:
            status = 'FAIL'
        elif review is None:
            status = 'NEEDS_REVIEW'
        else:
            status = 'PASS'
        totals[status] += 1
        cases.append({'case': case_id, 'turn': turn, 'status': status, 'failed_checks': failed,
                      'answer_pass': review, 'review_note': notes,
                      'seconds': row['seconds'] if row else None})
    return {'model': run['model'], 'suite_sha256': run['suite_sha256'],
            'system_sha256': run.get('system_sha256'), 'expected_turns': len(expected),
            'counts': dict(totals), 'median_seconds_recorded_turns': median(timings) if timings else None,
            'turns': cases}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run_directory', type=Path)
    parser.add_argument('--reviewed', type=Path, help='Reviewed JSONL, with answer_pass and review_note per turn.')
    args = parser.parse_args()
    print(json.dumps(summarize(args.run_directory, args.reviewed or args.run_directory / 'review.jsonl'), indent=2))
