/** aak-only 字：來源寫 ak／hak 時，韻母仍作 aak。Port of app/lexicon/aak_readings.py */

const AAK_ONLY_CHARS = new Set([
  ...'刻克黑握剋勀氪可缂緙厄呃扼軛阨喔偓幄渥齷黒尅赫',
]);

export function remapAakSyllable(char: string, syllable: string): string {
  if (!AAK_ONLY_CHARS.has(char) || !syllable) {
    return syllable;
  }
  const tone = syllable.at(-1)! >= '0' && syllable.at(-1)! <= '9' ? syllable.at(-1)! : '';
  const body = (tone ? syllable.slice(0, -1) : syllable).toLowerCase();
  if (body === 'hak') {
    return `haak${tone}`;
  }
  if (body === 'ak') {
    return `aak${tone}`;
  }
  if (body === 'ngak') {
    return `ngaak${tone}`;
  }
  return syllable;
}

export function remapAakJyutping(char: string, jyutping: string): string {
  const text = (char || '').trim();
  const reading = (jyutping || '').trim().replace(/\s+/g, ' ');
  if (!text || !reading) {
    return reading;
  }
  const chars = [...text].filter((ch) => /\p{Script=Han}/u.test(ch));
  const syllables = reading.split(' ');
  if (chars.length !== syllables.length) {
    return reading;
  }
  return chars.map((ch, i) => remapAakSyllable(ch, syllables[i]!)).join(' ');
}
