"""Freeze Desktop's reviewed traditional spellings for the Node-only PWA indexer."""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.domain.relations.valid_term import clean_term, normalize_literal
from app.thesaurus.static_index import _guotong_line_parts
from app.utils.trad_chinese import _s2hk_converter

OUTPUT = ROOT / "client/src/db/_generated/thesaurus-literals.json"


def render() -> str:
    if _s2hk_converter() is None:
        sys.exit("Install opencc-python-reimplemented before generating the index.")

    terms = set()
    for name in ("cilin/new_cilin.txt", "thesaurus/dict_synonym.txt", "thesaurus/dict_antonym.txt"):
        for line in (ROOT / "data" / name).read_text(encoding="utf-8").splitlines():
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if name.startswith("cilin/"):
                code, *parts = line.split()
                if len(code) < 8 or not code.endswith("="):
                    continue
            else:
                parts = _guotong_line_parts(line)
            terms.update(clean_term(part) for part in parts)
    changes = {t: v for t in terms if (v := normalize_literal(t)) != t}
    return json.dumps(changes, ensure_ascii=False, sort_keys=True, indent=2) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    expected = render()
    if parser.parse_args().check:
        if OUTPUT.read_text(encoding="utf-8") != expected:
            sys.exit("Run python scripts/codegen_thesaurus_literals.py")
    else:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
