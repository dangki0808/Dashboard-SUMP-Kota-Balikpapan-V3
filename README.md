# DASHBOARD SUMP Kota Balikpapan

DASHBOARD statis (HTML/CSS/JS murni, tanpa build) untuk Sustainable Urban Mobility Plan Kota Balikpapan:
visi dan lima misi SUMP, delapan lapis peta berkoordinat (aksesibilitas, lalu lintas & load factor, emisi & paparan, kebisingan, lingkungan, tata ruang, logistik, GEDSI),
bagian 16 KPI terintegrasi (baseline, target 2028/2030/2045, capaian per skenario, dan matriks keterkaitan setiap analisis dengan KPI),
bagian model transportasi, rujukan KPI pembangunan kota,
pilihan skenario SK-0/SK-1/SK-2, penggeser tahun 2026–2045, mode banding, unduhan data terbuka (CSV/GeoJSON),
menu **Umpan Balik Pengguna** (Kanal Aspirasi Masyarakat) dengan basis data di GitHub, dan kanal komentar per peta.

## Isi paket
| File | Fungsi |
|---|---|
| `index.html` | Seluruh DASHBOARD dalam satu file: logika, tabel angka, geometri peta, jaringan jalan, dan logo (tertanam) |
| `.nojekyll` | Agar GitHub Pages menyajikan file apa adanya |
| `PANDUAN-UMPAN-BALIK.md` | Langkah pemasangan basis data umpan balik di GitHub dan layanan API |
| `worker/` | Kode layanan API (Cloudflare Worker) dan `wrangler.toml` |
| `data-template/` | Isi awal repositori data privat (`data/umpan-balik.json`) |

## Pasang di GitHub Pages
1. Buat repositori baru di GitHub (misalnya `DASHBOARD-sump-balikpapan`).
2. Unggah semua file dari paket ini ke akar repositori (tombol **Add file → Upload files**), lalu **Commit**.
3. Buka **Settings → Pages**. Pada **Build and deployment**, pilih **Source: Deploy from a branch**, branch `main`, folder `/ (root)`, lalu **Save**.
4. Setelah 1–2 menit, DASHBOARD tersedia di `https://<nama-akun>.github.io/<nama-repo>/`.

> `index.html` berdiri sendiri: bisa dibuka dengan klik ganda (tanpa internet) maupun lewat GitHub Pages.

## Koordinat dan peta dasar
Semua lapis peta tersimpan dalam koordinat geografis WGS84 (lintang–bujur). Peta menampilkan grid lintang–bujur,
pembacaan koordinat kursor (derajat-menit-detik dan desimal), skala batang, dan arah utara.
Tombol **OSM** menyalakan/mematikan peta dasar OpenStreetMap (perlu internet); tanpa internet lapis vektor tetap tampil.

## Umpan Balik Pengguna
Menu **Umpan Balik Pengguna** adalah halaman bergulir dengan empat langkah: (1) pilih klaster (masyarakat umum, komunitas dan GEDSI, UMKM, akademisi, Pemda dan OPD),
(2) baca resume visi dan KPI yang paling dekat dengan klaster itu, (3) tulis kata kunci, deskripsi "seperti apa Kota Balikpapan di impian Anda", dan referensi, (4) lacak tanggapan dengan kode `UB-YYMMDD-XXXX`.
Di bawahnya ada daftar masukan dan tanggapan Tim SUMP, strategi penjaringan (klaster × kecamatan yang belum hadir, cakupan 16 KPI, kata kunci teratas), statistik kunjungan, dan **Ruang Tim SUMP** untuk menanggapi.

Masukan dan tanggapan disimpan di repositori GitHub privat melalui layanan API kecil (Cloudflare Worker) agar token GitHub tidak tampil di halaman publik.
Selama `const UB_API='';` kosong, menu berjalan dalam mode demo (tersimpan di peramban). Lihat **PANDUAN-UMPAN-BALIK.md**.

## Kanal komentar per peta
Bawaan: komentar disimpan di peramban pengunjung (localStorage). Agar komentar warga terkumpul di satu tempat,
aktifkan pengiriman sebagai **GitHub Issue**:

1. Buka `index.html`, cari baris `const GITHUB_REPO='';`
2. Isi dengan `akun/nama-repo`, misalnya `const GITHUB_REPO='bappeda-bpn/DASHBOARD-sump-balikpapan';`
3. (Opsional) buat label `masukan-warga`, `aksesibilitas`, `lalu-lintas`, `emisi`, `lingkungan` di repositori.

Daftar tombol "Komentari peta …" ada di bagian Data terbuka. Tombol **Kirim sebagai GitHub Issue** lalu membuka formulir issue yang sudah terisi peta, skenario, tahun, dan zona.
Pengirim perlu akun GitHub. Untuk warga tanpa akun GitHub, ganti fungsi kirim dengan layanan formulir
(Google Form, Formspree) atau API milik Diskominfo.

## Catatan data
Semua angka berasal dari dokumen SUMP Kota Balikpapan (revisi 13 Desember 2026); nomor tabel disebut di setiap panel.
Angka per zona pada tahun proyeksi adalah proksi DASHBOARD dan akan diganti keluaran model VISUM setelah kalibrasi.
Lihat bagian "Sumber dan catatan metode" di DASHBOARD. Data agregat zona: CC BY 4.0.

## Analisis spasial
Menu "◆ Analisis spasial" memiliki mode Analisis tematik (9 tema: aksesibilitas/TOD, kemacetan, emisi, kebisingan, banjir, NKT, pola dan struktur ruang, logistik, GEDSI) yang menjalankan analisis bawaan beserta interpretasinya, serta menjalankan overlay (intersect, union, difference, clip, buffer, spatial join, dissolve, select by location) dan statistik spasial (regresi OLS + peta residual, Moran's I/LISA, Getis-Ord Gi*, kernel density, korelasi) langsung di peramban memakai Turf.js yang tertanam. Hasil dapat diunduh sebagai shapefile (zip, WGS84) atau GeoJSON. Data pengguna dapat diunggah dalam format GeoJSON atau shapefile zip.

## Kebisingan
Baseline kebisingan lalu lintas belum terukur. Lapis "Kebisingan" memperkirakan tingkat bising indikatif per ruas (Lsm, Leq puncak, LS siang, LM malam)
dengan pendekatan CoRTN dari LHR 2026 dan porsi kendaraan berat, dibandingkan dengan baku Kepmen LH 48/1996 (55/65/70 dB(A)).
Angka ini proksi untuk menentukan lokasi pengukuran, bukan pengganti pengukuran. Unduhan CSV tersedia di panel analisis.

## Keterkaitan dengan 16 KPI
Setiap panel analisis, tema analisis spasial, model, dan perbandingan skenario menampilkan baris "KPI terkait" yang menautkan ke tabel 16 KPI.


## Pembaruan 14 Desember 2026 (dokumen revisi 13 Desember 2026)
- Nomor tabel dan gambar mengikuti dokumen revisi 13 Desember 2026.
- Emisi SK-1 3,0% / 8,7% / 21,6% di bawah BAU; simulasi risiko (Tabel 5.42) kini hanya SK-2; NOx dan PM10 per skenario (Tabel 5.40).
- Indeks kendaraan-km SK-1 dan SK-2, pangsa moda, dan jangkauan faskes 30 menit dari Tabel 5.32–5.33; lima ukuran spasial per skenario (Tabel 5.30).
- Kebisingan memakai estimasi CoRTN laporan per titik (Tabel 3.29–3.32) dengan status terhadap baku per peruntukan.
- 16 KPI: baseline dan target Tabel 4.35, pilar, status data, subindikator GEDSI.
- Bagian baru: Paket aksi dan 50 langkah (Tabel 5.48, 5.49, 5.55) serta Proses dan survei primer (Lampiran A, E, F).


## Pembaruan 15 Desember 2026
- Menu baru **Umpan Balik Pengguna** (Kanal Aspirasi Masyarakat): formulir per klaster pengguna, resume visi dan KPI per klaster, kode lacak, tanggapan Tim SUMP, strategi penjaringan, statistik kunjungan, dan Ruang Tim SUMP.
- Basis data masukan dan tanggapan di repositori GitHub privat melalui Cloudflare Worker (`worker/`).
- Catatan metode kini merujuk dokumen revisi 13 Desember 2026.
