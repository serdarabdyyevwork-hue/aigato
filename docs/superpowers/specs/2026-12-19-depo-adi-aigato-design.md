# Depo adı: istanbul-rota → aigato (kısa tasarım)

Tarih: 2026-12-19. Durum: taslak, sahibin onayını bekliyor.
Bu iş tanıtım sayfasından önce yapılır (`2026-12-19-tanitim-vitrin-design.md`), çünkü tanıtım sayfası yeni adresle kurulacak.

## Amaç

Sahibin isteği: "artık istanbul rota yok, aigato var". Uygulamada görünen ad zaten Aigato: sayfa başlığı, üst çubuk ve `manifest.webmanifest`. Ama adres hâlâ `serdarabdyyevwork-hue.github.io/istanbul-rota/`. Hedef, adresi `serdarabdyyevwork-hue.github.io/aigato/` yapmak ve bunu yaparken hiçbir eski linkin kırılmaması.

## Yollar

- **A. Depoyu yeniden adlandırmak ve eski adresi yönlendirmek (sahip seçti).**
- B. Adresi olduğu gibi bırakmak. Seçilmedi.
- C. Ücretli alan adı almak. Bütçe 0 olduğu için seçilmedi.

## Bilinen gerçekler

- GitHub, depo adı değişince Pages adresini yönlendirmez. Belgede şöyle yazıyor: "with the exception of project site URLs" (docs.github.com, Renaming a repository).
- Eski adla yeni bir depo açılırsa, GitHub'ın eski addan yeni ada yaptığı git ve web yönlendirmeleri durur. Aynı belge bu durumda "redirects ... will no longer work" diyor. Bu yüzden eski adı kullanan her şey yeni ada çevrilir (aşağıda 7. adım).
- localStorage ve Cache Storage adrese göre değil, siteye (origin) göre tutulur. `/istanbul-rota/` ve `/aigato/` aynı sitede (`serdarabdyyevwork-hue.github.io`). Bu yüzden turistin ayarları, planı ve rozetleri taşınmadan yerinde kalır.
- İndirilmiş harita `rota-map-v1` önbelleğinde eski adresle kayıtlı (`/istanbul-rota/maps/istanbul.pmtiles`). Yeni uygulama yeni adresle aradığı için haritayı bulamaz ve 50 MB'ı yeniden indirtir. Bunu önlemek için aşağıda 2. adım var.
- Sunucu, şehir verisini `DATA_URL` adresinden alıyor (`server/wrangler.toml`). Bu adres eski. Veri alınamazsa sunucu 1 saat eski kopyayı kullanır, sonra asistan şehir verisi olmadan cevap verir.
- 08:00 bulut rutini `serdarabdyyevwork-hue/istanbul-rota` deposunu klonluyor ve talimatında bu adı kullanıyor.

## Adımlar

### Hazırlık (canlıyı etkilemez, `chore/aigato-adi` dalında)

1. **Adresleri değiştirmek.** `serdarabdyyevwork-hue.github.io/istanbul-rota/` adresi her yerde `.../aigato/` olur:
   - `index.html`: canonical, `og:url`, `og:image`, JSON-LD.
   - `app.js`: `HEAVY_BASE`.
   - `cat.js`: paylaşım metnindeki adres.
   - `tools/build-pages.mjs`: `BASE`. Ardından `yer/` sayfaları ve `sitemap.xml` yeniden üretilir.
   - `.github/workflows/lighthouse.yml`.
   - `server/wrangler.toml`: `DATA_URL`.
   - `server/src/worker.js`: push bildirimindeki `sub`.
   - `server/KURULUM.md`: klasör adı.

   `index.html` ve `app.js` değiştiği için `sw.js` içindeki CACHE sürümü artırılır.
2. **Haritayı taşımak.** `app.js` içinde, harita yeni adresle bulunamazsa önce eski adres aranır. Eski adreste varsa yeni adrese kopyalanır ve eskisi silinir. Böylece mevcut kullanıcılar 50 MB'ı yeniden indirmez. Test: eski adresle kaydedilmiş bir harita yeni uygulamada indirme istemeden açılmalı.
3. **Yönlendirme deposunu hazırlamak.** Yerel bir klasörde hazırlanır, henüz yayınlanmaz. İçeriği:
   - Bugünkü sitedeki her HTML sayfası için küçük bir yönlendirme sayfası: `index.html`, `gizlilik.html`, `yonetim.html` ve `yer/` altındaki 1358 sayfa. Her sayfa üç şey içerir: `<meta http-equiv="refresh" content="0;url=...">`, yeni adrese `canonical` ve adresin parametrelerini (`?src=`, `?rota=`, `?yer=`, `?lang=`) ve `#` kısmını koruyan bir `location.replace`.
   - Listede olmayan her adres için aynı işi yapan bir `404.html`.
   - Eski Search Console mülkü doğrulanmış kalsın diye `google2ea1209c3f6fbd93.html` dosyasının aynısı.
   - Bu sayfaları üreten küçük bir betik.
   - Küçük bir `sw.js` konur. Eski adreste kurulu service worker güncelleme için bu dosyayı okur ve yerini ona bırakır. Yeni `sw.js` sayfa açılışlarını yeni adrese yönlendirir, internet yokken de. Uygulamanın `/aigato/` adresindeki kopyası o zaman kendi önbelleğinden açılır. Hiçbir önbelleği silmez. (2026-12-19 gözden geçirmede değişti: ilk karar "`sw.js` konmaz" idi, ama yeni adresteki uygulama eski önbelleği sildiği için eski simge çevrimdışı açılmıyordu.)

### Geçiş (dışa dönük; sahibin "başla" demesiyle tek seferde yapılır, yaklaşık 5 dakika)

4. Depo adı değiştirilir: `gh repo rename aigato`. Bu andan itibaren eski adres boş sayfa gösterir.
5. Hazırlık dalı `aigato` deposunun `main` dalına birleştirilir. GitHub Pages `/aigato/` adresinde yayına girer.
6. Eski adla (`istanbul-rota`) yeni, herkese açık bir depo açılır. Yönlendirme sayfaları bu depoya gönderilir ve depoda GitHub Pages açılır. Bundan sonra eski linkler yeni adrese gider.
7. Eski adı kullanan her şey güncellenir:
   - Yerel klonun `origin` adresi.
   - 08:00 bulut rutininin depo listesi ve talimatı (`RemoteTrigger update`).
   - `aigato-hq` içinde eski adı kullanan yerler: `.claude/agents/performance-anomaly.md` ve gerekiyorsa tüzük ile backlog. Eski onay dosyaları geçmiş kaydı olduğu için değiştirilmez.
8. Sunucu yeni `DATA_URL` ile yeniden yayınlanır (`wrangler deploy`). Tüzüğe göre bu komutu sahip çalıştırır. Sahip izin verirse ben de çalıştırabilirim.
9. Sahip, Search Console'a `https://serdarabdyyevwork-hue.github.io/aigato/` adresini yeni mülk olarak ekler ve yeni `sitemap.xml` dosyasını gönderir. Doğrulama dosyası depoyla birlikte taşındığı için ayrıca bir şey gerekmez.

### Kontrol

10. Şunlar denenir:
    - Eski ana adres.
    - Bir afiş linki (`?src=qr-...`).
    - Bir `?rota=` linki.
    - Bir yer sayfası (`yer/topkapi.en.html`).
    - Var olmayan bir eski adres.

    Hepsi yeni adresteki doğru sayfaya gitmeli ve parametreler korunmalı. Ayrıca yeni uygulama açılmalı, harita yeniden indirilmemeli ve asistan şehir verisiyle cevap vermeli.

## Kabul edilen riskler

- **Ana ekrana eski adresten eklenmiş uygulamalar.** Bunlar açılınca yönlendirme sayfasından yeni adrese geçer. Yeni adres eski kurulumun kapsamı dışında kaldığı için üstte bir tarayıcı çubuğu görünebilir. Uygulamayı yeni adresten ana ekrana tekrar eklemek bunu düzeltir. Veriler korunur.
- **Google sıralaması.** Google, 0 saniyelik `meta refresh` ile `canonical` etiketini yönlendirme olarak sayar. Yine de yer sayfalarının sıralaması birkaç hafta düşebilir.
- **Geçiş sırasındaki boşluk.** 4. ve 6. adımlar arasında eski linkler birkaç dakika boyunca boş sayfa gösterir. Bu yüzden geçiş, İstanbul saatiyle gece gibi sakin bir saatte yapılmalı.

## Hedef olmayanlar

- Sunucunun adı ve adresi (`istanbul-rota-asistan.istanbul-rota.workers.dev`). Bu adres Cloudflare hesabının alt alan adı. Değiştirilirse uygulama ile sunucu arasındaki bağlantı ve sırlar yeniden kurulmak zorunda kalır. Turist bu adresi görmez.
- Takvim dosyalarındaki `@istanbul-rota` kimliği. Bu kimlik değişirse daha önce takvime eklenmiş etkinlikler çift görünür.
- `server/package.json` içindeki paket adı ve bilgisayardaki klasör adı (`C:\Users\User\istanbul-rota`).
