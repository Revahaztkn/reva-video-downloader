# Reva Video Downloader 2.2.0

Windows'ta Brave, Chrome ve Edge için YouTube, X, Instagram ve TikTok video indirici. Videonun sağ üst köşesindeki yeşil düğmeyi veya tarayıcı araç çubuğundaki menüyü kullan.

## Sürüm 2.2

- **Beyaz sayfaları karart.** Eklenti menüsünden açılır. Yalnızca beyaz sayfaları karartır; koyu sitelere, fotoğraflara ve videolara dokunmaz. Karartınca okunmayan yazı kalırsa o sayfayı eski haline döndürür. İstemediğin siteyi aynı menüden kapatabilirsin. [Dark Reader](https://github.com/darkreader/darkreader) motorunu kullanır (MIT lisansı).

## Sürüm 2.1

- **WhatsApp ve Discord uyumlu MP4.** Bütün indirmeler H.264 görüntü ve AAC ses ile kaydedilir. Kaynak zaten uyumluysa kalite kaybı olmadan kopyalanır, değilse dönüştürülür. 1080p üstünde varsa ekran kartı kullanılır. WhatsApp ve Discord'un dosya boyutu sınırları yine geçerlidir; küçük dosya için 480p veya 720p seç.
- **Video hız kontrolü.** Bütün sitelerdeki videolarda çalışır. Kısayollar: S yavaşlat, D hızlandır, Z geri sar, X ileri sar, R sıfırla, G tercih edilen hız, V göstergeyi gizle, M işaret koy, J işarete git. Tuşlar, site kuralları ve görünüm **Kısayollar ve ayarlar** sayfasından değişir.
- **Ses yükseltici.** Açık sekmenin sesini %0 ile %600 arasında ayarlar. Konuşma ve bas modları vardır. Yüksek ses kulaklığa ve işitmeye zarar verebilir; yavaş yavaş artır.
- Karanlık mod.
- Instagram'da gönderi karanlık ekranda takılırsa yaklaşık 5 saniye sonra kendiliğinden yeniden açılır.

Video Speed Controller veya Volume Master kuruluysa çakışmamaları için kapat.

## Sürüm 2

- Instagram gönderileri ve Reels videolarında alt zaman çubuğuyla ileri veya geri sarma.

- 480p, 720p, 1080p ve Orijinal çözünürlük seçenekleri. Orijinal seçeneği mevcut en yüksek çözünürlüğü seçer ve MP4 olarak kaydeder. Daha düşük çözünürlükteki kaynak büyütülmez.
- İndirme yüzdesi, süre tahmini ve MP4 hazırlama durumu. Video ve ses ayrı akışlarsa yüzde her akış için ayrı gösterilebilir.
- Açık videonun önizlemesi. Bir bağlantı yapıştırınca **Önizle** düğmesiyle başlığı, kapağı ve süreyi sorgulayabilirsin.
- Son 30 indirme, dosyayı açma ve klasörde gösterme. Geçmiş bu tarayıcı profilinde tutulur.
- Varsayılan kalite ve bu kaliteyle tek tıklama indirme.
- **Ayarlar → İndirme yardımcısını güncelle** düğmesi yt-dlp'yi günceller. Windows yardımcısının kendisini, FFmpeg'i ve Deno'yu yeniden kurmak için **Kur.cmd** kullanılır.

## Kurulum ve yükseltme

1. ZIP dosyasını çıkar ve içindeki **Kur.cmd** dosyasını çalıştır. Önceki bir sürüm kuruluysa da bu paketteki Kur.cmd dosyasını çalıştır. Kurulum için internet bağlantısı gerekir. Kurulum yt-dlp, Deno ve FFmpeg'i GitHub'dan indirir ve SHA-256 özetlerini doğrular. Kurulumun tamamlandığı mesajı görünene kadar pencereyi açık tut.
2. Brave'de brave://extensions, Chrome'da chrome://extensions veya Edge'de edge://extensions sayfasını aç.
3. **Geliştirici modu → Paketlenmemiş öğe yükle** üzerinden bu paketteki **eklenti** klasörünü seç. Aynı klasörde güncelliyorsan eklenti kartındaki **Yeniden yükle** düğmesini kullan. Yeni klasörden yüklemek için tarayıcı eski kopyanın kaldırılmasını isteyebilir. Eklentiyi kaldırmak bu tarayıcı profilindeki indirme geçmişini ve ayarları silebilir.
4. Açık sekmeleri yenile. Hız kontrolü bütün sitelerde çalıştığı için tarayıcı tüm sitelere erişim izni gösterir. Tamamlanan MP4 dosyaları Windows'un İndirilenler klasörüne kaydedilir.

Herkese açık ve indirme iznin olan videoları kullan. Giriş gerektiren veya korumalı içeriklerde indirme başarısız olabilir.

