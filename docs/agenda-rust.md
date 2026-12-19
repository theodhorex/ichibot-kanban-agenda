# Konversi tanggal agenda dengan Rust

`GET /api/agenda` memformat tanggal dari database menjadi `DD/MM/YYYY` sebelum mengirim JSON ke halaman Agenda. Mulai 512 baris, server Node.js memanggil modul Rust WebAssembly dan memproses hingga 4.096 tanggal per panggilan. Modul dimuat sekali per proses saat dibutuhkan. Respons tetap memakai bentuk `{ rows, colors }` dengan urutan baris dari query.

Server memakai formatter TypeScript untuk batch kecil, tanggal kosong atau format lama, serta saat modul gagal dimuat atau dipanggil. Batch dengan data non-ASCII yang tidak dapat dipindahkan sebagai slot 10 byte juga memakai formatter TypeScript. Variabel lingkungan `AGENDA_RUST_DISABLED=1` memaksa jalur TypeScript.

## Verifikasi lokal

```sh
sh scripts/check-agenda-wasm.sh
sh scripts/check-agenda-wasm.sh --bench
pnpm lint
pnpm exec tsc --noEmit --incremental false
```

Artefak `native/agenda-dates/agenda-dates.wasm` sudah tersedia di branch kerja. Untuk membuatnya kembali dari sumber, jalankan `sh scripts/build-agenda-wasm.sh` dengan Rust 1.85 atau lebih baru dan target `wasm32-unknown-unknown`.

## Hasil benchmark lokal

Node 26.15.0, 100 sampel per pengukuran setelah pemanasan, dengan urutan pengukuran diputar antar sampel. Dataset sintetis mencakup tanggal kosong dan baris dengan lampiran. Waktu pembuatan respons mencakup konversi baris dan `Response.json`, dengan query database dan jaringan di luar pengukuran. Kolom konversi WASM mencakup penyiapan batch, penyalinan masukan, pemanggilan Rust, dan penyalinan hasil.

| Baris | TypeScript p50 / p95 | Dengan Rust p50 / p95 | Konversi WASM p50 / p95 |
| ---: | ---: | ---: | ---: |
| 64 | 0,086 / 0,276 ms | 0,083 / 0,237 ms (fallback) | 0,008 / 0,031 ms (uji terpisah) |
| 512 | 0,794 / 1,404 ms | 0,631 / 0,977 ms | 0,021 / 0,047 ms |
| 2.048 | 2,008 / 3,577 ms | 1,590 / 2,716 ms | 0,074 / 0,167 ms |
| 8.192 | 8,003 / 20,989 ms | 6,484 / 16,687 ms | 0,297 / 0,545 ms |

Pemuatan awal modul pada satu pengukuran memakan 1,264 ms, termasuk pembacaan berkas dan inisialisasi. Ukuran berkas 464 byte. Modul memakai memori linear 128 KiB, dengan 40 KiB untuk buffer tanggal.

## Hasil verifikasi

- Uji paritas mencakup batas batch, tanggal lama, Unicode, modul hilang atau rusak, serta fallback yang dipaksa.
- Build produksi khusus route Agenda menyertakan artefak WASM. Dua server produksi yang dijalankan bergantian pada database MariaDB terisolasi mengembalikan JSON identik untuk 1.024 agenda sintetis saat Rust diaktifkan dan saat fallback dipaksa.
- Build produksi penuh lulus setelah bulan awal kalender ditentukan saat komponen terpasang di browser.
