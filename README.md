# Latihan ASAS — Informatika Kelas XII

Latihan soal paralel ASAS Informatika Kelas XII: 244 soal, materi ringkas, simulasi 50 soal/90 menit. Soal mirip kisi-kisi, bukan soal ujian.

## Menjalankan lokal

```bash
python3 -m http.server 8825
# buka http://localhost:8825/
```

## Deploy ke GitHub Pages

1. Buat repo publik **kosong** bernama `latihan-asas-informatika-xii` di GitHub.
2. Push seluruh isi folder ini ke branch `main`.
3. Aktifkan Pages: Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`.
4. Akses di `https://<username>.github.io/latihan-asas-informatika-xii/`.

**Penting — ikon PNG:** push lewat konektor hanya menerima file teks, jadi
`icon-192.png` dan `icon-512.png` TIDAK ikut ter-push. Unggah kedua PNG itu
manual lewat web GitHub (Add file → Upload files) ke root repo. Manifest juga
mencantumkan `icon.svg` (sizes "any") sehingga PWA tetap bisa diinstal di
GitHub Pages sebelum PNG diunggah.

## Deploy ke server t310

```bash
# dari VM Muse (lihat ~/TOOLS.md untuk resep SSH)
tar czf - -C . . | ssh -i /home/hatch/.ssh/id_ed25519 \
  -o UserKnownHostsFile=/home/hatch/.ssh/known_hosts \
  -o ProxyCommand="python3 ~/workspace/tools/tailscale-ssh-proxy.py %h %p" \
  asistenmuse@100.104.134.77 "mkdir -p /home/asistenmuse/latihan-asas-informatika-xii && tar xzf - -C /home/asistenmuse/latihan-asas-informatika-xii"
setsid nohup python3 -m http.server 8825 --directory /home/asistenmuse/latihan-asas-informatika-xii > /home/asistenmuse/latihan-asas-informatika-xii.log 2>&1 < /dev/null &
```

## Catatan PWA

Service worker hanya terdaftar di HTTPS (atau localhost). Di t310 via HTTP
(Tailscale/LAN) aplikasi tetap jalan normal sebagai web app, tetapi browser
tidak mendaftarkan service worker dan tidak menampilkan prompt instal.
PWA penuh (instal + offline) aktif di GitHub Pages (HTTPS).
