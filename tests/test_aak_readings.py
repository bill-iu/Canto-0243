"""aak-only 字：刻／克／黑／握等韻母作 aak，吃 jaak3 唔改預設。"""
from __future__ import annotations

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from app.lexicon.aak_readings import remap_aak_jyutping
from app.lexicon.candidates import LexiconCandidate
from app.lexicon.rime_char_index import (
    load_rime_char_csv,
    pron_rank_sort_value,
    pron_rank_sort_value_for_word,
    reset_rime_char_for_tests,
)
from app.utils.jyutping_codec import rhyme_finals_from_jyutping
from ingest.lexicon_build import remap_aak_candidates


class AakReadingTests(unittest.TestCase):
    def tearDown(self):
        reset_rime_char_for_tests()

    def test_remap_only_aak_chars(self):
        self.assertEqual(remap_aak_jyutping("刻", "hak1"), "haak1")
        self.assertEqual(remap_aak_jyutping("黑", "hak1"), "haak1")
        self.assertEqual(remap_aak_jyutping("握", "ak1"), "aak1")
        self.assertEqual(remap_aak_jyutping("把握", "baa2 ak1"), "baa2 aak1")
        self.assertEqual(remap_aak_jyutping("呃", "ngak1"), "ngaak1")
        self.assertEqual(remap_aak_jyutping("北", "bak1"), "bak1")
        self.assertEqual(remap_aak_jyutping("墨", "mak6"), "mak6")
        self.assertEqual(remap_aak_jyutping("赫", "hak1"), "haak1")
        self.assertEqual(
            remap_aak_jyutping("黑狗偷食，白狗當災", "hak1 gau2 tau1 sik6 baak6 gau2 dong1 zoi1"),
            "haak1 gau2 tau1 sik6 baak6 gau2 dong1 zoi1",
        )
        self.assertEqual(remap_aak_jyutping("吃", "hek3"), "hek3")
        self.assertEqual(remap_aak_jyutping("吃", "jaak3"), "jaak3")
        self.assertEqual(rhyme_finals_from_jyutping("haak1"), ["aak"])
        self.assertEqual(rhyme_finals_from_jyutping("bak1"), ["ak"])

    def test_ingest_merges_hak_and_haak(self):
        rows = remap_aak_candidates([
            LexiconCandidate("刻", "hak1", "3", ("rime",)),
            LexiconCandidate("刻", "haak1", "3", ("jyutnet",)),
            LexiconCandidate("北", "bak1", "3", ("rime",)),
            LexiconCandidate("吃", "jaak3", "4", ("rime",)),
        ])
        got = {(row.char, row.jyutping) for row in rows}
        self.assertEqual(got, {("刻", "haak1"), ("北", "bak1"), ("吃", "jaak3")})

    def test_rime_preset_rank_follows_aak(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        csv_path = Path(tmp.name) / "char.csv"
        csv_path.write_text(
            "char,jyutping,pron_rank\n"
            "刻,hak1,預設\n"
            "刻,haak1,罕見\n"
            "吃,hek3,預設\n"
            "吃,jaak3,罕見\n"
            "北,bak1,預設\n",
            encoding="utf-8",
        )
        reset_rime_char_for_tests()
        load_rime_char_csv(csv_path)
        self.assertEqual(pron_rank_sort_value("刻", "haak1"), 0)
        self.assertEqual(pron_rank_sort_value("吃", "hek3"), 0)
        self.assertEqual(pron_rank_sort_value("吃", "jaak3"), 2)
        self.assertEqual(pron_rank_sort_value("北", "bak1"), 0)
        self.assertEqual(pron_rank_sort_value_for_word("刻", "haak1"), 0)


if __name__ == "__main__":
    unittest.main()
