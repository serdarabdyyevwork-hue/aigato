# Aigato tanıtım sayfası (vitrin): tasarım

Tarih: 2026-12-19. Durum: taslak, sahibin onayını bekliyor.
Dal: `feat/tanitim`. Yayın yalnızca sahibin onayladığı PR ile olur.
Önce depo adı `aigato` olur (`2026-12-19-depo-adi-aigato-design.md`). Bu belgedeki bütün adresler yeni adrestir: `https://serdarabdyyevwork-hue.github.io/aigato/`. Tanıtım sayfası `.../aigato/tanitim/` adresinde açılır.

## 1. Amaç ve neden

Sahip, Aigato için bir web sitesi istedi: modern, ilgi çekici ve profesyonel, ama sade. Sitede yalnızca harita olmamalı, kısa bir kullanım eğitimi de olmalı. Sektördeki benzer sitelerde bulunan temel bölümler de yer almalı.

Sayfanın okuru İstanbul'a gelen ya da İstanbul'da olan yabancı turist. Sayfa bir vitrin: turist uygulamayı açmadan önce ne olduğunu, nasıl kullanılacağını ve neden güvenebileceğini görür. İlk 5 saniyede verilecek tek mesaj şu: "İstanbul'da güvenli gezi rehberin."

Şu an uygulamanın ne olduğunu anlatan bir sayfa yok. Bütün linkler doğrudan uygulamayı açıyor.

Turist bu sayfaya şu yollardan gelir:
- Google araması.
- `yer/` açılış sayfalarındaki link.
- Bundan sonra yapılacak sosyal medya paylaşımları ve yeni afişler. Bunlar uygulamanın adresi yerine tanıtım sayfasının adresini kullanır.

Basılmış afişlerin QR kodları değiştirilemez. Bu yüzden onlar ve daha önce paylaşılmış `?src=` linkleri uygulamayı açmaya devam eder (benim kararım).

## 2. Hedefler

1. Turist ilk ekranda Aigato'nun ne olduğunu ve "Open Aigato" düğmesini görür.
2. Turist 1 dakikada uygulamayı açmayı, ana ekrana eklemeyi ve haritayı indirmeyi öğrenir.
3. Sayfa 7 dilde vardır (tr, en, ru, de, ar, fr, es) ve her dil Google'da ayrı bulunur.
4. Sayfadaki her iddianın uygulamada ya da veride bir karşılığı vardır.
5. Mobil Lighthouse puanı 4 kategoride de 90 ve üstüdür (şirket hedefi G1).

## 3. Hedef olmayanlar

- Kedi türleri, kişilikler, ses tonu seçimi ve yeni hareketler (uyuma, yuvarlanma, yedikçe şişmanlama). Bunlar ayrı bir proje. Sayfada kedi bölümü var, türler daha sonra oraya eklenir.
- Uygulamanın kendisinde değişiklik. `index.html`, `app.js`, `cat.js` ve `sw.js` değişmez, bu yüzden `sw.js` içindeki CACHE sürümü de değişmez.
- Ücretli alan adı, analitik, çerez, iletişim formu, bülten.
- Otel ve iş ortağı bölümü (backlog T10).
- Fiyat tablosu. Şu an her şey ücretsiz (`PAYWALL = false`).
- Uygulama dilleri dışında yeni bir dil.

## 4. Kaçınılacaklar

Teknik olarak çalışsa bile aşağıdakiler işi başarısız sayar:

- Sahte yorum, uydurma kullanıcı sayısı, puan ya da "en iyi" iddiası.
- Taksi ücretini kesin fiyat gibi göstermek. Her yerde "tahmin" denir ve kesin fiyatı taksimetrenin gösterdiği yazılır.
- Uygulamada olmayan bir özelliği anlatmak.
- Başka sitelere istek: yazı tipi, CDN, izleme kodu, gömülü video. Sayfa yalnızca kendi dosyalarını yükler.
- Uygulamayı bozmak: kurulu PWA, QR linkleri ve `?rota=`, `?yer=`, `?lang=` linkleri olduğu gibi çalışmaya devam eder.
- Yapay zekâ yazısı izleri. Uzun tire (— ve –) kullanılmaz, kalıp kelimeler kullanılmaz. Anket ve SSS'de uyguladığımız kurallar burada da geçerli.

## 5. Kısıtlar

- Bütçe 0. Yayın mevcut iki yoldan olur: GitHub Pages ve `.github/workflows/cloudflare-pages.yml`.
- Ek paket yok. Projedeki tüm araçlar paketsiz Node 22 ile çalışıyor, bu iş de öyle olacak.
- Arapça sayfa `dir="rtl"` olur ve düzen sağdan sola doğru görünür.
- Şirket kuralı yerel oturumda ürün işi yapılmasını yasaklıyor. Sahip siteyi bu oturumda istediği için bu iş bir istisnadır. Çalışma `feat/tanitim` dalında yapılır. Birleştirme ve yayın kararı sahibindir.

## 6. Yollar

- **A. Her dil için ayrı sayfa, üretim aracıyla (seçildi).** Yeni bir araç sayfaları üretir, yer sayfalarını üreten `tools/build-pages.mjs` ile aynı yöntem kullanılır. Her dil ayrı bir HTML dosyası olur ve Google her birini ayrı görür. Kedi ve taksi tarifesi her üretimde kaynaktan okunur, bu yüzden uygulamadan kopmaz. Eksisi, B'den biraz daha uzun sürmesi.
- **B. Tek sayfa, dili içinden değişen.** Daha hızlı kurulur. Ama Google çoğunlukla tek dili görür ve sayfa açılırken bir an yanlış dilde görünebilir. Seçilmedi.
- **C. Ayrı depo ve ayrı alan adı.** Alan adı parası gerektirir, bakımı iki katına çıkarır ve bilgiler uygulamadan kopar. Seçilmedi.

Sahip A'yı seçti.

## 7. Sahibin verdiği kararlar

Bu kararlar taslaklar üzerinden verildi. Taslaklar yalnızca tasarım oturumunda vardı. Taslaklardaki İngilizce metnin tamamı bu belgenin sonunda, Ek A'da.

1. **İlk ekran "kedi önde" olacak.** Ortada büyük Aigato kedisi ve konuşma balonu durur ("Hi! I'll keep you safe in Istanbul."). Altında başlık "Your safe guide to Istanbul." yer alır, "safe guide" vurgulu renkte. Sonra kısa açıklama, "Open Aigato" ve "How it works" düğmeleri, "Free · Opens in your browser, nothing to install." notu ve üç rozet gelir: Taxi estimate, 112 Emergency, Offline map. Üst çubukta logo ile "Aigato", dil seçici ve SOS bulunur.
2. **Renkler uygulamanın Boğaz paletinden alınır ve telefonun açık/koyu ayarını izler.** Ziyaretçi bir şey seçmez. Açık mod: zemin `#F5F7F8`, yüzey `#FFFFFF`, yazı `#10232A`, ikincil yazı `#4F6268`, ana renk `#006F80`, çizgi `#DDE4E6`, yumuşak zemin `#E2F3F4`. Koyu mod: zemin `#0E1215`, yüzey `#171C20`, yazı `#EEF3F4`, ikincil yazı `#A2B0B4`, ana renk `#4FD6C0` (üstündeki yazı `#04211C`), çizgi `#2A3238`, yumuşak zemin `#1D2A2E`.
3. **Kedi uygulamadaki gerçek Aigato kedisidir ve sürekli hareket eder.** Kuyruk sallar, nefes alır, göz kırpar. Birkaç saniyede bir ruh hali değişir: konuşur, sevinir, mırlar, yalanır, uyur, gerinir, etrafına bakar.
4. **Bölümler bu sırayla gelir:**
   1. İlk ekran (yukarıda).
   2. **Kısa eğitim, "Ready in three steps".** Üç adım: "Open it", "Save it for offline", "Go". Her adıma dokununca o adımın ekran görüntüsü ve açıklaması gösterilir. Altında ana ekrana ekleme yolu: iPhone için Safari › Share › Add to Home Screen, Android için tarayıcı menüsü › Install app. Harita indirmesi yaklaşık 50 MB'tır ve Wi-Fi önerilir.
   3. **Güvenlik, "Help when it matters".** Dört kart:
      - Taksi ücreti tahmini. Altında uyarı var: bunun bir tahmin olduğu, kesin fiyatı taksimetrenin gösterdiği ve tarifenin son kontrol tarihi.
      - Tek dokunuşla 112. Polis, ambulans ve itfaiye aynı numarada. Aynı ekranda en yakın eczane, nöbetçi eczane ve tuvalet de var.
      - Konumunu tek dokunuşla bir arkadaşına göndermek.
      - Türkçe cümleyi sesli dinletmek ya da büyük yazıyla göstermek.
   4. **Diğer özellikler, 6 kutu.** Ready routes, Getting around (metro, tram, ferry, bus, dolmuş), Markets, Your plan, Memories (gezilen yerler ve rozetler), Translator.
   5. **Kedini tanı.** Kedi ve üç ipucu: dokununca konuşur, basılı tutunca uyur, okşayınca mırlar.
   6. **7 dil.** Her dil kendi adıyla yazılır.
   7. **Gizlilik.** No account, no cookies, no ads, no tracking. Planın, gezdiğin yerler ve ayarların telefonunda kalır.
   8. **SSS.** 5 soru, açılır kapanır.
   9. **Son çağrı ve alt bilgi.** "Open Aigato" düğmesi; "Report a mistake", "Privacy" ve dil linkleri; veri kaynakları (İBB açık verisi, OpenStreetMap) ve fiyatların tahmin olduğu notu.
5. **Kurulum yolu A.**

## 8. Önerdiğim yapı

Bunlar benim kararlarım. Sahip belgeyi okurken düzeltebilir.

### Dosyalar

- `tools/build-showcase.mjs`: sayfaları üreten araç. Çalıştırma: `node tools/build-showcase.mjs`.
- `tools/showcase/<lang>.json`: her dil için bir yazı dosyası, 7 dosya. Kaynak `en.json`. Araç bütün dosyalarda aynı anahtarların ve aynı `{yer tutucu}` alanlarının olduğunu kontrol eder. Bir anahtar eksikse üretim hata verir; sessizce İngilizceye düşmez.
- Çıktılar: `tanitim/index.html` (Türkçe) ve `tanitim/index.en.html`, `.ru`, `.de`, `.ar`, `.fr`, `.es`. Bu adlandırma `yer/` sayfalarıyla aynıdır.
- `tanitim/img/`: üç adımın ekran görüntüleri ve masaüstü için QR kodu.

### Kaynaktan okunanlar

- **Kedi.** Araç `cat.js` içindeki `var SVG` ve `var CSS` değerlerini okur ve `#cat` seçicisini sayfaya özel bir sınıfla değiştirir. Okuma bozulursa üretim hata verir. Böylece uygulamadaki kedi değişince sitedeki kedi de bir sonraki üretimde değişir.
- **Taksi tarifesi.** Açılış ücreti, km ücreti, en düşük ücret ve kontrol tarihi `data/istanbul.json` içindeki `fares.taxi` alanından okunur. Şu anki değerler: 71,94 TL açılış, 47,92 TL/km, en az 230 TL, kontrol tarihi 2026-12-13. Sayılar ve tarih her dilin kendi biçimiyle yazılır.

### Linkler

- "Open Aigato": `../?lang=<dil>`. Türkçe sayfada `../`. Uygulama `?lang=` değerini okuyor (`app.js` 38-39. satırlar).
- "Report a mistake": `../?lang=<dil>#ayarlar`. Bu link uygulamanın Ayarlar sekmesini açar, hata bildirme kutusu orada.
- "Privacy": `../gizlilik.html`.
- Dil seçici: 7 sayfanın her biri diğer 6'sına link verir.
- `yer/index*.html` açılış sayfalarının altına tanıtım sayfasına bir link eklenir. Bunun için `tools/build-pages.mjs` içinde küçük bir değişiklik yapılır.

### Arama motorları

- Her dilde ayrı `<title>` ve açıklama, `canonical`, 7 dilin `hreflang` linkleri ve `x-default` olarak İngilizce sayfa.
- Paylaşım önizlemesi: `og:title`, `og:description`, `og:image`.
- Yapılandırılmış veri: `SoftwareApplication` (ücretsiz, Web, seyahat kategorisi) ve SSS için `FAQPage`. Puan alanı eklenmez, çünkü gerçek puan yok.
- Site haritası `sitemap.xml` dosyasını tek araç yazar: `build-pages.mjs`. 7 tanıtım adresi oraya eklenir.

### Görünüm ve hareket

- Renkler CSS değişkenleri ile tanımlanır. Açık mod varsayılandır, koyu mod `@media (prefers-color-scheme: dark)` ile gelir.
- Yazı tipi uygulamayla aynı sistem yazı tipleridir: "Segoe UI", system-ui, -apple-system, Roboto. Dışarıdan yazı tipi yüklenmez.
- Telefonda tek sütun kullanılır. Yaklaşık 900 px genişlikten sonra iki sütun olur ve ilk ekranda "Scan to open on your phone" yazısıyla QR kodu gösterilir, çünkü uygulama telefonda kullanılıyor.
- Kedinin ruh hali yaklaşık 2,6 saniyede bir değişir. Kediye dokununca konuşur ve balonda sıradaki kısa cümle çıkar. Cümleler `tools/showcase/<lang>.json` içindedir.
- Telefonda "hareketi azalt" ayarı açıksa kedi sabit durur ve hiçbir animasyon oynamaz. Uygulama da bu ayara uyuyor.
- Sayfa JavaScript olmadan da okunur. Küçük bir satır içi betik yalnızca adım sekmelerini ve kedinin ruh halini yönetir. SSS, JavaScript gerektirmeyen `<details>` öğesiyle yapılır.

### Görseller

- Üç adım için uygulamadan telefon boyutunda (yaklaşık 390 px genişlik) üç yeni ekran görüntüsü alınır. Görüntüler İngilizce olur ve her biri en fazla 80 KB tutar. Adımlarla eşleşmesi şöyle:
  - "Open it": uygulamanın ilk açılıştaki karşılama ekranı ("Meow, welcome!").
  - "Save it for offline": Ayarlar'daki harita indirme kartı ("Download map (50 MB)" düğmesi).
  - "Go": metro ya da tramvay yol tarifi. Mevcut `screenshots/` dosyaları sayfa için fazla büyük (her biri 0,8 ile 1,6 MB).
- QR kodu bir kez üretilip SVG olarak kaydedilir. Kod uygulamanın yeni adresini açar: `https://serdarabdyyevwork-hue.github.io/aigato/`. Afişlerdeki gibi QR'ın gerçekten okunduğu bir okuyucuyla kontrol edilir.

### Erişilebilirlik

- Yazı ve zemin arasındaki kontrast iki modda da WCAG AA seviyesini karşılar.
- Klavye odağı görünür olur.
- Düğmeler gerçek link ya da gerçek düğmedir.
- Görsellerin alt metni vardır.
- Her sayfada doğru `lang` değeri bulunur.
- Adım sekmeleri ekran okuyucuya sekme olarak tanıtılır.

### Yazı

- İngilizce kaynak metin Ek A'daki metindir. Bu belge onaylanınca metin de onaylanmış olur. Türkçe ve diğer 5 dil bu işte Ek A'dan çevrilir.
- Uzun tire yoktur, kalıp kelime yoktur, uydurma bilgi yoktur.
- SSS'nin 5 cevabı Ek B'dedir ve sahip onayladı. Cevaplar SSS taslağındaki 1, 2, 3, 7 ve 8. sorulardan alındı (`aigato-hq/company/work/T11/faq.md`). Her birini 2026-12-19'da `main` dalının son hâliyle (`b6d8ba0`) yeniden karşılaştırdım:
  - Ücretsiz ve hesapsız: `PAYWALL = false`.
  - Kurulum adımları: `installIos` ve `installOther` metinleri.
  - Harita boyutu: `MAP_MB = 50`.
  - Taksi hesabı: `data/istanbul.json` içindeki `fares.roadFactor` (1,35). Ek B'deki yüzde bu değerden üretilir.
  - Verilerin telefonda kalması: `gizlilik.html`.

### Testler

- `tools/showcase.test.mjs` (paketsiz) aşağıdakileri kontrol eder:
  - 7 sayfanın hepsi var.
  - Her sayfada 7 `hreflang` linki var.
  - Arapça sayfa `dir="rtl"`.
  - Taksi sayıları `data/istanbul.json` ile aynı.
  - Sayfalarda başka bir siteye istek yok.
  - Uzun tire yok.
  - "Open Aigato" linkleri doğru dile gidiyor.
  - Üretilen dosyalar güncel: araç yeniden çalıştırıldığında `git diff` boş çıkıyor.
- Bu test `front-tests.yml` iş akışına eklenir.
- `lighthouse.yml` iş akışına İngilizce tanıtım sayfası da eklenir.

## 9. Kurucuya bırakılanlar

- CSS ayrıntıları ve geniş ekran düzeni.
- Kedinin balonda söyleyeceği kısa cümleler. Bunlar güvenli gezi mesajına uygun olur ve 7 dilde yazılır.
- `og:image` görseli. Mevcut bir ikon ya da ekran görüntüsünden yapılır.
- Görsel dosyalarının adları ve biçimi (WebP ya da JPEG).

## 10. Açık sorular

Açık soru kalmadı.

- SSS: sahip Ek B'deki 5 cevabı 2026-12-19'da onayladı. Cevaplar bu işte Türkçeye ve diğer 5 dile çevrilir. SSS bölümü sayfayla birlikte yayına girer. `faq.md` taslağının geri kalanı (diğer 7 soru) ve T25'in rapor ayıklama kısmı bu işin dışında kalır.

## Ek A. İngilizce kaynak metin

Bu metin taslaklardaki metindir. Köşeli parantez içindeki değerler üretim sırasında veriden gelir.

**Üst çubuk:** Aigato · dil seçici · SOS (uygulamada 112 ekranını açar).

**İlk ekran**
- Balon: Hi! I'll keep you safe in Istanbul.
- Başlık: Your safe guide to Istanbul. ("safe guide" vurgulu)
- Açıklama: A guide cat in your language: fair taxi fare estimates, 112 in one tap, and a map that works offline.
- Düğmeler: Open Aigato · How it works
- Not: Free · Opens in your browser, nothing to install.
- Rozetler: Taxi estimate · 112 Emergency · Offline map
- Geniş ekranda QR yanında: Scan to open on your phone

**Kısa eğitim**
- Üst yazı: Short tour · 1 minute
- Başlık: Ready in three steps
- 1 · Open it: Tap Open Aigato. It runs in your browser: no app store, no account.
- 2 · Save it for offline: Add it to your home screen, then download the map once (about [50] MB, use Wi-Fi).
- 3 · Go: Pick a ready route, or ask the cat how to get somewhere by metro, tram, ferry or bus.
- iPhone: Safari › Share › Add to Home Screen
- Android: Browser menu › Install app

**Güvenlik**
- Üst yazı: Safety
- Başlık: Help when it matters
- Taxi fare estimate: See the usual price before you ride, worked out from the official İBB tariff.
  - Uyarı: An estimate, not a quote. Traffic and the route change the price; the meter shows the exact amount. Tariff last checked [13 Dec 2026].
- 112 in one tap: Police, ambulance, fire: one number for all. Nearest pharmacy, duty pharmacies and toilets on the same screen.
- Share where you are: Send your location to a friend in one tap.
- Say it in Turkish: Play a phrase aloud, or show it in big letters to a driver or shopkeeper.

**Diğer özellikler**
- Üst yazı: Everything for the trip
- Başlık: One app, the whole city
- Ready routes: Walks through the old city, Galata, the Asian side
- Getting around: Metro, tram, ferry, bus, dolmuş
- Markets: Bazaars and market days
- Your plan: Saved on your phone
- Memories: Places you visited and badges
- Translator: From your language to Turkish

**Kedini tanı**
- Üst yazı: Meet your guide
- Başlık: A cat that walks with you
- İpuçları: Tap: it talks · Hold: it naps · Stroke: it purrs

**Diller**
- Üst yazı: 7 languages
- Başlık: In your language
- English · Türkçe · Русский · Deutsch · العربية · Français · Español

**Gizlilik**
- Üst yazı: Privacy
- Başlık: Nothing to sign up for
- No account · No cookies · No ads · No tracking
- Your plan, places and settings stay on your phone.

**SSS**
- Üst yazı: Questions
- Başlık: Good to know
- Sorular ve cevaplar: Ek B.

**Son çağrı ve alt bilgi**
- Başlık: Ready for Istanbul?
- Düğme: Open Aigato
- Linkler: Report a mistake · Privacy · Languages
- Not: Free. Data: İBB open data and OpenStreetMap. Prices are estimates and can change.

## Ek B. SSS (sahip onayladı, 2026-12-19)

Bu metin `faq.md` taslağındaki İngilizce cevaplardır. Köşeli parantez içindeki değerler üretim sırasında `data/istanbul.json` ve `app.js` dosyalarından gelir.

1. **Is Aigato free? Do I need an account?**
   Yes, it is free, and you do not need an account. Right now every feature is free.
2. **How do I install it without an app store?**
   Aigato is a web app, so you do not need a store. On iPhone, tap Share in Safari, then "Add to Home Screen". On Android and other phones, choose "Add to Home screen" or "Install app" from the browser menu.
3. **Does it work offline?**
   Most of it does, once you have downloaded the map (about [50] MB). These work offline: the map, walking routes, metro, tram, bus and ferry directions, the taxi fare estimate and the pocket phrasebook. These need internet: the cat assistant, the translator, reading aloud, car directions, live bus times, the 360° view and place photos.
4. **How is the taxi fare estimated?**
   It uses the İBB tariff: [71.94] TL to start, [47.92] TL per km and a minimum fare of [230] TL. The distance is estimated from a straight line, with about [35]% added for the road. The real price depends on traffic and the route, and the meter shows the exact price. When you get in, check that the meter is on.
5. **Where do my location and data go?**
   Your settings, plan, visited places and badges stay only on your phone. Your location is used on your phone. The server receives only the questions you ask the cat, the text you translate, the reports and reviews you send, and the morning-notification address if you turn notifications on.
