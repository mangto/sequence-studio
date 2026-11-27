import os, glob, json, re
# Build a manifest of problem papers: (year, exam, track, path), skipping answer sheets.
base = os.path.join(os.path.dirname(__file__), '..', 'kice')
out = []
for f in sorted(glob.glob(os.path.join(base, 'dl', '**', '*.pdf'), recursive=True) + glob.glob(os.path.join(base, 'dlm', '**', '*.pdf'), recursive=True)):
    n = os.path.basename(f)
    p = f.replace(os.sep, '/')
    if '정답' in n or '답안' in n:
        kind = 'answer'
    else:
        kind = 'paper'
    out.append({'path': p, 'name': n, 'kind': kind, 'dir': os.path.basename(os.path.dirname(f))})
json.dump(out, open(os.path.join(base, 'manifest_raw.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
with open(os.path.join(base, 'manifest_raw.txt'), 'w', encoding='utf-8') as fh:
    for i, r in enumerate(out):
        fh.write(f"{i}\t{r['kind']}\t{r['dir']}\t{r['name']}\n")
