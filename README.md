# Gallery Frame

**Gallery Frame** adalah aplikasi galeri foto & video bergaya **iOS Liquid Glass** (mendukung *Dark Mode* & *Light Mode*) yang terintegrasi langsung dengan mesin **Frame EXIF Studio**, **MapLibre GPS**, serta generator & pembaca **Ultra HDR**.

Dirancang khusus agar **sangat ringan di PC tanpa perlu menginstal Android Studio**, namun tetap bisa dicetak menjadi file **`.apk` Android asli** menggunakan *Cloud Build* (GitHub Actions + Capacitor).

---

## Fitur Utama

1. **Desain iOS Liquid Glass + Ikon Vektor SF-Style**
   - Efek kaca buram berlapis (*backdrop blur & specular rim*), *Dark Mode* & *Light Mode*, serta kapsul navigasi bawah melayang (**Foto · Koleksi · Kreatif**) + tombol bulat **Search**.
2. **Tab Foto (Sumber Folder Bisa Diatur Sendiri)**
   - Secara bawaan hanya menampilkan folder kamera utama (`DCIM/Camera`) dan `Frame Studio` agar lini masa bersih dari stiker/meme acak.
   - Klik tombol **Sumber Folder** di kanan atas untuk mencentang folder mana saja di HP/PC yang ingin dimasukkan ke Tab Foto.
3. **Tab Koleksi (Semua Folder, Koleksi Pintar & Peta Foto)**
   - **Koleksi Pintar**: *Favorit*, *Video*, *Peta Lokasi* (peta interaktif dengan pin thumbnail foto!), *Ultra HDR*, dan *Baru Dihapus*.
   - **Kelola Album**: Atur foto mana saja menjadi **Sampul Album (Cover)**, ubah **Nama Tampilan (Alias)**, **Sematkan (Pin)** album ke atas, atau **Sembunyikan Folder**.
4. **Tab Kreatif (Jembatan Langsung Frame EXIF Studio)**
   - Pilih folder (misal *Folder A*), centang beberapa foto atau klik **Pilih Semua**, lalu ketuk **Edit EXIF**.
   - Panel kaca **Frame EXIF Studio** meluncur dari bawah: katalog **127+ HP & Kamera** (iPhone 17/18 Pro, Galaxy S26, Pixel, Sony Alpha, Canon, Nikon, Fujifilm, Leica), mode *Acak per batch / Nilai tetap*, peta **GPS** interaktif + deteksi link Google Maps/koordinat teks, **Ultra HDR** gain-map, **Ganti Nama Berurutan**, **Hapus Data AI**, dan **PNG ke JPEG**.
   - Pilih album tujuan (misal `Frame Studio` atau buat album baru) -> hasil langsung tersimpan ke galeri tanpa perlu upload ulang.
5. **Fullscreen Viewer: Slide-Up EXIF Reader + Mini-Map & Video Player**
   - Buka foto di tab mana saja lalu **geser ke atas (*swipe up*)** atau klik tombol **Info** untuk melihat kartu metadata EXIF lengkap beserta **Mini-Map** lokasi (read-only).
   - Pemutar video bergaya kaca iOS (putar/jeda, geser durasi, suara, kecepatan `0.5x–2x`, zoom video, Picture-in-Picture, serta tombol pemutar eksternal untuk format film khusus seperti `.MKV`).

---

## Cara Coba Langsung di PC (Tanpa Install Apa Pun)

Cukup klik 2x file:
- **`preview-pc.bat`**

Browser akan otomatis terbuka di `http://localhost:8484` lengkap dengan galeri contoh ber-EXIF, Peta Lokasi, Video, dan Ultra HDR. Kamu juga bisa klik tombol **Buka Folder / Pilih Folder** di kanan atas untuk langsung membuka folder foto/video asli di PC kamu!

---

## Cara Mencetak File `.apk` untuk HP Android (Tanpa Android Studio)

Proyek ini sudah dilengkapi plugin native Android (`android-native/GalleryBridgePlugin.java`) dan mesin pemasak otomatis di `.github/workflows/build-apk.yml`:

1. Unggah proyek ini ke repositori GitHub akun kamu.
2. Buka tab **Actions** di repositori GitHub tersebut -> workflow **Build Gallery Frame Android APK** akan berjalan otomatis di server cloud GitHub.
3. Tunggu sekitar 2–3 menit sampai centang hijau, lalu unduh **`Gallery-Frame-APK`** (`Gallery-Frame.apk`) di bagian bawah halaman *Actions* dan pasang di HP Android kamu!
