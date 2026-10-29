# Fonts

Two families live here. Both are SIL Open Font License 1.1 — see `OFL.txt`.

| File | Family | Role |
| --- | --- | --- |
| `Geist-Variable.woff2` | Geist 1.800 | upstream original, wght 100–900 |
| `Geist-Variable-latin.woff2` | Geist 1.800 | **shipped** — subset, 40,676 B |
| `GeistMono-Variable.woff2` | Geist Mono 1.700 | upstream original, wght 100–900 |
| `GeistMono-Variable-latin.woff2` | Geist Mono 1.700 | **shipped** — subset, 41,184 B |

`Geist` is `--font-sans` (UI and body copy). `Geist Mono` is `--font-mono`
(scores, odds, stat columns, timestamps). Neither is `--font-display` — that
stays Oswald, from `@fontsource`, because Oswald is condensed and Geist is not:
at 16 px "LIVE SCORES" sets 75.4 px in Oswald and 101.9 px in Geist, and that
condensed headline is the whole of the app's display voice.

## Why the shipped file is a subset

The upstream originals carry Latin, Greek, Cyrillic and a large symbol set. The
app renders Latin plus the arrows and comparison operators its own copy uses,
so shipping both files whole would double the font payload to save nothing.

Subsetting is only safe if nothing loses a glyph, so the ranges below are not
the stock `latin`/`latin-ext` pair: the usual `U+2000-206F` punctuation block
does **not** include `→` (U+2192), which this app renders 72 times. Arrows and
the comparison operators are therefore requested explicitly.

## Regenerating a subset

From the repository root, with `fonttools` and `brotli` installed
(`pip install fonttools brotli`):

```bash
cd src/fonts

LAT="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20A0-20CF,U+2122"
LEXT="U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2C60-2C7F,U+A720-A7FF"
SIG="U+2190-2194,U+2197,U+21D2,U+2212,U+2260,U+2264,U+2265,U+FEFF,U+FFFD"

pyftsubset Geist-Variable.woff2 \
  --unicodes="$LAT,$LEXT,$SIG" --layout-features='*' --flavor=woff2 \
  --name-IDs='*' --name-languages='*' \
  --output-file=Geist-Variable-latin.woff2

pyftsubset GeistMono-Variable.woff2 \
  --unicodes="$LAT,$LEXT,$SIG" --layout-features='*' --flavor=woff2 \
  --name-IDs='*' --name-languages='*' \
  --output-file=GeistMono-Variable-latin.woff2
```

`--layout-features='*'` is required, not cosmetic: dropping it strips `tnum`,
and `tnum` is what makes Geist's digits a uniform 0.600 em, which is the whole
reason the price and score columns line up.

## Checking a regenerated subset

Both assertions must hold before committing a new file — no rendered character
may be dropped, and the `wght` axis must survive:

```bash
python3 - <<'PY'
import os
from fontTools.ttLib import TTFont

used = set()
for root, _, files in os.walk('..'):
    for fn in files:
        if fn.endswith(('.ts', '.tsx', '.css', '.html')):
            used |= {c for c in open(os.path.join(root, fn), encoding='utf-8').read() if ord(c) > 0x7E}

for full, sub in [('Geist-Variable.woff2', 'Geist-Variable-latin.woff2'),
                  ('GeistMono-Variable.woff2', 'GeistMono-Variable-latin.woff2')]:
    f, s = TTFont(full), TTFont(sub)
    lost = [c for c in used if ord(c) in f.getBestCmap() and ord(c) not in s.getBestCmap()]
    print(sub, 'lost:', lost, '| axes:', [a.axisTag for a in s['fvar'].axes])
PY
```

Today that prints `lost: []` for Geist and `lost: ['─']` for Geist Mono —
U+2500 appears only in source comments, never on screen.
