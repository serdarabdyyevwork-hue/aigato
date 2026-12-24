# Asistan sunucusunu kurmak (Cloudflare Workers)

Bu klasör, uygulamadaki **Asistan ve çevirmen** ekranının küçük sunucusudur. Telefon yapay zekâya doğrudan bağlanmaz; bu sunucuya sorar. Yapay zekâ anahtarı yalnızca Cloudflare'de şifreli durur, uygulamada ve bu klasörde **hiçbir zaman** yazmaz.

Bu klasör GitHub'a da gider ve herkese açıktır. Bu sorun değil: içinde gizli bilgi yok.

## Bir kez yapılacaklar

### 1. Yapay zekâ anahtarı (sen yaparsın)

Sunucu Anthropic'i kullanmaz. Asistan Gemini'nin ücretsiz katmanıyla çalışır (AEA, Birleşik Krallık ve İsviçre'deki kullanıcılar için Cloudflare Workers AI). Anahtarı aşağıdaki **Yapay zekâ anahtarı: Gemini** bölümündeki gibi al; kimseye gönderme, sohbete de yazma.

### 2. Cloudflare hesabı (sen yaparsın)

https://dash.cloudflare.com adresinde ücretsiz hesap aç.

### 3. Sunucuyu yükle (PowerShell'de, bu klasörün içinde)

```powershell
cd aigato\server
```

```powershell
npm install
```

```powershell
npx wrangler login
```

Tarayıcı açılır, Cloudflare hesabınla izin ver.

Her `wrangler` komutunu yalnızca `server/` klasörünün içinde ve `--config wrangler.toml` ile çalıştır. Üst klasörde başka bir wrangler ayarı varsa komut (gizli anahtar dahil) yanlış Worker'a gidebilir.

```powershell
npx wrangler deploy --config wrangler.toml
```

En sonda `https://aigato.<senin-adın>.workers.dev` gibi bir adres yazar. **Bu adresi bana gönder.** Adres gizli değildir.

```powershell
npx wrangler secret put GEMINI_API_KEY --config wrangler.toml
```

"Enter a secret value" diye sorar. 1. adımda aldığın anahtarı buraya yapıştır ve Enter'a bas. Ekranda görünmez, normaldir. Anahtar doğrudan Cloudflare'e gider.

Sunucunun okuduğu gizli anahtarlar (yalnızca adları; değerleri hiçbir dosyaya yazma), her biri `npx wrangler secret put <AD> --config wrangler.toml` ile:

- `GEMINI_API_KEY`: asistan ve çeviri.
- `IP_HASH_SECRET`: uzun, rastgele bir değer. Günlük sınırlar ziyaretçi adresini bu anahtarla karıştırarak (HMAC) saklar. Yoksa bildirimler, yorumlar, bildirim (push) kaydı ve yönetim sayfası reddedilir. Yayından önce koy.
- `ADMIN_TOKEN`: `yonetim.html` sayfasının şifresi (bildirimleri ve kullanım sayılarını okumak için). En az 32 rastgele karakter olsun; başka bir yerde kullandığın şifreyi koyma.
- `CF_ANALYTICS_TOKEN`: `/stats` için, "Account Analytics: Read" izinli Cloudflare jetonu.
- `ORS_KEY`: sokak yolları (aşağıda A).
- `GOOGLE_TTS_KEY`: sesli okuma (aşağıda B).
- `VAPID_PRIVATE`: sabah ipucu bildiriminin imza anahtarı (JWK); açık yarısı `wrangler.toml` içindeki `VAPID_PUBLIC`.

Bu kadar. Adresi bana gönderdiğinde uygulamaya bağlarım, deneriz ve yayına almadan önce sana sorarım.

## Sesli okuma ve sokak yolları (iki ek anahtar)

Anahtarları **sohbete yazma**; yalnızca aşağıdaki komutların sorduğu yere yapıştır.

### A. Sokak yolları: openrouteservice (ücretsiz, kart istemez)

1. https://account.heigit.org adresinde hesap aç (kişi başı tek hesap) ve **Standard** planın API anahtarını kopyala. 28.11.2026 itibarıyla: yol tarifi günde 2000, dakikada 40. Servisin şartları kişisel veri göndermeyi yasaklar (uygulama kullanıcının konumunu göndermez) ve kaynak gösterimi ister (haritanın köşesinde yazar).
2. Bu klasörde çalıştır ve sorunca anahtarı yapıştır:

```powershell
npx wrangler secret put ORS_KEY --config wrangler.toml
```

### B. Sesli okuma: Google Cloud Text-to-Speech (kart ister)

1. https://console.cloud.google.com adresinde hesap ve proje aç, faturalandırmayı kendin etkinleştir.
2. **Cloud Text-to-Speech API**'yi etkinleştir. 28.11.2026'da WaveNet sesleri için ayda 4 milyon harf ücretsizdi, sonrası milyon harf başına 4 dolar ve **otomatik** çekiliyordu.
3. **Billing → Budgets & alerts** bölümünden bütçe uyarısı koy (uyarı harcamayı durdurmaz). Asıl sınırı sunucu koyar: `wrangler.toml` içinde `TTS_MONTHLY_CHARS` (ayda 2 milyon harf). Dolunca ses durur, telefonun kendi sesi kullanılır.
4. **APIs & Services → Credentials** bölümünden API anahtarı oluştur ve yalnızca **Cloud Text-to-Speech API** için sınırla.
5. Bu klasörde çalıştır ve sorunca anahtarı yapıştır:

```powershell
npx wrangler secret put GOOGLE_TTS_KEY --config wrangler.toml
```

### Yapay zekâ anahtarı: Gemini

1. https://aistudio.google.com/apikey adresinde Google hesabınla anahtar oluştur. Kart isterse dur.
2. Bu klasörde çalıştır ve anahtarı sorulan yere yapıştır (sohbete yazma):

```powershell
npx.cmd wrangler secret put GEMINI_API_KEY --config wrangler.toml
```

Ücretsiz katmanın kuralları (29.11.2026): AEA, Birleşik Krallık ve İsviçre'deki kullanıcılara sunulamaz (sunucu bunu engeller, orada Cloudflare Workers AI cevap verir); Google gönderilen metni ürünlerini geliştirmek için kullanabilir; uygulama 18 yaş altına yönelik olmamalı. Ücretli katmana geçersen `wrangler.toml` içine `GEMINI_PAID = "1"` ekle.

Kedi sunucudan konuşmaz: ses paketi indirilmişse kendi sesiyle, yoksa telefonun sesiyle konuşur.

### C. Yeni sunucu kodunu yükle

```powershell
npx wrangler deploy --config wrangler.toml
```

Sözlük cümlelerinin sesi ve yerler arası yollar 30 gün saklanır (kota az harcanır). Asistana ve çeviriye yazılan metin ve konum saklanmaz; "Eksik bilgi bildir" metinleri ise D1 veritabanında (aşağıda D) saklanır ve `yonetim.html` sayfasında okunur.

### D. Bildirim veritabanı (D1, bir kez)

Bildirimler KV yerine D1'e yazılır: günlük 1000 KV yazma hakkını harcamaz. Kod yüklenmeden önce bir kez:

```powershell
npx wrangler d1 create aigato-feedback --config wrangler.toml
```

Yazdığı `database_id` değerini `wrangler.toml` içindeki `PASTE-ID-FROM-d1-create` yerine yapıştır (gizli değildir). Sonra tabloları kur ve kodu yükle:

```powershell
npx wrangler d1 migrations apply aigato-feedback --remote --config wrangler.toml
```

```powershell
npx wrangler deploy --config wrangler.toml
```

D1 bağlı değilse veya hata verirse sunucu 503 döner; telefon bildirimi saklar ve sonra yeniden dener. Eski KV bildirimleri (`r:` anahtarları) yönetim sayfasında görünmeye devam eder ve 1 yıl içinde kendiliğinden silinir.

## Sonradan

- **Modeli değiştirmek:** `wrangler.toml` içinde `MODEL` (sohbet) ve `TRANSLATE_MODEL` (çeviri) satırları var. Örneğin daha iyi cevap için `gemini-flash-latest` yaz (günde daha az soru), sonra `npx wrangler deploy --config wrangler.toml` çalıştır.
- **Sınırlar:** her telefon dakikada en çok 5 soru ve 5 çeviri gönderebilir. Bütün uygulama için dakikada 60 istek sınırı var. Bu sayılar `wrangler.toml` içinde. Cloudflare bunları yaklaşık sayar. Yönetim sayfasının şifre denemeleri de sınırlıdır: adres başına günde 20, bütün uygulama için dakikada 20 (`ADMIN_LIMITER`); deneme sayılamazsa istek reddedilir. Bir internet adresi günde en çok 100 yapay zekâ cevabı alır (gün 03.00'te döner). Gemini 4 saniyede cevaba başlamazsa soru ikinci kez gider ve önce gelen cevap kullanılır; bu, ücretsiz haktan bir cevap daha harcar. Süreler günlükte `ai_ms` olarak görünür. Gemini ücretsiz katmanı ve Workers AI ücretsiz kotası dolunca durur, para çekmez (Google sesli okuma ücretlidir, yukarıda B).
- **Kullanımı izlemek:** Google AI Studio → kullanım. Ayrıca Cloudflare panelinde Workers → aigato → Logs bölümünde her sorunun kaç "token" harcadığı görünür. Kullanıcının yazdığı metin kaydedilmez. Kayıtlar en fazla 7 gün durur. İstek günlükleri (`invocation_logs`) bilerek kapalıdır: ziyaretçinin internet adresini saklarlardı. Bu ayarı panelden değil `wrangler.toml` dosyasından değiştir, her deploy paneli dosyaya göre yeniden ayarlar.
- **Anahtarı yenilemek:** Google AI Studio'da yeni anahtar oluştur, `npx wrangler secret put GEMINI_API_KEY --config wrangler.toml` ile değiştir, eskisini sil.
- **Test:** `npm test` gerçek yapay zekâyı çağırmadan sunucunun kurallarını dener. Para harcamaz.
