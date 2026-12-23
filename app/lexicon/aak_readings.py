"""aak-only 字：來源寫 ak／hak 時，韻母仍作 aak。

韻表 ak 欄列出嘅「黑克剋勀氪刻可缂緙」同「厄呃扼軛阨喔偓握幄渥齷」
只得 aak。吃 jaak3 等非常用讀音唔跟韻表改預設。
"""
from __future__ import annotations

from app.utils.han import is_han_char

AAK_ONLY_CHARS = frozenset(
    "刻克黑握剋勀氪可缂緙厄呃扼軛阨喔偓幄渥齷黒尅赫"
)


def remap_aak_syllable(char: str, syllable: str) -> str:
    if char not in AAK_ONLY_CHARS or not syllable:
        return syllable
    tone = syllable[-1] if syllable[-1].isdigit() else ""
    body = (syllable[:-1] if tone else syllable).lower()
    if body == "hak":
        return "haak" + tone
    if body == "ak":
        return "aak" + tone
    if body == "ngak":
        return "ngaak" + tone
    return syllable


def remap_aak_jyutping(char: str, jyutping: str) -> str:
    text = (char or "").strip()
    reading = " ".join((jyutping or "").split())
    if not text or not reading:
        return reading
    chars = [ch for ch in text if is_han_char(ch)]
    syllables = reading.split()
    if len(chars) != len(syllables):
        return reading
    return " ".join(
        remap_aak_syllable(ch, syl) for ch, syl in zip(chars, syllables)
    )


if __name__ == "__main__":
    assert remap_aak_jyutping("刻", "hak1") == "haak1"
    assert remap_aak_jyutping("握", "ak1") == "aak1"
    assert remap_aak_jyutping("呃", "ngak1") == "ngaak1"
    assert remap_aak_jyutping("把握", "baa2 ak1") == "baa2 aak1"
    assert remap_aak_jyutping("北", "bak1") == "bak1"
    assert remap_aak_jyutping("吃", "jaak3") == "jaak3"
    assert remap_aak_jyutping("吃", "hek3") == "hek3"
    assert remap_aak_jyutping("墨", "mak6") == "mak6"
    assert remap_aak_jyutping("赫", "hak1") == "haak1"
    assert remap_aak_jyutping("黑狗偷食，白狗當災", "hak1 gau2 tau1 sik6 baak6 gau2 dong1 zoi1") == (
        "haak1 gau2 tau1 sik6 baak6 gau2 dong1 zoi1"
    )
    print("OK")
