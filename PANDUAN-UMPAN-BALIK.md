# Panduan pemasangan menu Umpan Balik Pengguna

Menu **Umpan Balik Pengguna** (Kanal Aspirasi Masyarakat) di DASHBOARD SUMP Kota Balikpapan menyimpan setiap masukan dan tanggapan Tim SUMP ke sebuah **repositori GitHub privat** dalam satu file JSON. Setiap kiriman dan tanggapan tercatat sebagai commit, jadi riwayatnya dapat diaudit.

## Cara kerja

```
Pengguna (peramban) ──► DASHBOARD di GitHub Pages
                          │  fetch JSON (tanpa token)
                          ▼
                Cloudflare Worker "sump-umpan-balik"   ◄── Tim SUMP masuk dengan kunci admin
                          │  token GitHub tersimpan sebagai secret
                          ▼
     Repositori privat  AKUN/sump-umpan-balik-data  →  data/umpan-balik.json
```

Mengapa memakai perantara (Worker):

- Halaman GitHub Pages bersifat publik. Token GitHub yang ditaruh di halaman bisa disalin siapa pun, lalu dipakai untuk menghapus atau mengubah data. Worker menyimpan token di sisi server.
- Warga tidak perlu punya akun GitHub. Cara lama (GitHub Issue) mewajibkan akun GitHub.
- Nama dan kontak pengirim tidak pernah dikirim ke publik. Data publik hanya memuat klaster, kecamatan, KPI, kata kunci, deskripsi, rujukan, dan tanggapan.

Paket Cloudflare Workers gratis (100.000 permintaan per hari) sudah cukup untuk kanal ini.

## Langkah 1. Buat repositori data (privat)

1. Di GitHub, buat repositori baru, misalnya `sump-umpan-balik-data`, lalu pilih **Private**.
2. Unggah isi folder `data-template/` dari paket ini, yaitu `data/umpan-balik.json` dan `README.md`.

## Langkah 2. Buat token GitHub khusus

1. Buka **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Isi kolomnya sebagai berikut.
   - **Resource owner**: akun atau organisasi pemilik repositori data.
   - **Repository access**: *Only select repositories*, lalu pilih `sump-umpan-balik-data` saja.
   - **Permissions → Repository permissions → Contents**: *Read and write*. Izin lain biarkan *No access*.
   - **Expiration**: maksimal 1 tahun. Catat tanggalnya dan buat token baru sebelum kedaluwarsa.
3. Salin token (diawali `github_pat_...`). Token hanya ditempel di Cloudflare pada langkah 3, jangan di file lain.

## Langkah 3. Pasang Cloudflare Worker

Ada dua cara. Pilih salah satu.

### Cara A, lewat dasbor Cloudflare (tanpa instalasi)

1. Daftar atau masuk di https://dash.cloudflare.com. Akun gratis cukup.
2. Buka **Workers & Pages → Create → Create Worker**, beri nama `sump-umpan-balik`, lalu **Deploy**.
3. Klik **Edit code**, hapus isi bawaan, tempel seluruh isi `worker/worker.js`, lalu **Deploy**.
4. Buka **Settings → Variables and Secrets**, lalu tambahkan isian berikut.

| Nama | Jenis | Contoh isi |
|---|---|---|
| `GITHUB_REPO` | Text | `bappeda-bpn/sump-umpan-balik-data` |
| `GITHUB_BRANCH` | Text | `main` |
| `DATA_PATH` | Text | `data/umpan-balik.json` |
| `ALLOWED_ORIGIN` | Text | `https://bappeda-bpn.github.io` |
| `MODERASI` | Text | `1` (masukan tampil setelah disetujui admin) atau `0` (langsung tampil) |
| `GITHUB_TOKEN` | **Secret** | token dari langkah 2 |
| `ADMIN_KEYS` | **Secret** | `Rina Dishub:K3y-panjang-acak-1,Tim Bappeda:K3y-panjang-acak-2` |

   - `ALLOWED_ORIGIN` adalah alamat GitHub Pages **tanpa** nama repositori dan tanpa garis miring di akhir. Bila DASHBOARD juga dibuka dari domain lain, pisahkan dengan koma.
   - `ADMIN_KEYS` berisi satu pasangan `Nama:kunci` per anggota Tim SUMP. Panjang kunci minimal 16 karakter. Buat kunci acak, misalnya dengan pengelola sandi. Nama ini tercatat di setiap tanggapan dan riwayat. Untuk mencabut akses, hapus pasangannya.

5. Opsional, hitungan kunjungan dan pembatas laju. Buka **Storage & Databases → KV → Create**, beri nama `sump-traffic`. Lalu di Worker buka **Settings → Bindings → Add → KV namespace**, isi nama variabel `TRAFFIC`, dan pilih `sump-traffic`. Setelah itu kartu "kunjungan halaman" tampil, dan kiriman dibatasi 6 per jam per jaringan.
6. Opsional, rekap kunjungan harian ke GitHub. Buka **Settings → Triggers → Cron Triggers → Add**, isi `0 16 * * *` (pukul 00.00 WITA). Rekap tersimpan di `data/kunjungan.json`.
7. Catat alamat Worker, misalnya `https://sump-umpan-balik.bappeda-bpn.workers.dev`.

### Cara B, lewat Wrangler CLI

```bash
cd worker
# sunting wrangler.toml: GITHUB_REPO dan ALLOWED_ORIGIN
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put ADMIN_KEYS
npx wrangler deploy
```

## Langkah 4. Sambungkan DASHBOARD

1. Buka `index.html`, lalu cari baris berikut.
   ```js
   const UB_API='';
   ```
2. Isi dengan alamat Worker:
   ```js
   const UB_API='https://sump-umpan-balik.bappeda-bpn.workers.dev';
   ```
3. Unggah ulang `index.html` ke repositori GitHub Pages DASHBOARD.

Selama `UB_API` kosong, menu berjalan dalam **mode demo**: masukan hanya tersimpan di peramban pengunjung, dan kunci admin apa pun diterima. Versi DASHBOARD di claude.ai selalu berjalan dalam mode demo karena tidak boleh menghubungi server luar.

## Langkah 5. Uji

1. Buka DASHBOARD, lalu pilih menu **Umpan Balik Pengguna**.
2. Pilih klaster, isi masukan uji, lalu kirim. Pastikan muncul kode lacak `UB-YYMMDD-XXXX`.
3. Di GitHub, buka repositori data. Pastikan ada commit "Masukan baru UB-…".
4. Di **Ruang Tim SUMP**, masuk dengan salah satu kunci `ADMIN_KEYS`. Pilih masukan uji, tulis tanggapan, centang **Tampilkan di DASHBOARD**, lalu simpan.
5. Lacak kode tadi pada langkah 4 halaman. Tanggapan harus tampil.
6. Hapus masukan uji dengan menyunting `data/umpan-balik.json` langsung di GitHub, atau biarkan berstatus **Ditutup** dan tidak ditampilkan.

## Data simulasi

`data-template/data/umpan-balik-simulasi.json` berisi 10 isian simulasi, 2 per klaster dengan 5 perempuan dan 5 laki-laki, lengkap dengan tanggapan Tim SUMP. Setiap isian bertanda `"simulasi": true` dan tampil berlabel **SIMULASI**.
Dalam mode demo, data ini dimuat otomatis. Tombol **Muat/Sembunyikan data simulasi** ada di bagian atas menu.
Untuk menguji layanan sungguhan, salin isi file ini ke `data/umpan-balik.json` di repositori data. Setelah uji coba selesai, kosongkan kembali menjadi `{"versi":1,"masukan":[]}`.

## Alur kerja Tim SUMP

- **Baru**: masukan masuk dan belum dibaca.
- **Ditinjau**: sedang dibahas tim.
- **Ditanggapi**: jawaban sudah diberikan kepada pengirim.
- **Ditindaklanjuti**: masukan diadopsi ke langkah atau KPI. Isi kolom *Tindak lanjut*, misalnya "Masuk ke M4.3, KPI 12".
- **Ditutup**: selesai atau di luar lingkup.

Kotak **Tampilkan di DASHBOARD** menentukan apakah masukan terlihat publik. Masukan yang pengirimnya tidak mengizinkan publikasi tidak dapat ditampilkan. Tombol **Unduh CSV** mengekspor semua masukan, termasuk kontak, untuk rekap FGD atau laporan. Simpan file itu dengan hati-hati.

Bagian **Strategi penjaringan masukan** menunjukkan klaster dan kecamatan yang belum menyampaikan masukan, KPI yang belum disentuh, dan kata kunci teratas. Pakai bagian ini untuk menentukan sasaran FGD atau kunjungan berikutnya.

## Keamanan dan data pribadi

- Token GitHub hanya ada di secret Worker dan hanya berlaku untuk satu repositori data.
- Kunci admin dikirim lewat HTTPS dan disimpan di `sessionStorage` peramban selama tab terbuka. Gunakan **Keluar** di komputer bersama.
- Kontak pengirim hanya terlihat di Ruang Tim SUMP dan di repositori privat.
- Anti-spam: kolom jebakan (honeypot), batas panjang isian, validasi di server, dan, bila KV dipasang, batas 6 kiriman per jam per jaringan. Untuk perlindungan tambahan, pasang Cloudflare Turnstile dan isi secret `TURNSTILE_SECRET`. Formulir perlu ditambah widget Turnstile; hubungi pengembang.
- Siapa pun yang memegang kode lacak dapat membaca masukan tersebut dan tanggapannya, tetapi tidak nama dan kontaknya.

## Struktur data `data/umpan-balik.json`

```json
{
 "versi": 1,
 "diperbarui": "2026-12-15T08:00:00.000Z",
 "masukan": [
  {
   "id": "UB-261215-7K3Q",
   "dibuat": "2026-12-15T07:59:00.000Z",
   "klaster": "umkm",
   "subklaster": "Pedagang atau PKL",
   "organisasi": "",
   "kecamatan": "Balikpapan Kota",
   "gender": "P",
   "kpi": [10, 5],
   "kata_kunci": ["bongkar muat", "parkir"],
   "deskripsi": "…",
   "referensi": "https://…",
   "nama": "…", "kontak": "…",
   "boleh_tampil": true, "setuju": true,
   "status": "ditanggapi", "tampil": true,
   "tanggapan": [{"oleh": "Rina Dishub", "waktu": "…", "teks": "…", "status": "ditanggapi"}],
   "tindak_lanjut": "Masuk ke M7.2, KPI 10",
   "riwayat": [{"oleh": "Rina Dishub", "waktu": "…", "ubah": "status baru→ditanggapi; …"}]
  }
 ]
}
```

Nilai `klaster`: `masyarakat`, `gedsi`, `umkm`, `akademisi`, `pemda`. Nilai `gender`: `P` (perempuan) atau `L` (laki-laki), wajib diisi. Gender hanya tampil sebagai rekap, tidak per masukan.

## Kontrak API (bila Diskominfo ingin memakai server sendiri)

| Metode | Alamat | Keterangan |
|---|---|---|
| GET | `/api/masukan` | daftar publik (tanpa nama/kontak) |
| GET | `/api/statistik` | rekap per klaster, kecamatan, KPI, status, kata kunci, kunjungan |
| GET | `/api/lacak?kode=UB-…` | satu masukan dan tanggapannya |
| POST | `/api/masukan` | kirim masukan, balasan `{ "kode": "UB-…" }` |
| POST | `/api/kunjungan` | catat satu kunjungan |
| GET | `/api/admin/masukan` | semua data, header `Authorization: Bearer <kunci>` |
| POST | `/api/admin/tanggapan` | `{ id, tanggapan, status, tindak_lanjut, tampil }`, header admin |

Server lain yang memenuhi kontrak ini dapat langsung dipakai dengan mengisi `UB_API`.
