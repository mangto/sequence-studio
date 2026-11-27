export const TYPES = [
  { id: 'rec', name: '귀납적 정의·규칙성', glyph: '귀', alias: ['귀납', '점화', '규칙', 'rec'] },
  { id: 'ap', name: '등차수열', glyph: '차', alias: ['등차', 'ap'] },
  { id: 'sum', name: 'Σ 계산', glyph: 'Σ', alias: ['시그마', '합', 'sum'] },
  { id: 'gp', name: '등비수열', glyph: '비', alias: ['등비', 'gp'] },
  { id: 'sn', name: '합과 일반항', glyph: 'S', alias: ['합과일반항', 'sn'] },
  { id: 'ind', name: '수학적 귀납법', glyph: '법', alias: ['귀납법', 'ind'] },
];
export const T = Object.fromEntries(TYPES.map((t) => [t.id, t]));
export const typeColor = (id) => `var(--t-${id})`;

export const EXAMS = ['6', '9', '수능'];
export const EXAM_LABEL = { 6: '6월', 9: '9월', 수능: '수능' };
export const TRACK_LABEL = { 공통: '공통', 가: '가형', 나: '나형', A: 'A형', B: 'B형' };

export const ERAS = [
  { id: 'c', name: '공통 2022–2027', years: [2022, 2027], tracks: ['공통'], rows: 22, mc: 15, note: '2015 개정 통합형: 수학Ⅰ 공통 1–22번' },
  { id: 'gn', name: '가·나형 2017–2021', years: [2017, 2021], tracks: ['가', '나'], rows: 30, mc: 21, note: '2017–2020 수열은 나형(수학Ⅱ), 2021은 가·나형 모두(수학Ⅰ)' },
  { id: 'ab', name: 'A·B형 2014–2016', years: [2014, 2016], tracks: ['A', 'B'], rows: 30, mc: 21, note: 'A·B형: 같은 문항이 두 유형에 함께 실린 경우가 많음' },
];
export const eraOf = (year) => (year >= 2022 ? 'c' : year >= 2017 ? 'gn' : 'ab');

export const examTitle = (it) => `${it.year}학년도 ${EXAM_LABEL[it.exam]}${it.track !== '공통' ? ` ${TRACK_LABEL[it.track]}` : ''} ${it.no}번`;
export const examShort = (it) => `${it.year} ${EXAM_LABEL[it.exam]}${it.track !== '공통' ? ` ${it.track}` : ''} ${it.no}`;
export const examOrder = (it) => it.year * 1000 + { 6: 0, 9: 1, 수능: 2 }[it.exam] * 100 + (it.track === 'B' || it.track === '나' ? 50 : 0) + it.no;
