import sys, fitz, os
# usage: render.py <pdf> <outprefix> <first> <last> <zoom>
pdf, out, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
zoom = float(sys.argv[5]) if len(sys.argv) > 5 else 1.4
doc = fitz.open(pdf)
print('pages', doc.page_count)
for i in range(a-1, min(b, doc.page_count)):
    pg = doc[i]
    pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom), colorspace=fitz.csGRAY)
    pix.save(f"{out}_p{i+1}.png")
    print(f"{out}_p{i+1}.png", pix.width, pix.height)
