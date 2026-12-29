import {
  mergeResultsByLiteral,
  code0243FromJyutping,
  buildEntryDetailModel,
  buildEntryDetailModelFromPick,
} from '../../shared/entry-detail-core.mjs';

const rows = [
  { word: '就', jyutping: 'zau6', code: '42' },
  { word: '就', jyutping: 'zau2', code: '69' },
  { word: '香港', jyutping: 'hoeng1 gong2', code: '39' },
];

const merged = mergeResultsByLiteral(rows);
if (merged.length !== 2 || merged[0].readingCount !== 2) {
  throw new Error('mergeResultsByLiteral');
}

const previews = merged.map((row) => buildEntryDetailModelFromPick(row.literal, row.readings));
if (previews[0]?.readings.length !== 2 || previews[1]?.literal !== '香港' || merged.length !== 2) {
  throw new Error('previewing successive entries must preserve readings and the result list');
}

if (code0243FromJyutping('hoeng1 gong2') !== '39') {
  throw new Error('code0243FromJyutping');
}

const model = buildEntryDetailModel({
  literal: '香港',
  length: 2,
  corpusWeight: 100,
  readings: [{ jyutping: 'hoeng1 gong2', code: '39', initials: '["h","g"]', finals: '["oeng","ong"]' }],
  syns: [],
  ants: [],
});

if (model.readings[0]?.initials.join(' ') !== 'h g') {
  throw new Error('buildEntryDetailModel phonetic');
}

const compactModel = buildEntryDetailModel({
  literal: '香港',
  length: 2,
  corpusWeight: 100,
  readings: [{ jyutping: 'hoeng1 gong2', code: '39', initials: '10.8', finals: '43.48' }],
  syns: [],
  ants: [],
});
if (compactModel.readings[0]?.initials.join(' ') !== 'h g') {
  throw new Error('buildEntryDetailModel compact initials');
}
if (compactModel.readings[0]?.finals.join(' ') !== 'oeng ong') {
  throw new Error('buildEntryDetailModel compact finals');
}

const instant = buildEntryDetailModelFromPick('香港', [{ jyutping: 'hoeng1 gong2', code: '39' }]);
if (instant?.readings[0]?.code0243 !== '39') {
  throw new Error('buildEntryDetailModelFromPick');
}

// Synthetic lookup: jyutping only → derive initials/finals
const synthetic = buildEntryDetailModelFromPick('生成', [{ jyutping: 'sang1 sing4', code: '30' }]);
if (synthetic?.readings[0]?.initials.join(' ') !== 's s') {
  throw new Error(`synthetic initials ${synthetic?.readings[0]?.initials}`);
}
if (synthetic?.readings[0]?.finals.join(' ') !== 'ang ing') {
  throw new Error(`synthetic finals ${synthetic?.readings[0]?.finals}`);
}

console.log('entry-detail-core self-check ok');
