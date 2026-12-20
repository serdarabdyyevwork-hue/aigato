# Showcase images: how they were made

Made on 2026-12-20. Files are in `tanitim/img/`.

## step1.webp, step2.webp, step3.webp

Run from the repo root (needs Chrome and python with Pillow):

    node tools/showcase-shots.mjs

The script serves the repo on a local port, opens it in headless Chrome with a fresh temporary profile
(390x844, scale 2, `?lang=en`, every other site blocked), takes three screenshots, then
scales each to 390 px wide and saves WebP, lowering quality from 90 until the file is at most 80 KB.

- step1: first-run welcome screen, with the cat saying "Meow, welcome!".
- step2: Settings with the "Download map (50 MB)" card in view.
- step3: Getting around tab, a real metro route from the app's own finder: Yenikapı to Taksim on M2.

If Chrome is not in the usual place, set the Chrome path in the environment variable the script reads (see its header).

## qr.svg

QR code for `https://serdarabdyyevwork-hue.github.io/aigato/`, error level m, dark color `#10232A`
(segno writes it in lower case), white background, no script. Save this as `qr.py` anywhere outside the repo and run:

    uv run --with segno --with zxing-cpp --with pillow python -I qr.py tanitim/img/qr.svg

```python
import io, sys, segno, zxingcpp
from PIL import Image
URL = 'https://serdarabdyyevwork-hue.github.io/aigato/'
out = sys.argv[1]
q = segno.make(URL, error='m')
q.save(out, kind='svg', dark='#10232A', light='white', scale=4, border=2, xmldecl=False)
buf = io.BytesIO(); q.save(buf, kind='png', dark='#10232A', light='white', scale=10, border=4)
got = zxingcpp.read_barcodes(Image.open(io.BytesIO(buf.getvalue())).convert('L'))
assert got and got[0].text == URL, got
print('decoded:', got[0].text)
```

The script renders the same code to a PNG in memory and decodes it with zxing-cpp; the decoded text must equal the URL.
The PNG is not kept.
