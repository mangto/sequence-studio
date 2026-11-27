"""Merge item notes, answer sheets and crops into the app dataset.

usage: build_data.py <project_dir>
Writes <project>/src/data/items.json and copies crops to <project>/public/items/
"""
import os, sys, json, re, shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
K = os.path.join(ROOT, 'kice')
proj = sys.argv[1]
out_img = os.path.join(proj, 'public', 'items')
os.makedirs(out_img, exist_ok=True)
os.makedirs(os.path.join(proj, 'src', 'data'), exist_ok=True)

answers = json.load(open(os.path.join(K, 'answers.json'), encoding='utf-8'))
# values read by eye from answer sheets the text parser could not handle
OVERRIDE = {
    '2025-수능-공통': {'3': ['⑤', 3], '12': ['①', 4], '18': [96, 3], '22': [64, 4]},
    '2014-6-A': {'22': [26, 3], '24': [15, 3], '28': [11, 4]},
    '2014-6-B': {'22': [22, 3], '26': [450, 4]},
    '2014-9-B': {'24': [250, 3]},
}
for k, v in OVERRIDE.items():
    answers.setdefault(k, {}).update(v)

# choice values for 5지선다 items whose recurrence the engine can check
CHOICES = {
    '2022-6-공통-9': ['3/4', '9/4', '5/2', '17/4', '9/2'],
    '2022-9-공통-15': ['9/2', '5', '11/2', '6', '13/2'],
    '2022-수능-공통-5': ['30', '32', '34', '36', '38'],
    '2023-6-공통-15': ['12', '14', '16', '18', '20'],
    '2023-9-공통-15': ['8', '10', '12', '14', '16'],
    '2023-수능-공통-15': ['216', '218', '220', '222', '224'],
    '2024-6-공통-15': ['10', '14', '18', '22', '26'],
    '2024-9-공통-12': ['172', '175', '178', '181', '184'],
    '2024-수능-공통-15': ['139', '146', '153', '160', '167'],
    '2026-6-공통-12': ['9', '12', '15', '18', '21'],
    '2017-6-나-20': ['35', '36', '37', '38', '39'],
    '2018-수능-나-13': ['7', '9', '11', '13', '15'],
    '2019-9-나-11': ['13/3', '16/3', '19/3', '22/3', '25/3'],
    '2019-수능-나-13': ['30', '35', '40', '45', '50'],
    '2020-6-나-9': ['1', '3', '5', '7', '9'],
    '2020-수능-나-21': ['704', '712', '720', '728', '736'],
    '2021-6-나-14': ['6', '7', '8', '9', '10'],
    '2021-9-가-10': ['2', '4', '6', '8', '10'],
    '2021-9-나-21': ['-1/2', '-1/4', '0', '1/4', '1/2'],
    '2021-수능-가-21': ['91', '92', '93', '94', '95'],
    '2021-수능-나-21': ['78', '80', '82', '84', '86'],
}
# corrections to targets noted while reading
TARGET = {
    '2022-6-공통-9': 'a(1)+a(4)',
}
# fixes found by re-solving with the engine (tests/verify.mjs)
PATCH = {
    '2021-6-나-14': {'ask': 'value', 'target': 'a(11)+a(12)+a(13)'},
    '2023-수능-공통-15': {'hi': '300', 'hi2': '300'},
    '2025-6-공통-22': {'step': '1/4'},
    '2025-수능-공통-22': {'distinct': 'sequence'},
    '2023-9-공통-15': {'note': '엔진은 조건을 만족하는 a_1만 찾습니다. p(|a_m|≥5인 m의 개수)는 그래프 탭에서 세어 더하세요.', 'partial': True},
    '2025-9-공통-22': {'note': 'k가 무리수일 수 있어 격자 탐색으로는 일부 해만 찾습니다. 갈래 나무로 구조를 살펴보는 용도로 쓰세요.', 'partial': True},
}

# board links per paper (from the KICE listings)
links = {}
for fn, board in [('files.json', '1500234'), ('mock_files.json', '1500236')]:
    for d in json.load(open(os.path.join(K, fn), encoding='utf-8')):
        seq = d['title'].split()[0]
        parts = d['title'].split()
        y = int(parts[1])
        ex = '수능' if board == '1500234' else ('6' if parts[2] == '6월' else '9' if parts[2] == '9월' else None)
        if ex:
            links[(y, ex)] = f'https://www.suneung.re.kr/boardCnts/view.do?boardID={board}&boardSeq={seq}&lev=0&m=0403&s=suneung'

EX = {'6': '06', '9': '09', '수능': 'sn'}
TR = {'공통': 'c', '가': 'ga', '나': 'na', 'A': 'a', 'B': 'b'}
items, skipped = [], 0
for line in open(os.path.join(K, 'notes.tsv'), encoding='utf-8'):
    line = line.rstrip('\n')
    if not line.strip():
        continue
    key, no, typ, tags, summary, rec = line.split('\t')
    if typ == 'x':
        skipped += 1
        continue
    y, ex, tr = key.split('-')
    y, no = int(y), int(no)
    iid = f'{key}-{no}'
    ans, pts = (answers.get(key, {}).get(str(no)) or [None, None])
    maxItem = 22 if y >= 2022 else 30
    mcLimit = 15 if y >= 2022 else 21
    src_img = os.path.join(ROOT, 'img', 'items', f'{key}_{no:02d}.png')
    img_name = f'{y}-{EX[ex]}-{TR[tr]}-{no:02d}.png'
    if os.path.exists(src_img):
        shutil.copyfile(src_img, os.path.join(out_img, img_name))
    # notes hold TeX with single backslashes; escape them so JSON keeps them literally
    r = json.loads(rec.replace('\\', '\\\\')) if rec.strip() not in ('', '-') else None
    if r and iid in TARGET:
        r['target'] = TARGET[iid]
    if r and iid in PATCH:
        r.update(PATCH[iid])
    it = {
        'id': iid, 'year': y, 'exam': ex, 'track': tr, 'no': no,
        'pts': pts, 'format': 'mc' if no <= mcLimit else 'sa',
        'type': typ, 'tags': [t for t in tags.split('/') if t],
        'summary': summary, 'answer': ans,
        'img': f'items/{img_name}', 'ref': links.get((y, ex), ''),
    }
    if iid in CHOICES:
        it['choices'] = CHOICES[iid]
    if r:
        it['rec'] = r
    items.append(it)

items.sort(key=lambda i: (i['year'], {'6': 0, '9': 1, '수능': 2}[i['exam']], i['track'], i['no']))
json.dump(items, open(os.path.join(proj, 'src', 'data', 'items.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
missing = [i['id'] for i in items if i['answer'] is None]
print('items', len(items), 'skipped', skipped, 'with rec', sum(1 for i in items if 'rec' in i), 'missing answers', missing)
