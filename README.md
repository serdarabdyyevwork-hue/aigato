# Aigato (deneme sürümü)

Telefona yüklenebilen bir web uygulaması (PWA). App Store veya Google Play gerekmez, komisyon yok.

**İçinde ne var**
- **Rotalar:** 9 hazır rota (Tarihi Yarımada, Galata–Beyoğlu, Kadıköy–Moda, Yeşil İstanbul, Boğaz kıyısı, Üsküdar–Kuzguncuk, Vapurla Boğaz ve balık, Anadolu kıyısı, Üsküdar tepeleri).
- **Harita:** 163 yer, iki yakada 24 ilçe, yalnızca harita dosyasının kapsadığı İstanbul alanında, ve pazarlar, kategori renkleriyle, Türkçe veya İngilizce yer isimleriyle. "Konumumu göster" düğmesi var. "Haritayı indir (50 MB)" düğmesiyle İstanbul haritası telefona kaydedilir ve **internetsiz çalışır**.
- **Dinlenme ve eğlence:** plajlar, tur ve kiralama, aktivite ve macera, yeme içme, sakin köşe kategorileri. Plajlarda su kalitesi Sağlık Bakanlığı'nın Yüzme Suyu Takip Sistemi'nden (yuzme.saglik.gov.tr), mavi bayrak TÜRÇEV'den (mavibayrak.org.tr) alınır; ikisi de her yaz değişir, yeni sezonda kontrol et. Yer ücretlerinde `"info": true` olan satırlar ücret değil bilgidir ("ücretsiz" filtresini etkilemez). Şile, Ağva, Silivri, Çatalca ve Arnavutköy kıyısı haritanın kapsadığı alanın dışında; oradan yer eklenmedi.
- **Fotoğraflar:** yer kartında 1–3 gerçek fotoğraf, yalnızca Wikimedia Commons'tan (serbest lisans). Her fotoğrafın altında çeken kişi ve lisans yazar, dokununca kaynak sayfası açılır. Sadece internet varken görünür. Fotoğraflar `data/photos.json` içinde; yenilemek için `node tools/build-photos.mjs` (yavaş çalışır, Wikimedia hız sınırı var). Yanlış fotoğraf çıkan yer için `tools/photos-overrides.json` dosyasına `"yer-id": "Q12345"` (doğru Wikidata kaydı), `{"files": ["Dosya adı.jpg"]}` veya fotoğrafsız bırakmak için `null` yaz, sonra `node tools/build-photos.mjs yer-id`.
- **Yol tarifi (uygulama içinde):** yer kartındaki "Yol tarifi" konumundan (veya seçtiğin bir yerden) oraya metro, tramvay, Marmaray, füniküler, otobüs, minibüs, dolmuş, vapur ve yürüme adımlarını gösterir, haritamızda çizer. Otobüs, minibüs, dolmuş ve vapur İBB Açık Veri'den gelir; süreleri tahminidir. Yürüme parçaları telefonda harita dosyasındaki sokaklardan hesaplanır (`walk.js`, konum gönderilmez). Google Haritalar yalnızca küçük bir yedek bağlantı.
- **Ulaşım:** iki yer seç, taksi ücreti İBB tarifesiyle hesaplanır. Araba yakıt masrafı da gösterilir.
- **Pazarlar:** hangi gün nerede pazar kuruluyor. Bugün kurulanlar en üstte.
- **Dil:** Türkçe ve İngilizce.
- **Eksik bilgi bildir:** kullanıcı yazar; bildirim telefonda sıraya girer, internet varken sunucuya (`POST /report`) gönderilir ve orada Cloudflare D1'de (`FEEDBACK`, `server/migrations/`) saklanır; cevap isteyen bir iletişim adresi ekleyebilir. Uygulama sahibi `yonetim.html` sayfasında `ADMIN_TOKEN` ile okur, "tamam" diye işaretler ve backlog satırı olarak kopyalar.
- **Cep sözlüğü:** 8 bölüm, 64 cümle (temel, ulaşım, yeme içme, alışveriş, konaklama, sağlık, acil, sayılar), arama kutusu, sesli okuma. İnternetsiz çalışır. Cümleler `data/istanbul.json` → `help.phraseGroups` içinde. Türkçe sesler `audio/tr/` içinde hazır kayıttır (yapay zekâ sesi, Supertonic 3, Open RAIL-M); cümle değişirse `node tools/build-audio.mjs` ile yeniden üretilir.
- **Diller:** Türkçe, İngilizce, Rusça, Almanca, Arapça (sağdan sola), Fransızca, İspanyolca. Üst çubuktaki 🌐 düğmesinden seçilir. TR ve EN metinleri `app.js` ve `data/istanbul.json` içinde; diğer diller `tools/i18n/<dil>.json` dosyalarında, `node tools/i18n.mjs build` ile `data/i18n/` içine derlenir. Yeni bir metin eklenince önce `node tools/i18n.mjs source`, sonra çevirileri ekleyip `build`. Pazar açıklamaları bu dillerde şimdilik İngilizce. Rusça ve Arapçada harita yazıları Latin harfli (İngilizce) kalır.
- **Mikrofon:** asistan, çeviri, cep sözlüğü araması ve istasyon kutularında 🎤 düğmesi (telefonun ses tanıma hizmeti; internet gerekir).
- **Asistan ve çevirmen:** üst çubuktaki konuşma balonu. Sunucunun adresi `app.js` içindeki `ASSIST_URL`; internet yoksa çeviride sözlükten benzer cümleleri gösterir. Sunucu kodu `server/` klasöründe (Cloudflare Workers; yapay zekâ Gemini ücretsiz katmanı, AEA, Birleşik Krallık ve İsviçre için Cloudflare Workers AI); kurulum adımları `server/KURULUM.md` içinde. Sunucu kullanım sayılarını da tutar (`/hit`, `/stats`): her telefon haftada bir `week` gönderir, `yonetim.html` haftalık aktif telefon sayısını gösterir. Yapay zekâ anahtarı **asla** uygulamada durmaz, yalnızca sunucuda saklanır.
- **Havalimanları:** `data/airports.json` (Havaist, Havabüs, İETT; firmaların sitelerinden 29.11.2026, elle güncellenir). M11 istasyonları `tools/build-rail.mjs` içindeki `fixM11` ile düzeltilir.
- **Rehber kedi:** haritada dolaşır. Destekleyen telefonda üç boyutludur (`cat3d.js`, WebGL2; gövdeleri ve hareketleri Blender ile `tools/cat3d/` üretir), desteklemeyen telefonda çizim olarak kalır. Dokun: konuşma penceresi açılır ve mikrofon dinler; soru yalnızca Gönder'e basınca gider. Basılı tut: uyur. Okşa: mırlar. "Beni … götür" denince yapay zekâya gerek kalmadan (`wantsPlace`) tam konumdan yol bulunur, plana eklenir, haritada çizilir (`guideTo`); yürüyüşler telefonda harita dosyasındaki sokaklardan hesaplanır (`walk.js`, konum gönderilmez). Yer adları her dilde `names.js` ile tanınır (`data/names.json`, `node tools/build-names.mjs`, OpenStreetMap). "Düz ve rahat" yol, NASA SRTM yüksekliği (`data/elev.bin`, `node tools/build-elev.mjs`) ve İBB'nin yürüyen merdiven/asansör sayılarıyla (`data/rail-access.json`, `node tools/build-access.mjs`) seçilir. Yol boyunca sunucunun `/story` ucundan gelen kısa anlatımlar okunur (yer ve dil başına bir kez üretilir, KV'de saklanır). Kendi cümleleri `data/cat.json` içinde, kayıtları `audio/cat/` içinde (`node tools/build-cat-audio.mjs`). Altı kedinin her birinin kendi ses tonu (`cat.js`, `TEMPER`) ve beş cümlesi var (`hello_van`, `talk1_van` gibi); seçili kedi `/tts` ve `/chat` isteğine `breed` olarak eklenir, sunucu yalnızca üslubu değiştirir. Serbest cevaplar asistan sunucusundan gelir. Ses paketi indirildiyse (123 MB, `voice/`, `voice-worker.js`, `node tools/build-voice-pack.mjs`) cihazda seslendirilir; yoksa sunucu sesi, o da yoksa telefonun sesi. Ses modeli Supertonic 3, Open RAIL-M (`voice/LICENSE`).
- **Güvenlik:** en yakın turizm polisi, polis, jandarma, hastane, eczane, tuvalet (`data/safety.json`, `node tools/build-safety.mjs` haritadan üretir). **Daha fazla bilgi:** web sitesi ve Vikipedi (`data/info.json`, `node tools/build-info.mjs`).
- **İnternetsiz:** rotalar, ücretler ve pazarlar ilk açılıştan sonra internetsiz çalışır. Harita, "Haritayı indir" düğmesine bir kez basıldıktan sonra internetsiz çalışır.

## Bilgisayarında çalıştırmak

Bu klasörün içinde şunu çalıştır (Node.js gerekir, başka paket gerekmez):

```powershell
node tools/serve.mjs 8080
```

Sonra tarayıcıda `http://localhost:8080` adresini aç. Telefon görünümü için tarayıcının geliştirici araçlarında telefon modunu seç.

Python'un `http.server` komutunu kullanma. Harita dosyası parça parça okunur ve o sunucu bunu desteklemez.

## Bilgileri güncellemek

Uygulamanın kodu değişmeden, **sadece `data/istanbul.json` dosyası** düzenlenir. Uygulama internete bağlanınca yeni bilgiyi kendisi alır.

| Ne değişti? | Nereyi düzenle |
| --- | --- |
| Taksi tarifesi | `fares.taxi` → `start`, `perKm`, `perHourWait`, `min`, `checked` (kontrol tarihi) |
| Müze ücreti | İlgili yerin `fees` listesi. Resmî kaynaktan doğruladıysan `"verified": true` yap, sarı uyarı kalkar. |
| Yeni yer | `places` listesine ekle: `id`, `cat`, `district`, `lat`, `lng`, `name`, `note`, `fees` |
| Pazar günü | `markets` → `day` (0 = Pazar, 1 = Pazartesi … 6 = Cumartesi; bilinmiyorsa `null`) |
| Kontrol tarihi | En üstteki `updated` (YYYY-MM-DD) |

**Kirazlı pazarı örneği.** Pazarın perşembe kurulduğunu öğrendiysen `markets` içinde `"id": "kirazli"` satırını bul ve şunları yap:
- `"day": null` yerine `"day": 4` yaz.
- Konumu ekle: `"lat"` ve `"lng"`.
- Ne satıldığını `sells` alanına yaz.
- Kendin gördüysen `"verified": true` yap.

`index.html` veya `app.js` dosyasını değiştirirsen `sw.js` içindeki `CACHE = 'rota-vN'` değerindeki sayıyı bir artır. Böylece telefonlar yeni sürümü alır. Kullanıcının indirdiği harita bu sırada silinmez, ayrı bir yerde (`rota-map-v1`) durur.

## Metro verisini güncellemek (yılda bir yeterli)

**Ulaşım** sekmesindeki "hangi hat, hangi yön" bölümü ve haritadaki renkli hatlar `data/rail.json` dosyasından gelir. Durak sırası, hat rengi ve çalışma saatleri Metro İstanbul'dan, hat çizgileri ve diğer istasyonlar İBB Açık Veri'den alınır. Marmaray, M11, F2 ve Sirkeci–Kazlıçeşme Metro İstanbul listesinde yok: durak sıraları istasyon konumlarından hesaplanır ve uygulamada bu not gösterilir.

1. Bir klasöre şu dört dosyayı indir:
   - `hatlar.geojson`: data.ibb.gov.tr → "Raylı Sistem Hatları Vektör Verisi"
   - `istasyon.geojson`: data.ibb.gov.tr → "Raylı Sistem İstasyon Noktaları Verisi"
   - `GetStations.json`: https://api.ibb.gov.tr/MetroIstanbul/api/MetroMobile/V2/GetStations
   - `GetLines.json`: https://api.ibb.gov.tr/MetroIstanbul/api/MetroMobile/V2/GetLines
2. Çalıştır:

```powershell
node tools/build-rail.mjs <klasörün yolu>
```

Bu komut `data/rail.json` dosyasını ve `data/istanbul.json` içindeki `metro` bölümünü (Gezi modunun durak tahmini ve asistan bunu kullanır) yeniler. Sonra `sw.js` içindeki `CACHE` değerini bir artır.

## Otobüs, minibüs ve dolmuş verisini güncellemek (birkaç ayda bir)

**Otomatik:** Bu bilgisayarda Windows Görev Zamanlayıcı her gece `tools/nightly-data.ps1` dosyasını çalıştırır. İBB'de yeni veri varsa otobüs, minibüs, dolmuş ve vapur verisini yeniden üretir, kontrol eder (`tools/auto-data.mjs`) ve kendisi yayınlar. Kontrol geçmezse eski veri kalır ve GitHub'da bir uyarı (issue) açılır. GitHub'ın kendi sunucuları bunu yapamaz: İBB yurtdışından gelen bağlantılara cevap vermiyor. Aşağıdaki elle yapılan yol hâlâ çalışır.

İBB Açık Veri'den (data.ibb.gov.tr) alınır; lisans kaynak göstermeyi ister, uygulamada yazar. Bir klasöre indir ve şu adlarla kaydet: `routes.csv`, `trips.csv`, `stops.csv`, `stop_times.txt` (zip içinden; "IETT GTFS Data"), `iett_lines.geojson` ("İETT Hat Güzergahları Verisi"), `minibus_lines.geojson`, `minibus_stops.geojson`, `dolmus_lines.geojson`, `dolmus_stops.geojson`. Sonra `tools/build-transit.mjs` içindeki `BUS_DATE` ve `MINI_DATE` tarihlerini değiştir ve çalıştır:

```powershell
node tools/build-transit.mjs <klasörün yolu>
```

Dosyalarda gerçek yolculuk süresi yoktur (varış saatleri her hatta aynı hızla hesaplanmış); uygulama kendi tahminini gösterir. `sw.js` içindeki `CACHE` değerini bir artır.

## Haritayı güncellemek (ayda bir yeterli)

Harita OpenStreetMap'ten Protomaps'in günlük derlemesi kesilerek yapıldı. Şu anki harita **28.11.2026** tarihli. Kapsadığı alan: boylam 28,55–29,35, enlem 40,85–41,31 (İstanbul Havalimanı dahil). Bu alan Kirazlı'dan Büyükada'ya ve Belgrad Ormanı'na kadar uzanıyor, Silivri ve Şile dışarıda kalıyor. Dosya 50 MB.

1. Protomaps'in resmî aracı `pmtiles.exe`'yi edin: [github.com/protomaps/go-pmtiles/releases](https://github.com/protomaps/go-pmtiles/releases) adresinden `Windows_x86_64.zip` dosyası. Sayfada yazan sha256 değeriyle kontrol et.
2. Yeni haritayı kes. Tarihi o günün tarihiyle değiştir:

```powershell
pmtiles.exe extract https://build.protomaps.com/20261224.pmtiles maps/istanbul.pmtiles --bbox=28.55,40.85,29.35,41.31 --maxzoom=15
```

3. `sw.js` içindeki `MAP_CACHE = 'rota-map-v1'` değerini ve `app.js` içindeki aynı değeri `rota-map-v2` yap. Böylece kullanıcılar yeni haritayı indirir.

Daha küçük bir dosya istersen `--maxzoom=14` kullan (yaklaşık 24 MB). Sokak isimleri yine görünür ama küçük sokaklar biraz daha az ayrıntılı olur.

## Ücretsiz yayınlamak (internete koymak)

İnternetsiz çalışma ve "telefona yükle" özelliği yalnızca **https** adreste çalışır. Ücretsiz seçenekler:
- **Cloudflare Pages** veya **Netlify**: hesap aç, klasörü sürükle bırak, sana `https://...` bir adres verir. Cloudflare Pages 25 MiB'den büyük dosyayı kabul etmez: önce `node tools/cf-dist.mjs` çalıştır ve `dist/` klasörünü yükle. Bu komut sunucu kodunu, araçları ve 25 MiB'den büyük dosyaları (harita, ses modeli) dışarıda bırakır; uygulama onları GitHub Pages'ten yükler (`app.js` içindeki `HEAVY_BASE`). Bu depoda `main`'e her gönderimde `.github/workflows/cloudflare-pages.yml` bunu kendisi yapar (`aigato.pages.dev`).
- **GitHub Pages**: klasörü bir GitHub deposuna koy ve Pages'i aç.

Kendi alan adını (örneğin `aigato.app`) sonra bağlarsın. Yılda birkaç yüz TL tutar.

## Henüz yapılmayanlar (sıradaki adımlar)

1. ~~İnternetsiz harita~~ Tamamlandı (25.11.2026).
2. **Toplu taşıma ücretleri.** İstanbulkart tarifesi resmî kaynaktan eklenecek.
3. **Sarı işaretli fiyatlar.** Topkapı, Yerebatan, Galata Kulesi ve diğerleri resmî sitelerden (muze.gov.tr vb.) doğrulanacak.
4. **Daha fazla yer ve pazar.** İBB Açık Veri Portalı'ndan ve belediyelere yapılacak bilgi edinme başvurularıyla eklenecek.
5. ~~Bildirimlerin sunucuya gitmesi~~ Tamamlandı: bildirimler Cloudflare Worker'a gider, D1'de saklanır (KV yazma hakkı harcamaz), `yonetim.html` sayfasında sayfa sayfa okunur.
6. **Ücretli şehir paketi.** Deneme döneminden sonra iyzico veya PayTR ile ödeme, KVKK ve mesafeli satış metinleri.
7. **Etkinlikler ve festivaller.** Belediye ve kültür merkezlerinin duyurularından haftalık güncelleme.

## Dosyalar

| Dosya | Ne işe yarar |
| --- | --- |
| `index.html` | Sayfa ve görünüm |
| `app.js` | Uygulamanın çalışması (rotalar, harita, hesaplama, pazarlar) |
| `data/istanbul.json` | **Tüm şehir bilgisi.** Güncellemeler burada yapılır. |
| `data/cat3d/` | Üç boyutlu kedinin gövdeleri ve hareketleri. Yeniden üretmek için (Blender 5.3): `blender -b --factory-startup --python tools/cat3d/export.py -- moves sarman van siyam iran british` |
| `data/pictures/` | Açılıştaki Boğaz resmi ve vapuru, 10 rozetin resimleri. Yeniden üretmek için (Blender 5.3): `blender -b --factory-startup --python tools/pictures/build.py` |
| `sw.js` | İnternetsiz çalışma (önbellek) |
| `manifest.webmanifest` | Telefona yükleme ayarları (ad, renk, ikon) |
| `icons/` | Uygulama ikonları. `node tools/make-icons.mjs` ile yeniden üretilir. |
| `maps/istanbul.pmtiles` | İstanbul haritası (50 MB). Kullanıcı "Haritayı indir" düğmesine basınca telefona kaydedilir. |
| `maps/fonts/`, `maps/sprites/` | Haritadaki yazıların yazı tipleri ve ikonlar. Uygulamayla birlikte internetsiz çalışır. |
| `tools/serve.mjs` | Bilgisayarda test için küçük sunucu |
| `tools/front.test.mjs` | Ön yüz testleri: gerçek Chrome'da tanıtım, rotalar, taksi fiyatı, diller (`node tools/front.test.mjs`) |

Harita verisi: © OpenStreetMap katkıcıları (ODbL), Protomaps. Kaynak gösterimi zorunludur ve haritanın köşesinde yer alır.

## Arama sayfaları ve veri kontrolü

- `node tools/build-pages.mjs`: her yer için `yer/<id>.html` (Türkçe) ve `yer/<id>.en.html` (İngilizce) sayfası, `yer/index.html` ve `sitemap.xml` üretir. `data/istanbul.json` her değiştiğinde tekrar çalıştır. `sitemap.xml` adresini bir kez Google Search Console'a gönder.
- `node tools/build-showcase.mjs`: tanıtım sayfasını (`tanitim/`, 7 dil) üretir. `build-pages.mjs` bu sayfaları site haritasına ekler, bu yüzden önce bunu çalıştır.
- `node tools/check-data.mjs`: bozuk kaynak linklerini ve 120 günden eski fiyat kontrollerini listeler. GitHub Actions bunu her pazartesi çalıştırır (`.github/workflows/data-check.yml`) ve sorun varsa "Haftalık veri kontrolü" kaydına (issue) yazar.

## Vapur verisi

İBB Açık Veri, "Public Transport GTFS Data" setinden `routes.csv`, `trips.csv`, `stops.csv`, `stop_times.csv` dosyalarını bir klasöre indir, sonra:

```
node tools/build-ferry.mjs <klasör>
```

`data/ferry.json` (iskeleler ve hatlar) üretilir. Açık verideki sefer sayıları kaba olduğu için uygulama bekleme süresini 15 dakika sayar ve günde 3 seferden az olan iskele çiftlerini önermez.
