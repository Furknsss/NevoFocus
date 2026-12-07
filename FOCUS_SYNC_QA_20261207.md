# NevoFocus — sayaç, mola, istatistik ve Firebase kalite denetimi
Tarih: 7 Aralık 2026 · Geliştirme: PR #16 (PR #15 üzerine) · **Canlı/main değişmedi**

## Tespit edilen ve düzeltme uygulanan sorunlar
1. **Sayaç/mola tutarsızlığı:** Çalışma ve mola geçişleri ayrı React referanslarında hesaplanıyordu; bildirimde yapılan durdurma/mola değişikliği bu geçişleri farklı saniyelere bağlayabiliyordu. `src/utils/focusClock.ts` ile ortak, milisaniyelik, pure state-machine eklendi.
2. **Arka planda durdurma:** Moladayken durdurma ile sonrasında yeniden başlatma işlemleri mola/ders sürelerini aynı aralığa yazabiliyordu. Tüm geçişlerde freeze + yeni anchor kullanılır.
3. **Android bildirimi:** Bildirimden başlayan mola sayısı ve kontrolün React ekranına yansıması eşitlenir; native sayaç normal 1 saniyelik görüntüden bağımsız saymaya devam eder.
4. **Diğer cihazdan eski kontrol:** Aynı hesapta başka bir cihazın cache/önceki seansına ait belge ekranı geriye sardırabiliyordu. Oturum başlangıç kimliği, sunucu onayı, güncellik ve en son kontrol eden cihaz koşulları eklendi.
5. **Canlı süre toplam istatistiği şişirmesi:** Aktif odak sırasında `totalFocusMinutes`, günlük/haftalık/aylık *tamamlanmış* toplamlar tekrar tekrar yazılıyordu. Artık canlı odak/break alanları ayrı, kalıcı istatistikler yalnızca tamamlanmış seanslardan hesaplanır.
6. **Yanlış 1 dakikalık istatistik:** 2 saniyelik gerçek çalışma daha önce `Math.max(1, ...)` ile 1 dakika olabiliyordu. Bu yapay artış kaldırıldı. Süreler sunucuda saniye hassasiyetiyle doğrulanır.
7. **Sonuç modalında kaydı geciktirme:** `İstatistiklere Kaydet` düğmesine basmadan kapanan uygulama cloud sync'i bekletebiliyordu. Kayıt sonuç modali açılmadan yerel olarak oluşturulur, giriş varsa hemen senkronizasyona alınır.
8. **Bulut durumunda yanlış başarı:** Sonuç ekranı artık `Doğrulandı / Beklemede / Yerelde` gösterir, sunucu onayı olmadan “yedeklendi” yazmaz.
9. **Tarihsel kayıtların gözden kaçması:** Eski `users/{uid}` profilinde veya `backups/latest` içinde depolanmış seans/görev listeleri sunucu ilk eşitlemesinde de görülür, boş `sessions` koleksiyonu geçmişi sıfırlamaz.
10. **Firestore önbellek snapshot'ı:** `fromCache` veya `hasPendingWrites` olan snapshot, gerçek sunucu kaydı gibi yerel veriyi değiştirmez.
11. **Silinmiş seansın geri gelmesi:** Firestore Security Rules, `deleted:true` olmuş belgeyi sıradan bir güncellemeyle `deleted:false` durumuna çevirmeyi engeller.
12. **Eksik UID/ID ile yazma:** Manuel seans, görev ekleme ve görev tamamlamada Firestore'a tam `id`, `userId`, `updatedAt` gönderilir.
13. **Kayıt kimliği çakışması:** Aynı milisaniyede iki cihazdan gelen seans/görev ID'leri için rastgele ek kullanılır.
14. **Gereksiz yoğun full-sync:** Başarılı, değişmemiş geçmişte Firestore'un tüm belgeleri her 3 dakikada bir okunmaz; değişikliklerde hızlı deneme, başarısızlıkta tekrar, durağanken uzun aralıkta kontrol uygulanır.
15. **Yasak bağlantı testi:** Giriş olmadan Firestore `/test/connection` yoluna erişme denemesi kaldırıldı. Bağlantı kontrolü yalnızca aktif Firebase Auth hesabının `users/{uid}` kaydını okur.

## Otomatik doğrulamalar
- `tests/focusClockIntegrity.test.mjs`: çalışma ↔ mola, durdur/devam, cihaz uykusu, kesin saniye sınırı, yoğun art arda geçişler, negatif/NaN değerler
- `tests/statsAccuracy.test.mjs`: kısa/yarım dakikalık kayıt, mola hariç net süre, hatalı ve iptal edilmiş seanslar
- `tests/focusCloudDurability.test.mjs`: sonradan düğme basma gerekmeksizin kayıt, auth.uid, sunucu-onaylı snapshot, yanlış istatistik güncellemesi, eski bulut yedeği
- `integration-tests/firebaseRulesEmulator.mjs`: özel veri erişimi, kullanıcı kimliği doğrulaması ve silinen belgeyi geri getirme yasağı
- Eski zaman göstergesi ve Android bildirim regresyon testleri korunur
- CI: Android APK + TWA + Firestore emülatörü; **en son commit için yeşil sonuç ayrıca doğrulanmalıdır**

## Canlıya almadan önce doğrulanması gerekenler
1. Orijinal web sitesi üzerinden indirilen JSON yedeği **birden fazla güvenli yerde** saklanmalı.
2. Yeni Firebase projesi **`nevofocus`** altındaki `(default)` Firestore veritabanına ilgili `firestore.rules` yayımlanmalı. GitHub'daki dosya tek başına canlı kural değildir.
3. Firebase Google sağlayıcısı, authorized domains, Web OAuth client ve tablette kurulu gerçek APK'nın SHA-1/Android OAuth kaydı aynı projede olmalı.
4. Eski hesap ve yeni hesap farklı Firebase Auth UID alabilir. JSON aktarımı ile seans sayısı, toplam saniye ve görev sayısı doğrulanmadan eski sistem kapatılmamalı.
5. İki cihazda gerçek Google hesabıyla aynı seansı başlat, bildirimde duraklat/mola yap, ekranı kapatıp geri dön; UI ve native bildirim saniyeleri karşılaştır.
6. Çevrimdışı 3 seans oluştur, uygulamayı yeniden başlat, çevrimiçi ol; Ayarlar → Bulut & Yedek → Sunucuda Doğrula bölümünde kayıpsız eşitlenme aranır.
7. Bir cihazdan seans/görev silerken öteki cihazı çevrimdışı tut; yeniden çevrimiçi olunca geri gelmemeli.
8. 10 saniye çalışma + 2 dakika mola, 5 dakika çalışma + 2 dakika duraklat, 1 saat kesintisiz çalışma, gece yarısı geçiş ve tablet bildirim testi fiziksel cihazda kontrol edilmeli.
9. Canlı siteyi yeni sürüme ancak tüm sunucu istatistikleri eski yedekle uyuşunca taşı. Tek şüpheli tutarsızlıkta yayın/merge yapma.

## Önemli sınırlamalar
Bu PR **gerçek Firebase hesabının verilerini veya Firebase Console'daki yayımlanmış kuralları uzaktan değiştirmez**. Yerel/CI test başarısı üretim Google OAuth, Firestore yetkileri ve cihaz üreticisinin Android bildirim davranışlarını tek başına kanıtlamaz. PR #16 kasıtlı olarak taslaktır ve canlı siteden ayrıdır.
