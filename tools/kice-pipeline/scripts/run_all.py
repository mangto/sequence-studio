"""Classify every downloaded paper, parse answer sheets, and crop 수열 items.

Outputs:
  kice/papers.json        one row per problem paper used (홀수형 only)
  kice/answers.json       {paperKey: {no: [answer, points]}}
  kice/items_index.jsonl  one row per detected item (all items, flag for 수열 crops)
  img/items/<key>_<no>.png
"""
import os, re, json, glob, fitz

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
K = os.path.join(ROOT, 'kice')
KEYS = ['수열', '등차', '등비', '첫째항', '공차', '공비', '귀납']
SKIP = ['수렴', '발산', '급수']
CIRC = {'①': 1, '②': 2, '③': 3, '④': 4, '⑤': 5}

def first_text(path, n=1):
    d = fitz.open(path)
    return ''.join(d[i].get_text() for i in range(min(n, d.page_count)))

def track_of(name, text):
    s = name + ' ' + text[:400]
    for t, pats in [('A', ['A형', '수학A', 'A_', '_A']), ('B', ['B형', '수학B', 'B_', '_B']),
                    ('가', ['가형']), ('나', ['나형'])]:
        if any(p in s for p in pats):
            return t
    return '공통'

def parity_of(name, text):
    s = name + ' ' + text[:400]
    if '짝' in s and '홀' not in name:
        return 'even'
    return 'odd'

papers, answers_raw = [], []
raw = json.load(open(os.path.join(K, 'manifest_raw.json'), encoding='utf-8'))
for r in raw:
    p = os.path.join(ROOT, r['path']) if not os.path.isabs(r['path']) else r['path']
    p = r['path']
    n = r['name']
    if r['dir'] == 'x_2014_6':
        year, exam = 2014, '6'
    elif r['dir'] == 'dl' or r['dir'].startswith('x_'):
        exam = '수능'
        m = re.match(r'(?:x_)?(20\d\d)', r['dir'] if r['dir'].startswith('x_') else n)
        year = int(m.group(1))
    else:
        m = re.match(r'(20\d\d)_(6|9)_', n)
        year, exam = int(m.group(1)), m.group(2)
    kind = r['kind']
    if year == 2027 and exam == '수능' and n.startswith('2027_00'):
        kind = 'paper'  # mislabeled on the board
    try:
        txt = first_text(p, 1)
    except Exception as e:
        print('open fail', n, e); continue
    if r['dir'].startswith('x_') and '정답' in txt[:200]:
        kind = 'answer'
    tr = track_of(n, txt)
    if year >= 2022:
        tr = '공통'
    elif tr == '공통':
        # zip archives with broken file names: tell 가형/나형 apart by their first items
        tr = '나' if '집합' in txt[:600] else '가' if ('벡터' in txt[:600] or 'ln' in txt[:600]) else tr
    if kind == 'answer':
        answers_raw.append({'year': year, 'exam': exam, 'path': p, 'track': tr})
    else:
        papers.append({'year': year, 'exam': exam, 'track': tr, 'parity': parity_of(n, txt), 'path': p, 'name': n})

# keep one paper per (year, exam, track), prefer 홀수형
chosen = {}
for pp in papers:
    k = (pp['year'], pp['exam'], pp['track'])
    if k not in chosen or (chosen[k]['parity'] == 'even' and pp['parity'] == 'odd'):
        chosen[k] = pp
papers = sorted(chosen.values(), key=lambda x: (x['year'], x['exam'], x['track']))
for pp in papers:
    pp['key'] = f"{pp['year']}-{pp['exam']}-{pp['track']}"

# ---- answers: parse every page, label each page by track
def parse_tokens(text):
    toks = [t.strip() for t in text.split('\n') if t.strip()]
    out = []
    i = 0
    while i + 2 < len(toks):
        a, b, c = toks[i], toks[i + 1], toks[i + 2]
        if re.fullmatch(r'\d{1,2}', a) and (b in CIRC or re.fullmatch(r'\d{1,3}', b)) and re.fullmatch(r'[234]', c):
            out.append((int(a), CIRC.get(b, b if b in CIRC else int(b) if b.isdigit() else b), int(c), b in CIRC))
            i += 3
        else:
            i += 1
    return out

answers = {}
for a in answers_raw:
    d = fitz.open(a['path'])
    for pi in range(d.page_count):
        t = d[pi].get_text()
        tr = a['track']
        if a['year'] < 2022:
            if '가형' in t[:300]: tr = '가'
            elif '나형' in t[:300]: tr = '나'
            elif 'A형' in t[:300]: tr = 'A'
            elif 'B형' in t[:300]: tr = 'B'
        key = f"{a['year']}-{a['exam']}-{tr}"
        if '짝수' in t[:300] and '홀수' not in t[:300]:
            continue
        rows = parse_tokens(t)
        tab = answers.setdefault(key, {})
        for no, ans, pts, mc in rows:
            if a['year'] >= 2022 and no > 22:
                continue
            if str(no) not in tab:
                tab[str(no)] = [('①②③④⑤'[ans - 1] if mc else ans), pts]
json.dump(answers, open(os.path.join(K, 'answers.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)

# ---- items
def labels(page):
    W = page.rect.width
    out = []
    for b in page.get_text('dict')['blocks']:
        for ln in b.get('lines', []):
            if not ln['spans']: continue
            t = ''.join(s['text'] for s in ln['spans']).strip()
            m = re.match(r'^(\d{1,2})\.(\s|$)', t)
            if not m: continue
            x0, y0 = ln['spans'][0]['bbox'][0], ln['spans'][0]['bbox'][1]
            col = 0 if x0 < W / 2 else 1
            if x0 - (0 if col == 0 else W / 2) > 130: continue
            out.append((int(m.group(1)), x0, y0, col))
    return out

def content_bottom(page, rect):
    ys = []
    for b in page.get_text('dict', clip=rect)['blocks']:
        txt = ''.join(s['text'] for ln in b.get('lines', []) for s in ln['spans'])
        if '저작권' in txt: continue
        y = b['bbox'][3]
        if y <= rect.y1 + 1: ys.append(y)
    for dr in page.get_drawings():
        r = dr['rect']
        if r.intersects(rect) and r.y1 <= rect.y1 + 1 and r.height < rect.height * 0.98:
            ys.append(r.y1)
    return min(rect.y1, max(ys) + 10) if ys else rect.y1

def ink_bottom(page, rect, z=1.0, gap=110):
    # last inked row before the first long blank gap (drops the footer and empty space)
    pix = page.get_pixmap(matrix=fitz.Matrix(z, z), clip=rect, colorspace=fitz.csGRAY)
    w, h, buf = pix.width, pix.height, pix.samples
    last, blank = 0, 0
    for y in range(h):
        row = buf[y * w:(y + 1) * w]
        if min(row[4:-4] or bytes([255])) < 160:
            last, blank = y, 0
        else:
            blank += 1
            if last and blank > gap:
                break
    return min(rect.y1, rect.y0 + (last + 12) / z)

os.makedirs(os.path.join(ROOT, 'img', 'items'), exist_ok=True)
idx = open(os.path.join(K, 'items_index.jsonl'), 'w', encoding='utf-8')
summary = []
for pp in papers:
    maxItem = 22 if pp['year'] >= 2022 else 30
    doc = fitz.open(pp['path'])
    seen, hits = set(), []
    for pi in range(doc.page_count):
        page = doc[pi]
        W, H = page.rect.width, page.rect.height
        labs = labels(page)
        for (no, x0, y0, col) in labs:
            if no in seen or no > maxItem: continue
            nxt = sorted([l for l in labs if l[3] == col and l[2] > y0 + 5], key=lambda l: l[2])
            y1 = nxt[0][2] - 4 if nxt else H - 40
            cx0, cx1 = (0, W / 2) if col == 0 else (W / 2, W)
            rect = fitz.Rect(cx0 + 2, max(0, y0 - 6), cx1 - 2, y1)
            body = page.get_textbox(rect)
            seen.add(no)
            hit = [k for k in KEYS if k in body]
            skip = [k for k in SKIP if k in body]
            pts = re.findall(r'\[(\d)점\]', body)
            row = {'key': pp['key'], 'no': no, 'page': pi + 1, 'keys': hit, 'skip': skip,
                   'pts': int(pts[-1]) if pts else None, 'text': re.sub(r'\s+', ' ', body)[:300]}
            if hit and not skip:
                rect.y1 = ink_bottom(page, rect)
                pix = page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), clip=rect, colorspace=fitz.csGRAY)
                fn = os.path.join(ROOT, 'img', 'items', f"{pp['key']}_{no:02d}.png")
                pix.save(fn)
                row['img'] = fn.replace(os.sep, '/')
                hits.append(no)
            idx.write(json.dumps(row, ensure_ascii=False) + '\n')
        if len(seen) >= maxItem: break
    pp['found'] = len(seen)
    pp['seq'] = hits
    summary.append(f"{pp['key']:<14} items={len(seen):>2} seq={hits}  ans={'Y' if pp['key'] in answers else '-'}")
idx.close()
json.dump(papers, open(os.path.join(K, 'papers.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(os.path.join(K, 'summary.txt'), 'w', encoding='utf-8').write('\n'.join(summary))
print('papers', len(papers), 'answer keys', len(answers))
