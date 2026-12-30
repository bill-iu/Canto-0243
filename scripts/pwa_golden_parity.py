#!/usr/bin/env python3
"""Golden parity: portable (Python QueryEngine) vs PWA (client query-engine.ts).

Runs parity cases against both engines and reports mismatches.

Suites:
  - journey: GOLDEN_QUERY_JOURNEYS — D-G1 gate (default exit code)
  - match_spec: canonical queries and ordered rhyme profile cases

Usage (repo root):
  python scripts/pwa_golden_parity.py
  python scripts/pwa_golden_parity.py --json
  python scripts/pwa_golden_parity.py --gate all   # fail if match_spec also fails
  python scripts/pwa_golden_parity.py --suite journey
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Literal

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from sqlalchemy.pool import NullPool

from app.database import Base
from app.domain.lexicon.phoneme_codec import encode_phoneme_list
from app.models.word import Word
from app.services.query_dispatch import SearchContext, execute_search
from app.services.query_parse import normalize_and_parse
from tests.smoke.golden_queries import (
    ALL_PARITY_CASES,
    PARITY_JOURNEY_CASES,
    PARITY_MATCH_SPEC_CASES,
    ParityCase,
)
from tests.smoke.helpers import FIXTURE_DB, seed_happy_sad

GateMode = Literal["journeys", "all"]
SuiteFilter = Literal["all", "journey", "match_spec"]


def _kind_label(kind: Any) -> str:
    name = getattr(kind, "name", None) or str(kind)
    return name.upper()


def _extract_chars(items: list) -> list[str]:
    chars: list[str] = []
    for item in items:
        if isinstance(item, dict):
            rt = item.get("result_type")
            if rt in ("code", "jyutping"):
                continue
            c = item.get("char") or item.get("display_text") or item.get("word")
        else:
            rt = getattr(item, "result_type", None)
            if rt in ("code", "jyutping"):
                continue
            c = getattr(item, "char", None) or getattr(item, "word", None)
        if c:
            chars.append(c)
    return chars


def _seed_memory_db(seed: str, dest: Path) -> None:
    engine = create_engine(f"sqlite:///{dest.as_posix()}", poolclass=NullPool)
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with Session() as db:
        if seed == "left_code":
            db.add_all(
                [
                    Word(
                        char="好我",
                        code="34",
                        jyutping="hou2 ngo5",
                        finals='["ou", "o"]',
                        initials='["h", "ng"]',
                        length=2,
                    ),
                    Word(
                        char="小馬騮",
                        code="944",
                        jyutping="siu2 maa5 ngau4",
                        finals='["iu", "aa", "au"]',
                        initials='["s", "m", "ng"]',
                        length=3,
                    ),
                ]
            )
            db.commit()
        elif seed == "rhyme":
            for char, syllable, code, initial, final in (
                ("海海", "hoi2", "99", "h", "oi"),
                ("開開", "hoi1", "33", "h", "oi"),
                ("灰灰", "fui1", "33", "f", "ui"),
                ("天天", "tin1", "33", "t", "in"),
            ):
                db.add(Word(
                    char=char, code=code, jyutping=f"{syllable} {syllable}",
                    finals=encode_phoneme_list([final] * 2, "final"),
                    initials=encode_phoneme_list([initial] * 2, "initial"), length=2,
                ))
            db.commit()
        elif seed == "relation_syn":
            seed_happy_sad(db)
        else:
            raise ValueError(f"unknown seed: {seed}")


def _python_side(case_id: int, case: ParityCase, db_path: Path) -> dict:
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", poolclass=NullPool)
    Session = sessionmaker(bind=engine, autoflush=False)
    with Session() as db:
        parsed = normalize_and_parse(case.query)
        ctx = SearchContext(
            q=case.query,
            code=None,
            char=None,
            mode=case.mode,
            rhyme_profile=case.rhyme_profile,
            limit=10,
            offset=0,
            db=db,
        )
        result = execute_search(ctx)

    return {
        "id": case_id,
        "kind": _kind_label(parsed.kind),
        "chars": _extract_chars(result.items),
        "hint": result.hint,
    }


def _bundle_runner(bundle_path: Path) -> None:
    # esbuild/bin/esbuild may be a native binary or a JS shim depending on the OS.
    build = subprocess.run(
        [
            os.environ.get("NODE", "node"), "-e",
            "require('esbuild').buildSync({entryPoints:['scripts/golden-parity-run.ts'],"
            "bundle:true,platform:'node',format:'esm',packages:'external',outfile:process.argv[1]})",
            str(bundle_path),
        ],
        cwd=REPO_ROOT / "client",
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if build.returncode != 0:
        raise RuntimeError(f"esbuild failed\n{build.stderr}")


def _typescript_side(
    bundle_path: Path, db_path: Path, batch: list[tuple[int, ParityCase]],
) -> dict[int, dict]:
    # Each batch owns a fresh DB in _run_cases' temporary directory. Keep runner
    # diagnostics on stdout/stderr separate from the machine-readable payload.
    cases_path = db_path.with_suffix(".cases.json")
    results_path = db_path.with_suffix(".results.json")
    cases = [
        {"id": i, "query": c.query, "mode": c.mode, "rhyme_profile": c.rhyme_profile}
        for i, c in batch
    ]
    cases_path.write_text(json.dumps(cases, ensure_ascii=False), encoding="utf-8")
    proc = subprocess.run(
        [
            os.environ.get("NODE", "node"),
            str(bundle_path),
            str(db_path.resolve()),
            str(cases_path.resolve()),
            str(results_path.resolve()),
        ],
        cwd=REPO_ROOT / "client",
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if proc.returncode != 0 or not results_path.is_file():
        raise RuntimeError(
            f"TS runner failed to produce results for {db_path.name} (exit {proc.returncode})\n"
            f"stdout: {proc.stdout}\n"
            f"stderr: {proc.stderr}"
        )

    if proc.stdout.strip():
        print(f"TS runner ({db_path.name}): {proc.stdout.strip()[:500]}", file=sys.stderr)
    rows = json.loads(results_path.read_text(encoding="utf-8"))
    if [row["id"] for row in rows] != [i for i, _ in batch]:
        raise RuntimeError(f"TS runner returned unexpected case IDs for {db_path.name}")
    return {row["id"]: row for row in rows}


def _compare(py: dict, ts: dict, *, ordered: bool) -> dict:
    issues: list[str] = []
    if py["kind"] != _kind_label(ts.get("kind", "")):
        issues.append("kind")
    py_chars = py["chars"]
    ts_chars = ts.get("chars", [])
    if ordered:
        if py_chars != ts_chars:
            issues.append("order")
    elif sorted(py_chars) != sorted(ts_chars):
        issues.append("chars")
    if (py["hint"] or None) != (ts.get("hint") or None):
        issues.append("hint")
    if ts.get("error"):
        issues.append(f"ts_error:{ts['error']}")
    return {
        "match": not issues,
        "issues": issues,
        "python": py,
        "typescript": ts,
    }


def _suite_summary(report: list[dict], suite: str) -> dict[str, int]:
    rows = [r for r in report if r["suite"] == suite]
    passed = sum(1 for r in rows if r["match"])
    return {"passed": passed, "total": len(rows)}


def _select_cases(suite: SuiteFilter) -> tuple[ParityCase, ...]:
    if suite == "journey":
        return PARITY_JOURNEY_CASES
    if suite == "match_spec":
        return PARITY_MATCH_SPEC_CASES
    return ALL_PARITY_CASES


def _run_cases(cases: tuple[ParityCase, ...]) -> list[dict]:
    groups: dict[tuple[str, str], list[tuple[int, ParityCase]]] = {}
    for i, case in enumerate(cases):
        key = (case.db, case.seed)
        groups.setdefault(key, []).append((i, case))

    report: list[dict] = []
    # Python can admit missing reference characters. Never write to the tracked fixture.
    tmp_root = REPO_ROOT / "client" / ".tmp"
    tmp_root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="canto-parity-", dir=tmp_root) as tmp:
        bundle_path = Path(tmp) / "golden-parity.mjs"
        _bundle_runner(bundle_path)
        for (db_kind, seed), batch in groups.items():
            db_path = Path(tmp) / f"{db_kind}-{seed}.db"
            if db_kind == "fixture":
                shutil.copyfile(FIXTURE_DB, db_path)
            else:
                _seed_memory_db(seed, db_path)

            ts_by_id = _typescript_side(bundle_path, db_path, batch)

            for case_id, case in batch:
                py = _python_side(case_id, case, db_path)
                ts = ts_by_id.get(case_id, {"error": "missing ts row"})
                compared = _compare(py, ts, ordered=case.ordered)
                if case.expected and tuple(py["chars"]) != case.expected:
                    compared["issues"].append("expected")
                    compared["match"] = False
                report.append(
                    {
                        "id": case_id,
                        "suite": case.suite,
                        "query": case.query,
                        "mode": case.mode,
                        "rhyme_profile": case.rhyme_profile,
                        "db": case.db,
                        "ordered": case.ordered,
                        **compared,
                    }
                )

    report.sort(key=lambda r: (r["suite"], r["id"]))
    return report


def _print_human(report: list[dict], *, gate: GateMode) -> None:
    journey = _suite_summary(report, "journey")
    match_spec = _suite_summary(report, "match_spec")

    if journey["total"]:
        print(f"=== Journeys (gate: {gate}) ===")
        print(f"PWA golden parity journeys: {journey['passed']}/{journey['total']} matched\n")
        for r in report:
            if r["suite"] != "journey":
                continue
            _print_row(r)

    if match_spec["total"]:
        print(f"=== Match spec (M2 baseline) ===")
        print(f"PWA golden parity match_spec: {match_spec['passed']}/{match_spec['total']} matched\n")
        for r in report:
            if r["suite"] != "match_spec":
                continue
            _print_row(r)


def _print_row(r: dict) -> None:
    mark = "OK" if r["match"] else "FAIL"
    ordered = " ordered" if r.get("ordered") else ""
    print(f"[{mark}] {r['query']!r} mode={r['mode']} rhyme={r['rhyme_profile']} db={r['db']}{ordered}")
    if not r["match"]:
        print(f"       issues: {', '.join(r['issues'])}")
        print(f"       py kind={r['python']['kind']} chars={r['python']['chars'][:8]}")
        ts = r["typescript"]
        print(f"       ts kind={_kind_label(ts.get('kind', ''))} chars={ts.get('chars', [])[:8]}")
        if ts.get("error"):
            print(f"       ts error: {ts['error']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="PWA vs portable golden query parity")
    parser.add_argument("--json", action="store_true", help="emit JSON report only")
    parser.add_argument(
        "--gate",
        choices=("journeys", "all"),
        default="journeys",
        help="exit 0 only when selected suite(s) pass (default: journeys=D-G1)",
    )
    parser.add_argument(
        "--suite",
        choices=("all", "journey", "match_spec"),
        default="all",
        help="which cases to run (default: all)",
    )
    args = parser.parse_args()

    if not FIXTURE_DB.is_file():
        print(f"missing fixture db: {FIXTURE_DB}", file=sys.stderr)
        return 2

    cases = _select_cases(args.suite)
    report = _run_cases(cases)

    journey = _suite_summary(report, "journey")
    match_spec = _suite_summary(report, "match_spec")
    gate_ok = journey["passed"] == journey["total"] if journey["total"] else True
    if args.gate == "all":
        gate_ok = gate_ok and (
            match_spec["passed"] == match_spec["total"] if match_spec["total"] else True
        )

    if args.json:
        payload = {
            "gate": args.gate,
            "gate_pass": gate_ok,
            "journeys": journey,
            "match_spec": match_spec,
            "cases": report,
        }
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        _print_human(report, gate=args.gate)
        if args.gate == "all":
            print(
                f"Gate ({args.gate}): "
                f"{'PASS' if gate_ok else 'FAIL'} "
                f"(journeys {journey['passed']}/{journey['total']}, "
                f"match_spec {match_spec['passed']}/{match_spec['total']})"
            )

    return 0 if gate_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
