# Kedi türleri: tasarım

Durum: sahibi 2026-12-22'de onayladı (çizim yöntemi A, 6 kedi, üç aşama).

## Neden

Uygulamada tek kedi ve tek kişilik var. Sahibi farklı türler, her türün kendi özelliği, daha çok hareket ve daha iyi ses istiyor. Gezgin kedisini kendi seçebilmeli.

## Kediler

| Kimlik | Görünüş | Kişilik |
|---|---|---|
| `sarman` | Turuncu, çizgili (bugünkü kedi, varsayılan) | Oyuncu, cana yakın, mamaya düşkün |
| `smokin` | Siyah, göğsü ve patileri beyaz | Meraklı kaşif |
| `van` | Beyaz, bir gözü mavi, biri kehribar | Gururlu, enerjik, denizi sever |
| `siyam` | Krem, yüzü, kulakları ve patileri koyu, mavi gözlü | Konuşkan, ilgi ister |
| `iran` | Uzun tüylü, basık yüzlü | Sakin, nazik, uykucu |
| `british` | Mavi gri, yuvarlak | Ağırbaşlı, az hareketli |

Dayanak: Salonen ve ark. 2019 (Finlandiya, 5.726 kedi) ile Takeuchi ve Mori 2009 (Japonya, 67 veteriner). Smokin'in merakı, Siyam'ın konuşkanlığı ve Van'ın deniz sevgisi bu araştırmalardan gelmiyor. Bu yüzden uygulama metinleri "bilimsel" ya da "araştırmalara göre" demez.

## Çizim yöntemleri

- **A (seçilen):** Tek iskelet. Renk, desen, göz, kulak, tüy ve gövde türe göre değişir. Hafif, internetsiz çalışır, her hareket bütün kedilerde olur.
- B: Her kedi ayrı çizilir. Her hareket 6 kez yapılırdı.
- C: Yapay zekâ görselleri. Ağır olurdu ve akıcı hareket etmezdi.

## Aşamalar (her biri ayrı PR)

1. **Türler:** 6 çizim, Ayarlar'da seçim, 7 dilde ad ve tanıtım. Hepsi ücretsiz ve baştan açık.
2. **Hareket ve kilo:** yürüme, yatma, yuvarlanma; tür başına hareket sıklığı; yedikçe tombullaşma, yürüdükçe incelme. "Hareketi azalt" açıksa durur.
3. **Ses ve konuşma:** tür başına ses tonu ve cümleler. Sunucu değişir, sahibi yeniden deploy eder.

## 1. aşama

- `cat.js`: `BREEDS` tablosu, `draw(id)` (iskeletten türün çizimi), `still(id)` (animasyon parçaları çıkarılmış resim: ayarlar ve paylaşım kartı).
- Seçim `rota-cat` kaydında `breed` olarak durur. Bilinmeyen ya da eksik değer `sarman` olur; eski kullanıcı hiçbir değişiklik görmez.
- `sarman` çizimi bugünküyle aynı kalır. Tanıtım sayfası kediyi `cat.js` içinden okuduğu için değişmez.
- Seçim anında haritadaki kediye yansır, dokunma ve okşama çalışmaya devam eder.
- Ayarlar'da mevcut `swatch` düğmeleri kullanılır (`aria-pressed`, klavye ile seçilebilir).
- `sw.js` CACHE bir artar.

### Adımlar

1. `tools/front.test.mjs`: seçim ve kalıcılık, bozuk kayıt, 6 çizimin farklılığı, 7 dilde metin testleri. Önce başarısız görülür.
2. `cat.js`: tablo, çizim, seçim.
3. `app.js`: ayarlar ve metinler; `tools/i18n` ile beş dil.
4. Bütün testler, tanıtım sayfası tazeliği, ekran görüntüsü.

### Yapılmayacaklar

Kilit açma, puanla kazanma, satın alma, kediye ad verme, birden çok kedi.
