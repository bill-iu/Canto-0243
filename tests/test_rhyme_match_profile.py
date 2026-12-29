"""ADR-0078 韻母比對檔 expand tables."""
from __future__ import annotations

import unittest

from app.domain.lexicon.rhyme_match_profile import (
    expand_one_final,
    finals_compatible,
    normalize_rhyme_profile,
)


class RhymeMatchProfileTests(unittest.TestCase):
    def test_exact_is_identity(self) -> None:
        self.assertEqual(expand_one_final("ong", "exact"), {"ong"})
        self.assertTrue(finals_compatible("ong", "ong", "exact"))
        self.assertFalse(finals_compatible("ong", "on", "exact"))

    def test_tong_yishi_bu(self) -> None:
        # 依時部：i / ei / yu / eoi（雞啼 ai 獨立）
        self.assertTrue(finals_compatible("i", "ei", "tong"))
        self.assertTrue(finals_compatible("i", "eoi", "tong"))
        self.assertFalse(finals_compatible("i", "ai", "tong"))
        self.assertFalse(finals_compatible("i", "ong", "tong"))

    def test_tong_shuru_match(self) -> None:
        # 舒入相配：民親部 an 與 at；麻花 aa 與 aat
        self.assertTrue(finals_compatible("an", "at", "tong"))
        self.assertTrue(finals_compatible("aa", "aat", "tong"))
        self.assertTrue(finals_compatible("ing", "ik", "tong"))

    def test_nucleus_aa_bucket(self) -> None:
        self.assertTrue(finals_compatible("aa", "aap", "nucleus"))
        self.assertTrue(finals_compatible("aam", "aang", "nucleus"))
        self.assertFalse(finals_compatible("aa", "ai", "nucleus"))

    def test_coda_p_group(self) -> None:
        self.assertTrue(finals_compatible("ip", "ap", "coda"))
        self.assertTrue(finals_compatible("aap", "op", "coda"))
        self.assertFalse(finals_compatible("ip", "it", "coda"))

    def test_partial_span_keeps_literal_constraint(self) -> None:
        from app.domain.lexicon.rhyme_profile_context import rhyme_profile_scope
        from app.services.position_match.filters.f4_equals import matches_equals_phoneme_span

        word = {"char": "開灰", "jyutping": "hoi1 fui1"}
        with rhyme_profile_scope("tong"):
            for phoneme_only in (True, False):
                self.assertEqual(matches_equals_phoneme_span(
                    word, ["oi"], 1, dimension="final", ref_literal="海",
                    phoneme_anchor_only=phoneme_only,
                ), phoneme_only)

    def test_tied_code_readings_ignore_source_order(self) -> None:
        from app.services.position_match.filters.f1_slot_code import preferred_pronunciation_rows

        rows = [{"char": "搵", "jyutping": jp} for jp in ("wan3", "man5")]
        self.assertEqual(preferred_pronunciation_rows(rows), preferred_pronunciation_rows(rows[::-1]))

    def test_unknown_falls_back(self) -> None:
        self.assertEqual(expand_one_final("xyz", "tong"), {"xyz"})

    def test_normalize(self) -> None:
        self.assertEqual(normalize_rhyme_profile(None), "exact")
        self.assertEqual(normalize_rhyme_profile("tong"), "tong")
        self.assertEqual(normalize_rhyme_profile("nope"), "exact")


if __name__ == "__main__":
    unittest.main()
