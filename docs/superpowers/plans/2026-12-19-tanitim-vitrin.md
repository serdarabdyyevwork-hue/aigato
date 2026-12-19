# Aigato tanıtım sayfası: uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turistler için 7 dilde bir tanıtım sayfası: `https://serdarabdyyevwork-hue.github.io/aigato/tanitim/`. Sayfa uygulamanın Boğaz renklerini ve gerçek kedisini kullanır, telefonun açık ya da koyu ayarını izler.

**Architecture:** Paketsiz bir Node aracı (`tools/build-showcase.mjs`), dil başına bir JSON metin dosyasından 7 statik HTML sayfası üretir. Kedi `cat.js` dosyasından, taksi tarifesi ve harita boyutu `data/istanbul.json` ile `app.js` dosyalarından üretim anında okunur. Sayfada tek bir küçük satır içi betik var. CSP bu betiğin özetiyle (hash) kilitlenir.

**Tech Stack:** Node 22 (paketsiz, `node:assert`, `Intl`), statik HTML ve CSS, mevcut `tools/front.test.mjs` başsız Chrome düzeni, tek seferlik görseller için `uv run` ile Python (PIL, segno, zxing-cpp).

**Spec:** `docs/superpowers/specs/2026-12-19-tanitim-vitrin-design.md`

**Önkoşul:** `2026-12-19-depo-adi-aigato.md` planı bitmiş olmalı. Depo adı `aigato`, taban adres `https://serdarabdyyevwork-hue.github.io/aigato/`. Bu iş `main` dalından açılan `feat/tanitim` dalında yapılır.

## Global Constraints

- Diller: `['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es']`. Kaynak dil `en`. Arapça sayfa `dir="rtl"`, diğerleri `dir="ltr"`.
- Dosyalar: Türkçe `tanitim/index.html`, diğerleri `tanitim/index.<lang>.html`.
- Renkler (spec §7.2):
  - Açık: `--bg #F5F7F8`, `--surface #FFFFFF`, `--ink #10232A`, `--muted #4F6268`, `--primary #006F80`, `--on #FFFFFF`, `--line #DDE4E6`, `--soft #E2F3F4`.
  - Koyu (`@media (prefers-color-scheme: dark)`): `--bg #0E1215`, `--surface #171C20`, `--ink #EEF3F4`, `--muted #A2B0B4`, `--primary #4FD6C0`, `--on #04211C`, `--line #2A3238`, `--soft #1D2A2E`.
- Yazı tipi: `"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", sans-serif`. Dışarıdan hiçbir kaynak yüklenmez.
- Metinde uzun tire (U+2014, U+2013) yok. Kalıp kelime yok. Uygulamada olmayan bir özellik anlatılmaz. Sahte yorum, puan ya da kullanıcı sayısı yok.
- Taksi ücreti her yerde tahmin olarak anlatılır. Kesin fiyatı taksimetrenin gösterdiği yazılır.
- Sayı ve tarih biçimi `Intl` ile yapılır. Yerel ayarlar: `tr` için `tr-TR`, `en` için `en-GB`, `ru` için `ru-RU`, `de` için `de-DE`, `ar` için `ar-u-nu-latn` (Latin rakamlar, taksimetredeki gibi), `fr` için `fr-FR`, `es` için `es-ES`.
- `index.html`, `app.js`, `cat.js` ve `sw.js` değişmez.
- Mobil Lighthouse: 4 kategoride de 90 ve üstü.
- Ek paket yok.

## Review Focus

1. **Arapça sayfa.** Düzen sağdan sola akmalı: adım sekmeleri, kartlardaki ikon tarafı, dil listesi. Test: Görev 4, `ar` sayfasında `dir=rtl` ve ilk adım sekmesinin sağda olması.
2. **"Hareketi azalt" ayarı açık telefon.** Kedi sabit durmalı ve ruh hali değişmemeli. Test: Görev 4, sabit 6 saniye boyunca sınıf değişmemeli.
3. **JavaScript kapalı tarayıcı.** Bütün metin, ilk adımın görseli ve SSS okunabilmeli. Test: Görev 4, JS kapalıyken metin ve ilk görsel görünür.
4. **Geniş ekran (≥ 900 px).** QR kodu görünmeli, telefonda gizli olmalı. Test: Görev 4, iki genişlikte kontrol.
5. **Bir dilde metin eksik ya da yer tutucu bozuk.** Üretim durmalı ve hangi dilde hangi anahtarın eksik olduğunu yazmalı. Test: Görev 1.

---

### Task 1: Metin dosyaları ve denetimi

**Files:**
- Create: `tools/showcase/en.json` and the other 6 languages (`tr`, `ru`, `de`, `ar`, `fr`, `es`)
- Create: `tools/build-showcase.mjs` (bu görevde yalnızca okuma ve denetim fonksiyonları)
- Test: `tools/showcase.test.mjs` (paketsiz, `node:assert`; dosyayı doğrudan çalıştırınca testleri koşar)

**Interfaces:**
- Produces, exported from `tools/build-showcase.mjs`:
  - `LANGS: string[]`.
  - `readTexts(dir: string): Record<string, object>`. It reads every language and throws `Error('<lang>: <key path> ...')` when a key or an array length differs from `en.json`, when the `{...}` placeholders in a string differ, or when a string contains U+2014 or U+2013.
  - `emph(s: string): string`. It turns the one `*...*` pair in a title into `<span>...</span>` and escapes the rest as HTML.
- Script main runs only when the file is run directly (`import.meta.url === pathToFileURL(process.argv[1]).href`).

- [ ] **Step 1: Write the failing tests** in `tools/showcase.test.mjs`:
  - `readTexts` on the real `tools/showcase` folder does not throw, and returns all 7 languages.
  - `readTexts` on a temporary copy where `de.json` is missing `safety.cards[1].text` throws a message that contains `de` and `safety.cards.1.text`.
  - On a copy where `ru.json` has `{date}` replaced by `{datum}`, `readTexts` throws a message that contains `ru` and `{date}`.
  - On a copy with `—` in `fr.json`, `readTexts` throws.
  - `emph('Your *safe guide* to Istanbul.')` returns `'Your <span>safe guide</span> to Istanbul.'`.
- [ ] **Step 2: Run** `node tools/showcase.test.mjs`. Expected: FAIL (module or files missing).
- [ ] **Step 3: Write `en.json`** with the copy of spec Ek A and Ek B, word for word. Keys:
  - `meta`: `title`, `description`.
  - `nav`: `sos`.
  - `hero`: `bubble`, `title` (with `*safe guide*`), `lead`, `cta`, `how`, `note`, `badges[3]`, `qr`.
  - `steps`: `kicker`, `title`, `items[3]` with `{title, text, alt}`, `iphone`, `iphoneHow`, `android`, `androidHow`.
  - `safety`: `kicker`, `title`, `cards[4]` with `{title, text}`, `taxiNote`. `taxiNote` holds `{date}`.
  - `features`: `kicker`, `title`, `items[6]` with `{title, text}`.
  - `cat`: `kicker`, `title`, `tips[3]`, `lines[6]`.
  - `langs`: `kicker`, `title`.
  - `privacy`: `kicker`, `title`, `items[4]`, `text`.
  - `faq`: `kicker`, `title`, `items[5]` with `{q, a}`.
  - `foot`: `title`, `cta`, `report`, `privacy`, `languages`, `note`.

  Placeholders: `{mapMb}` (steps item 2, FAQ 3), `{date}`, and `{start}`, `{perKm}`, `{min}`, `{roadPct}` (FAQ 4).

  `cat.lines` are 6 short, friendly safety lines. Their first entry is `hero.bubble`.

  Write `meta.title` as `Aigato: your safe guide to Istanbul` and `meta.description` as 150 characters or fewer, built from `hero.lead`.
- [ ] **Step 4: Translate** into `tr`, `ru`, `de`, `ar`, `fr`, `es`. Keep the meaning and keep every placeholder. The FAQ answers follow the TR text of `faq.md` where one exists.
- [ ] **Step 5: Implement** `LANGS`, `readTexts` and `emph`.
- [ ] **Step 6: Run** `node tools/showcase.test.mjs`. Expected: PASS.
- [ ] **Step 7: Commit.** Message: `feat(tanitim): 7 dilde metinler ve denetim`.

### Task 2: Kaynaktan okunan bilgiler

**Files:**
- Modify: `tools/build-showcase.mjs`
- Test: `tools/showcase.test.mjs`

**Interfaces:**
- Produces:
  - `readCat(src: string): {svg: string, css: string}`. It evaluates `var SVG = ...` and `var CSS = ...` from `cat.js`, with `SIZE` bound to the value `cat.js` declares. It replaces `#cat` that is not followed by `-` or a word character with `.kat`. It throws `Error('cat.js: SVG not found')` or `Error('cat.js: CSS not found')`.
  - `facts(root: URL): {start, perKm, min, checked, roadPct, mapMb}`.
    - `start`, `perKm`, `min` and `checked` come from `data/istanbul.json` `fares.taxi`.
    - `roadPct` is `Math.round((fares.roadFactor - 1) * 100)`.
    - `mapMb` comes from `var MAP_MB = <n>` in `app.js`.
  - `fmtNum(n: number, lang: string): string` and `fmtDate(iso: string, lang: string): string`. They use the locales from Global Constraints; dates use `{day:'numeric', month:'short', year:'numeric'}`.

- [ ] **Step 1: Write the failing tests:**
  - `readCat(real cat.js)` returns an `svg` that starts with `<svg` and contains `k-tail`. Its `css` contains `.kat .k-tail` and does not contain `#cat `.
  - `readCat('var X = 1;')` throws `cat.js: SVG not found`.
  - `facts(root)` deep-equals `{start: 71.94, perKm: 47.92, min: 230, checked: '2026-12-13', roadPct: 35, mapMb: 50}`, built from the live files: the expected value is computed in the test from `data/istanbul.json` and `app.js`, not hard-coded.
  - `fmtNum(71.94, 'tr')` returns `'71,94'`, `fmtNum(71.94, 'en')` returns `'71.94'` and `fmtNum(71.94, 'ar')` returns `'71.94'` with Latin digits.
  - `fmtDate('2026-12-13', 'en')` returns `'13 Dec 2026'`.
- [ ] **Step 2: Run** `node tools/showcase.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the four functions.
- [ ] **Step 4: Run** `node tools/showcase.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(tanitim): kedi, tarife ve harita boyutu kaynaktan`.

### Task 3: Sayfa üretimi (HTML, CSS, SEO)

**Files:**
- Modify: `tools/build-showcase.mjs`
- Generate: `tanitim/index.html`, `tanitim/index.{en,ru,de,ar,fr,es}.html`
- Test: `tools/showcase.test.mjs`

**Interfaces:**
- Consumes: Task 1 and Task 2 exports.
- Produces:
  - `BASE = 'https://serdarabdyyevwork-hue.github.io/aigato/'`.
  - `pageFile(lang): string`. It returns `'index.html'` for `tr` and `` `index.${lang}.html` `` for the others.
  - `renderPage(lang: string, ctx: {texts, cat, facts}): string`.
  - Main writes the 7 files and prints `ok 7 pages`.
- Links:
  - "Open Aigato": `../` for `tr`, `../?lang=<lang>` for the others.
  - SOS: `../#yardim`, or `../?lang=<lang>#yardim`.
  - "Report a mistake": `../#ayarlar`, or `../?lang=<lang>#ayarlar`.
  - "Privacy": `../gizlilik.html`.
  - The language list links every page to the other 6.
- Head:
  - `<html lang dir>`, `charset`, `viewport`.
  - `<meta name="color-scheme" content="light dark">`.
  - `title` and `description`.
  - `canonical` as `BASE + 'tanitim/' + pageFile(lang)`.
  - 7 `hreflang` links plus `x-default` pointing to `en`.
  - `og:title`, `og:description`, `og:url`, and `og:image` as `BASE + 'icons/icon-512.png'`.
  - A JSON-LD `SoftwareApplication`: `name` Aigato, `applicationCategory` TravelApplication, `operatingSystem` Web, `offers` price 0 TRY, `inLanguage` the page language, no rating.
  - A JSON-LD `FAQPage` built from `faq.items`.
  - A CSP `<meta>`: `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'sha256-<hash of the inline script>'; base-uri 'none'; form-action 'none'`.
- Body: the sections in spec §7.4 order. Placeholders get their values from `fmtNum` and `fmtDate`. FAQ uses `<details>` and the first one is open. The cat is `<div class="kat">` holding `cat.svg`. Before Task 4 the inline script may be empty.

- [ ] **Step 1: Write the failing tests.** Run the build, read the 7 files, and assert:
  - Every file exists. `lang` is the page language. `dir` is `rtl` only for `ar`.
  - Each page has exactly 7 `hreflang` links plus one `x-default`, and its `canonical` equals its own URL.
  - The "Open Aigato" `href` values are `../` on `tr` and `../?lang=de` on `de`.
  - Every `src` and `href` that starts with `http` starts with `BASE`, except links inside `<a>`. There is no `<script src=`, no `<link rel="stylesheet"`, and no `@import`.
  - The CSP hash equals `sha256` (base64) of the inline script text.
  - Both JSON-LD blocks parse. `FAQPage.mainEntity.length === 5`.
  - The `en` page contains `71.94`, `47.92`, `230`, `35%`, `50 MB` and `13 Dec 2026`. The `tr` page contains `71,94`.
  - No page contains U+2014 or U+2013.
- [ ] **Step 2: Run** `node tools/showcase.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `pageFile`, `renderPage` and main. The CSS follows the approved mockups:
  - The hero shows the cat in front with a soft glow, the speech bubble, and pill buttons.
  - Cards have a 16 px radius.
  - The feature grid has 2 columns.
  - From `min-width: 900px` the page has two columns and the `.qr` block is visible. Below that `.qr` is hidden.
  - Use logical properties (`margin-inline-start`, `inset-inline-end`) so `ar` mirrors on its own.
- [ ] **Step 4: Run** `node tools/build-showcase.mjs && node tools/showcase.test.mjs`. Expected: `ok 7 pages`, then PASS.
- [ ] **Step 5: Look at the result.** Serve with `node tools/serve.mjs 8080`. Open `/tanitim/index.en.html` and `/tanitim/index.ar.html` at 390x844 and at 1280x800, in both light and dark mode. Compare with the approved drafts.
- [ ] **Step 6: Commit.** Message: `feat(tanitim): 7 dilde sayfa üretimi`.

### Task 4: Etkileşim ve hareket

**Files:**
- Modify: `tools/build-showcase.mjs` (the inline script and the reduced-motion CSS)
- Test: `tools/front.test.mjs`. Add a helper `openStatic(url)` that navigates and waits only for `document.readyState === "complete"`, because `open()` waits for the app's `window.DATA`.

**Interfaces:**
- The inline script (spec §8 "Görünüm ve hareket") does three things:
  - Adım sekmeleri are `role="tablist"`, and each step is a `role="tab"` button with `aria-selected` and `aria-controls`. Clicking a step swaps the image `src` and `alt` and the text.
  - The cat's class cycles through `['', 'talk', 'joy', 'purr', 'lick', 'sleep', 'stretch', 'look']` every 2600 ms.
  - Tapping the cat sets `talk` and shows the next `cat.lines` entry in the bubble, which has `aria-live="polite"`. Holding it for 600 ms sets `sleep`. Moving the pointer across it while pressed sets `purr`. These are the three tips the section shows, so they must also work on the page.
- The CSS gives every link and button a visible `:focus-visible` outline: `3px solid var(--primary)`.
- With `prefers-reduced-motion: reduce`, the script does not start the cycle and the CSS sets `animation: none` on `.kat *`.
- Without JS, step 1 and its image are in the HTML, steps 2 and 3 texts are in the HTML too, and every FAQ is readable.

- [ ] **Step 1: Write the failing tests** in `tools/front.test.mjs`:
  - `'tanıtım sayfası: adım 2 seçilince görsel ve metin değişir'`. Click the second `[role=tab]`. Assert it has `aria-selected="true"`, the image `src` ends with `step2.webp`, and the text equals `steps.items[1].text` from `en.json`.
  - `'tanıtım sayfası: kediye dokununca balon değişir'`. Click `.kat`. Assert the bubble text equals `cat.lines[1]`.
  - `'tanıtım sayfası: hareketi azalt açıkken kedi durur'`. Run `Emulation.setEmulatedMedia` with `prefers-reduced-motion: reduce`, reload, and read `.kat` `className` at 0 s and at 6 s. Assert both are equal.
  - `'tanıtım sayfası: JS kapalıyken metin okunur'`. Run `Emulation.setScriptExecutionDisabled` with `true` and reload. Assert `document.body.innerText` contains `hero.lead`, `steps.items[2].text` and `faq.items[4].q`, and that the step 1 image is loaded.
  - `'tanıtım sayfası: QR yalnızca geniş ekranda'`. At width 1280, `.qr` is visible. At width 390 it is `display: none`.
  - `'tanıtım sayfası: Arapça sağdan sola'`. On `index.ar.html`, the first `[role=tab]` has a larger `getBoundingClientRect().left` than the third.
- [ ] **Step 2: Run** `node tools/front.test.mjs`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the script and the CSS. Rebuild with `node tools/build-showcase.mjs`.
- [ ] **Step 4: Run** `node tools/front.test.mjs && node tools/showcase.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(tanitim): adım sekmeleri ve hareket eden kedi`.

### Task 5: Görseller

**Files:**
- Create: `tanitim/img/step1.webp`, `step2.webp`, `step3.webp`, `tanitim/img/qr.svg`
- Create: `tools/showcase-assets.md`. It records how the images were made, so they can be remade.
- Test: `tools/showcase.test.mjs`

- [ ] **Step 1: Write the failing test.** Each of the three `.webp` files exists and is at most `80 * 1024` bytes. `qr.svg` exists and contains no `<script`.
- [ ] **Step 2: Run** `node tools/showcase.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Take the screenshots.** Serve with `node tools/serve.mjs 8080` and open it at 390x844 with `?lang=en` in a fresh browser profile.
  - `step1`: the first-run welcome screen ("Meow, welcome!").
  - `step2`: Settings with the "Download map (50 MB)" card in view.
  - `step3`: a metro or tram route on the Getting around tab.

  Convert with `uv run --with pillow python -c ...` to WebP, 390 px wide. Lower the quality until each file is 80 KB or less.
- [ ] **Step 4: Make the QR code.** Run `uv run --with segno --with zxing-cpp --with pillow` to make `qr.svg` for `https://serdarabdyyevwork-hue.github.io/aigato/` with error level `m` and dark color `#10232A`. Read it back from a PNG render with zxing-cpp and assert the decoded text equals the URL, the same check `make_poster.py` does.
- [ ] **Step 5: Run** `node tools/showcase.test.mjs && node tools/front.test.mjs`. Expected: PASS.
- [ ] **Step 6: Commit.** Message: `feat(tanitim): ekran görüntüleri ve QR`.

### Task 6: Siteye bağlama ve CI

**Files:**
- Modify: `tools/build-pages.mjs`.
  - Add the 7 `tanitim/` URLs to `entries` with their `hreflang` alternates.
  - Add a footer link from each `yer/index*.html` to `../tanitim/<pageFile(lang)>`. Languages without a showcase page link to the `en` page.
  - The header comment must say to run `node tools/build-showcase.mjs` first.
- Modify: `.github/workflows/front-tests.yml`. After the existing step add `node tools/showcase.test.mjs`, then `node tools/build-showcase.mjs && git diff --exit-code tanitim`.
- Modify: `.github/workflows/lighthouse.yml`. Run the same 3-run loop for `https://serdarabdyyevwork-hue.github.io/aigato/tanitim/index.en.html` too.
- Modify: `README.md`. Add one line under the existing tool list: `node tools/build-showcase.mjs` builds the showcase page.
- Regenerate: `yer/`, `sitemap.xml`.

- [ ] **Step 1: Write the failing test** in `tools/showcase.test.mjs`. `sitemap.xml` contains all 7 `tanitim/` URLs. `yer/index.en.html` contains `href="../tanitim/index.en.html"`.
- [ ] **Step 2: Run** `node tools/showcase.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the changes listed under Files. Then run `node tools/build-showcase.mjs && node tools/build-pages.mjs`. The existing `onDisk` assertion in `build-pages.mjs` must pass.
- [ ] **Step 4: Run** `node tools/showcase.test.mjs && node tools/front.test.mjs && node tools/check-docs.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(tanitim): site haritası, yer sayfalarından link, CI`.

### Task 7: Son kontrol ve PR (DIŞA DÖNÜK: sahibin onayı gerekir)

- [ ] **Step 1: Run Lighthouse locally** with `npx -y lighthouse@12.8.2 http://127.0.0.1:8080/tanitim/index.en.html --form-factor=mobile --output=json --output-path=lh-tanitim.json --quiet --chrome-flags="--headless=new"` against `node tools/serve.mjs 8080`. Expected: performance, accessibility, best-practices and seo all 90 or above. Do not commit the JSON.
- [ ] **Step 2: Do one text pass** over all 7 languages against the humanizer rules and the facts. Every claim must match spec §7.4, Ek A and Ek B.
- [ ] **Step 3: Push** `feat/tanitim` and open a PR to `main`. In the body, link the spec and this plan. List the 7 page URLs. Say in the body that `index.html`, `app.js`, `cat.js` and `sw.js` did not change, so the `sw.js` CACHE stays as it is. Wait for CI. Merging is the owner's call.
