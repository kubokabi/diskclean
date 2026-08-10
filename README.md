# diskclean 🧹

> Deteksi & pembersih cache/artifak build untuk macOS — ringan, single-file, tanpa dependency.

`diskclean` adalah tools CLI yang memindai penyimpanan kamu untuk menemukan **cache, riwayat sesi AI, file besar, node_modules, folder build, dan sampah file** — lalu membantu membersihkannya dengan **aman** (selalu konfirmasi).

## ✨ Kenapa diskclean?

| Aspek | Nilai |
|---|---|
| Ukuran | 1 file kecil (~16KB) |
| Dependency | **0** — hanya Node.js bawaan |
| Proses | Tidak ada background process, jalan lalu selesai |
| Keamanan | Semua penghapusan wajib konfirmasi (kecuali `--yes`) |
| Kecepatan | Scan paralel via `du` bawaan macOS |

## 📦 Instalasi

```bash
# Salin ke ~/.local/bin (sudah di PATH)
cp diskclean.js ~/.local/bin/diskclean
chmod +x ~/.local/bin/diskclean

# Selesai! Coba:
diskclean --help
```

**Prasyarat:** Node.js ≥ 16. `sqlite3` (bawaan macOS) hanya dibutuhkan untuk fitur bersihkan sesi opencode.

## 🚀 Penggunaan

```bash
diskclean                         # laporan lengkap (scan)
diskclean scan                    # sama seperti di atas
diskclean caches                  # daftar 32+ kategori cache + ukuran
diskclean bigfiles [MB]           # file besar (default 200MB)
diskclean nodemodules [MB]        # node_modules besar (default 50MB)
diskclean builds [MB]             # folder build target/.next/dist/vendor
diskclean junk                    # cek sampah .DS_Store / __MACOSX
diskclean clean <nama>            # hapus 1 item (konfirmasi)
diskclean clean --all-cache       # bersihkan semua cache aman
diskclean clean "opencode sessions"  # hapus riwayat chat opencode (auth aman!)
diskclean clean junk              # hapus semua .DS_Store
diskclean clean --dry-run         # preview tanpa menghapus apa pun
diskclean --json                  # output JSON (untuk script)
```

## 🛡️ Klasifikasi keamanan

Setiap item diklasifikasikan — `--all-cache` **hanya menyentuh yang aman**:

- **cache** — aman dihapus (npm, gradle, homebrew, browser, dll)
- **data** — butuh konfirmasi eksplisit (riwayat sesi AI, Docker, logs)
- **user** — folder pribadi (Trash)

### Fitur khusus: bersihkan sesi opencode tanpa kehilangan auth

```bash
diskclean clean "opencode sessions" --dry-run   # preview dulu
diskclean clean "opencode sessions"             # eksekusi (konfirmasi)
```

Perintah ini menghapus **hanya riwayat chat** (tabel `session` di `opencode.db` + VACUUM).
**`auth.json`, API key, dan konfigurasi TIDAK tersentuh.** Tools mendeteksi jika opencode sedang berjalan dan memperingatkan kamu.

## 📊 Contoh output

```
💾 Ringkasan Disk
  Total: 228Gi   Terpakai: 109Gi   Tersisa: 97Gi   (54%)

🧹 Cache & Data (yang ditemukan > 1MB)
  — Cache aman —
  Gradle JDKs                        526.4 MB
  pub cache (dart)                   451.3 MB
  ...

  — Data (hati-hati) —
  opencode db                        2.9 GB     ⚠️  cek dulu

  Total cache aman yang bisa dibersihkan: 2.2 GB
```

## 🖥️ Kompatibilitas

| Platform | Status |
|---|---|
| macOS (Apple Silicon & Intel) | ✅ Fully supported |
| Linux | ⚠️ Sebagian (path sedikit berbeda) |
| Windows | ❌ Tidak didukung |

## ⚠️ Catatan

- `diskclean clean --all-cache --yes` menghapus **tanpa konfirmasi** — gunakan dengan hati-hati.
- Cache yang dihapus akan terisi ulang seiring pemakaian (itu normal).
- Folder `src-tauri/target`, `.next`, dan node_modules proyek aktif tidak pernah dihapus otomatis — hanya ditampilkan untuk keputusanmu.

## 📄 Lisensi

MIT — bebas pakai dan modifikasi. Dibuat dengan ❤️ untuk membantu hemat penyimpanan.
