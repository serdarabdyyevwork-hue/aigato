# Depo adı aigato: uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sitenin adresini `serdarabdyyevwork-hue.github.io/istanbul-rota/` yerine `serdarabdyyevwork-hue.github.io/aigato/` yapmak. Eski linklerin hiçbiri kırılmayacak, kullanıcının verisi ve indirdiği harita kaybolmayacak.

**Architecture:** İki kısım var. Hazırlıkta kod yeni adrese çevrilir, indirilmiş harita eski önbellek anahtarından yenisine taşınır ve ayrı bir klasörde eski adres için yönlendirme sitesi üretilir. Geçişte depo yeniden adlandırılır, hazırlık birleştirilir, yönlendirme sitesi eski adla yeni bir depoda yayınlanır ve eski adı kullanan her yer güncellenir.

**Tech Stack:** Paketsiz Node 22 betikleri, `gh` CLI, GitHub Pages, Cloudflare Worker (`wrangler`), RemoteTrigger.

**Spec:** `docs/superpowers/specs/2026-12-19-depo-adi-aigato-design.md`

## Global Constraints

- Eski taban: `https://serdarabdyyevwork-hue.github.io/istanbul-rota/`. Yeni taban: `https://serdarabdyyevwork-hue.github.io/aigato/`.
- Değişmeyenler: sunucu adresi `istanbul-rota-asistan.istanbul-rota.workers.dev`, takvim kimliği `@istanbul-rota`, `server/package.json` içindeki paket adı, yerel klasör `C:\Users\User\istanbul-rota`. Eski onay dosyaları da değişmez (`aigato-hq/company/approvals/*`).
- Ek paket kurulmaz.
- `index.html` ya da `app.js` değişirse `sw.js` içindeki CACHE sürümü artırılır. Şu anki değer `rota-v116`, yenisi `rota-v117`. Harita önbelleği `rota-map-v1` olarak kalır.
- Görev 4 ile 6 dışa dönüktür. Sahibin o anda "başla" demesi gerekir. Geçiş sakin bir saatte, tek seferde yapılır.
- `wrangler deploy` komutunu sahip çalıştırır. Sahip açıkça izin verirse ben de çalıştırabilirim.
- Commit e-postası GitHub noreply adresidir.

## Review Focus

1. **Parametreli eski linkler** (`?src=qr-...`, `?rota=...&lang=ru`, `#ayarlar`). Yeni adrese aynı parametrelerle gitmeli. Test: Görev 3, `target()` öz-denetimi.
2. **Listede olmayan eski adres** (`/istanbul-rota/maps/istanbul.pmtiles`, yazım hatalı bir yol). `404.html` bu adresi yeni sitedeki aynı yola göndermeli. Test: Görev 3.
3. **Bozuk ya da eksik inmiş eski harita kaydı.** Taşınmamalı ve indirme yeniden önerilmeli. Mevcut `mapComplete` kontrolü taşınan kayıt için de çalışmalı. Test: Görev 2.
4. **`aigato.pages.dev` adresinden açılan uygulama.** Bu adreste `HEAVY_BASE` yeni GitHub adresini göstermeli. Test: Görev 1, adres taraması.
5. **Uygulamayı daha önce açmış kullanıcılar.** Eski service worker ve önbellek yüzünden yeni adresi kaçırmamalı: `rota-v117` önbelleği yeni dosyaları almalı. Test: Görev 1, `front.test.mjs` tamamen geçmeli.

---

### Task 1: Adresleri yeni tabana çevir

**Files:**
- Modify:
  - `index.html` (satır 10, 12, 15, 16: canonical, `og:url`, `og:image`, JSON-LD `url`)
  - `app.js:1287` (`HEAVY_BASE`)
  - `cat.js:580` (paylaşım metni, `serdarabdyyevwork-hue.github.io/aigato`)
  - `tools/build-pages.mjs:12` (`BASE`)
  - `.github/workflows/lighthouse.yml:18`
  - `server/wrangler.toml:24` (`DATA_URL`)
  - `server/src/worker.js:143` (`sub`)
  - `server/KURULUM.md:20` (`cd aigato\server`)
  - `sw.js:3` (`rota-v117`)
- Regenerate: `yer/*.html`, `sitemap.xml` (`node tools/build-pages.mjs`)
- Before this task: create branch `chore/aigato-adi` from `main`. Commit the two specs and the two plans in `docs/superpowers/` first (`docs: aigato adı ve tanıtım sayfası tasarım ve planları`). Delete the empty `feat/tanitim` branch.

**Interfaces:**
- Produces: yeni taban, yukarıdaki dosyalarda sabit olarak.

- [ ] **Step 1: Write the failing check.** Run: `git grep -n "github.io/istanbul-rota" -- . ":!docs"`. Expected: matches in the files above (this is the failing state).
- [ ] **Step 2: Apply the replacements listed under Files.** Then run `node tools/build-pages.mjs`. Expected: no assertion error, `yer/` and `sitemap.xml` rewritten.
- [ ] **Step 3: Re-run the check.** Run: `git grep -n "github.io/istanbul-rota" -- . ":!docs"`. Expected: no output.
- [ ] **Step 4: Run the suites.** Run `node tools/front.test.mjs`. Then run `node test.mjs` in `server/`. Then run `node tools/check-docs.mjs`. Expected: all pass.
- [ ] **Step 5: Commit.** Message: `chore: site adresi github.io/aigato`.

### Task 2: İndirilmiş haritayı yeni anahtara taşı

**Files:**
- Modify: `app.js` (`loadSavedMap`, satır 1312-1329)
- Test: `tools/front.test.mjs`

**Interfaces:**
- Produces: `function findOldMap(cache: Cache): Promise<Request|null>`. `MAP_CACHE` içinde URL'si `/maps/istanbul.pmtiles` ile biten ve `absUrl(MAP_URL)` olmayan ilk kaydı döndürür.

- [ ] **Step 1: Write the failing test** in `tools/front.test.mjs`:

```js
test('harita: eski adresteki kayıt yeni adrese taşınır', async () => {
  await js(`(async () => {
    const c = await caches.open('rota-map-v1');
    const res = await fetch('maps/istanbul.pmtiles');
    await c.delete(new URL('maps/istanbul.pmtiles', location.href).href);
    await c.put(location.origin + '/istanbul-rota/maps/istanbul.pmtiles', res);
  })()`);
  await open(BASE);
  await until('mapFile !== null');
  const keys = await js(`caches.open('rota-map-v1').then(c => c.keys()).then(k => k.map(r => new URL(r.url).pathname))`);
  assert.deepEqual(keys, ['/maps/istanbul.pmtiles']);
});
```

  Add a second test, `'harita: bozuk eski kayıt taşınmaz'`. It puts `new Response(new Blob(['x']))` under the old key. After `open(BASE)` it asserts that `mapFile === null` and that the cache has no keys left.
- [ ] **Step 2: Run** `node tools/front.test.mjs`. Expected: both new tests FAIL. The first one times out on `mapFile !== null`.
- [ ] **Step 3: Implement.** Add `findOldMap(cache)` in `app.js`. In `loadSavedMap`, call it when the exact match is empty. If it finds an old entry, read the blob and run the existing `mapComplete` check on it. If the check passes, `put` the blob under `absUrl(MAP_URL)`. Delete the old entry in both cases.
- [ ] **Step 4: Run** `node tools/front.test.mjs`. Expected: all tests PASS.
- [ ] **Step 5: Commit.** Message: `fix: eski adreste indirilmiş harita yeni adrese taşınır`.

### Task 3: Yönlendirme sitesini üret (yerel, yayınlanmaz)

**Files:**
- Create: `C:\Users\User\aigato-redirect\make.mjs`, `README.md`, `.nojekyll`
- Generated: `C:\Users\User\aigato-redirect\` holds one stub per HTML path, plus `404.html` and `google2ea1209c3f6fbd93.html` (a byte-for-byte copy)

**Interfaces:**
- Consumes: the HTML file list of the aigato repo, from `git -C C:\Users\User\istanbul-rota ls-files "*.html"` run after Task 1. That gives 1362 files today. `google2ea1209c3f6fbd93.html` is excluded from the stubs and copied as-is.
- Produces: `function target(loc: {pathname, search, hash}): string`. It turns `/istanbul-rota/<rest>` into `https://serdarabdyyevwork-hue.github.io/aigato/<rest>` and keeps `search` and `hash`. The script is inlined unchanged in every stub and in `404.html`.

- [ ] **Step 1: Write the self-checks** at the end of `make.mjs` (`assert`):
  - `target({pathname:'/istanbul-rota/', search:'?src=qr-galata', hash:''})` returns `'https://serdarabdyyevwork-hue.github.io/aigato/?src=qr-galata'`.
  - `target({pathname:'/istanbul-rota/yer/topkapi.en.html', search:'', hash:'#x'})` returns `'https://serdarabdyyevwork-hue.github.io/aigato/yer/topkapi.en.html#x'`.
  - `target({pathname:'/istanbul-rota/maps/istanbul.pmtiles', search:'', hash:''})` returns `'https://serdarabdyyevwork-hue.github.io/aigato/maps/istanbul.pmtiles'`.
  - `target({pathname:'/istanbul-rota', search:'?rota=r1&lang=ru', hash:'#ayarlar'})` returns `'https://serdarabdyyevwork-hue.github.io/aigato/?rota=r1&lang=ru#ayarlar'`.
  - The stub count is 1361. Each stub contains `<link rel="canonical" href="<new url of that path>">` and `<meta http-equiv="refresh" content="0;url=<new url>">`. `404.html` exists.
  - The verification file is byte-identical to the source.
- [ ] **Step 2: Run** `node make.mjs` before writing the generator. Expected: FAIL.
- [ ] **Step 3: Implement the generator.** Stub layout: `<!doctype html>`, `<meta charset="utf-8">`, `<title>Aigato</title>`, the inline script calling `location.replace(target(location))`, then canonical and meta refresh, and a body with one `<a>` link to the new URL. The script comes first so the query string is kept.
- [ ] **Step 4: Run** `node make.mjs`. Expected: `ok 1361 stubs + 404.html`.
- [ ] **Step 5: Commit** in a new local repo: `git init`, then `git commit -m "Aigato'nun eski adresinden yeni adrese yönlendirme"`. Nothing is pushed yet.

### Task 4: Geçiş (DIŞA DÖNÜK: sahibin "başla" demesi gerekir)

**Before you start:** open the PR for `chore/aigato-adi` against `main` on `istanbul-rota`. CI must be green and the owner must approve the PR.

- [ ] **Step 1: Write the check script** `C:\Users\User\aigato-redirect\check-live.mjs`. It calls `fetch` with `redirect: 'manual'` and asserts:
  - `https://serdarabdyyevwork-hue.github.io/aigato/` returns 200 and its HTML contains `<title>Aigato`.
  - `https://serdarabdyyevwork-hue.github.io/istanbul-rota/` returns 200 and the body contains `github.io/aigato/` in the canonical link.
  - `https://serdarabdyyevwork-hue.github.io/istanbul-rota/yer/topkapi.en.html` returns 200 and its canonical is `.../aigato/yer/topkapi.en.html`.
  - `https://serdarabdyyevwork-hue.github.io/istanbul-rota/yok/boyle` returns 404 and the body contains `location.replace`.
- [ ] **Step 2: Run it now.** Expected: FAIL on the first assertion, because `/aigato/` does not exist yet.
- [ ] **Step 3: Rename the repository.** Run `gh repo rename aigato -R serdarabdyyevwork-hue/istanbul-rota --yes`. Then run `git -C C:\Users\User\istanbul-rota remote set-url origin https://github.com/serdarabdyyevwork-hue/aigato.git`.
- [ ] **Step 4: Merge the PR.** Run `gh pr merge <no> -R serdarabdyyevwork-hue/aigato --squash`. Wait for the Pages build: `gh run watch` on the `pages-build-deployment` run.
- [ ] **Step 5: Publish the redirect site.** Run `gh repo create serdarabdyyevwork-hue/istanbul-rota --public --source C:\Users\User\aigato-redirect --push`. Then run `gh api -X POST repos/serdarabdyyevwork-hue/istanbul-rota/pages -f "source[branch]=main" -f "source[path]=/"`. Wait for that Pages build.
- [ ] **Step 6: Run** `node check-live.mjs`. Expected: all assertions pass. Then open these in the browser and confirm the final address and the open screen:
  - an old poster link with `?src=qr-galata`,
  - an old `?rota=` link,
  - a fresh install of the app at `/aigato/`, where a map downloaded before Task 2 must not ask to download again.
  - an app installed on the home screen from the old address: open it once online, then turn on airplane mode and open it again. It must open the app at `/aigato/` with its map and voice pack.
- [ ] **Step 7: Push** the redirect repo commit, which includes `check-live.mjs`.

### Task 5: Eski adı kullanan yerleri güncelle

**Files:**
- Modify: `C:\Users\User\aigato-hq\.claude\agents\performance-anomaly.md`. Also change any `istanbul-rota` site or repo reference in `company/*.md` outside `company/approvals/`.
- Remote: the 08:00 cloud scheduled task `trig_017oL39Emuhv7tnrBeQzWZGi`.

- [ ] **Step 1: Check.** Run `git -C C:\Users\User\aigato-hq grep -n "istanbul-rota" -- . ":!company/approvals" ":!company/work" ":!company/reports"`. Expected: matches.
- [ ] **Step 2: Replace them** so the repo is `serdarabdyyevwork-hue/aigato` and the site is the new base. Re-run Step 1. Expected: no output. Commit and push the HQ repo: `chore: ürün deposu artık aigato`.
- [ ] **Step 3: Update the scheduled task.** `RemoteTrigger get` the task. In `job_config.ccr.session_context.sources`, replace the `istanbul-rota` URL with `https://github.com/serdarabdyyevwork-hue/aigato`. In the `events[0].data.message.content` prompt, replace both `istanbul-rota` mentions with `aigato`. Then run `RemoteTrigger update` with the whole edited `job_config`. Read the task back and confirm `sources` and the prompt changed.
- [ ] **Step 4: Look into today's failed run.** It ended with an access-denied failure on 2026-12-19. Run `RemoteTrigger list_runs`, then `get_run_log` on run `cse_01QZZiVhS4zRX7uaW96pFb9u`. Report the cause to the owner. If the cause is a fix the owner has to make, such as GitHub app access to the renamed repo, give them the exact steps. Do not run the task again without the owner's OK.

### Task 6: Sunucu ve Search Console (SAHİP)

- [ ] **Step 1: Redeploy the worker** in `server/` with `npx wrangler deploy`. The owner runs it, or I run it if the owner says so. Expected: the output lists `DATA_URL` with the new base.
- [ ] **Step 2: Check the assistant uses city data.** In the app, ask the cat "Topkapı Sarayı salı açık mı?". Expected: the answer names Topkapı's closed day as it appears in `data/istanbul.json`.
- [ ] **Step 3: Owner, in Search Console.** Add the URL-prefix property `https://serdarabdyyevwork-hue.github.io/aigato/`. Verification uses the same file. Then submit `sitemap.xml`. Leave the old property as it is.
