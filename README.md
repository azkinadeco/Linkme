# Link Me — Multi-Business Link-in-Bio Platform

**Link Me** adalah platform link-in-bio modern yang terdiri dari **dua web terpisah**:
1. **Link Me Public Web** (`http://localhost:7100`) — Halaman publik super cepat & simple untuk pengunjung (`/:slug`) serta direktori bisnis (`/`).
2. **Link Me Admin Studio** (`http://localhost:7200`) — Dashboard admin terpisah untuk membuat & mengelola banyak link site untuk berbagai bisnis sekaligus.
3. **Link Me API Server** (`http://localhost:7300`) — REST API & penyimpanan data lokal (`data/db.json`) tanpa perlu setup database eksternal.

## Cara Menjalankan

```bash
npm start
```

Atau jalankan masing-masing server secara terpisah:

```bash
npm run start:api      # http://localhost:7300
npm run start:public   # http://localhost:7100
npm run start:admin    # http://localhost:7200
```

- **Login Admin Default:** `admin` / `admin123` (dapat diganti di menu *Pengaturan & Backup*).

## Fitur Unggulan (Lebih Lengkap dari Linktree)

- **Multi-Business Workspace:** Buat, duplikat (clone), publikasikan, atau arsipkan link site tanpa batas untuk bisnis yang berbeda.
- **6 Jenis Blok Konten:** Link Button, WhatsApp Quick-Chat (pesan otomatis), Featured Hero Card, Section Header, YouTube/Spotify Embed, dan Lead Capture Form.
- **10 Tema Kurasi + Kustomisasi Penuh:** Minimal Light, Midnight Obsidian, Warm Paper, Emerald Forest, Soft Pastel, Ocean Glass, Sunset Coral, Neo Brutal, Royal Gold, Cyber Neon — lengkap dengan pilihan gaya tombol (Solid, Outline, Soft, Glass, Neo-Brutal), sudut tombol, font, warna, dan wallpaper.
- **Live Split-Screen Preview:** Perubahan tema, profil, dan urutan link langsung terlihat di frame HP secara real-time.
- **Drag-and-Drop Reordering & Link Scheduling:** Atur urutan blok dengan drag-and-drop serta jadwalkan tanggal mulai & berakhir untuk link promo/flash sale.
- **Analitik Lengkap:** Total Views, Clicks, CTR %, grafik harian, performa per link, perangkat pengunjung, dan sumber traffic.
- **Inbox Leads & Export CSV:** Tangkap kontak pelanggan langsung dari halaman publik dan ekspor ke CSV.
- **QR Code Generator (PNG) & Backup/Restore JSON.**
