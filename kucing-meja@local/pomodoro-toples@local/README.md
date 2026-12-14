# Toples Pomodoro

Desklet Cinnamon: fokus 25 menit, istirahat 5 menit, tiap 4 sesi istirahat 15 menit.
Belum diverifikasi di Cinnamon asli.

| Aksi | Fungsi |
|---|---|
| Klik badan toples | Mulai atau jeda |
| Seret tutup toples | Memindahkan desklet |
| Klik kanan, Ulangi sesi ini | Waktu kembali penuh |
| Klik kanan, Lewati sesi ini | Pindah ke sesi berikutnya (tidak dihitung) |
| Klik kanan, Tes bunyi | Memutar alarm |
| Klik kanan, Reset semua | Mulai dari awal |

Pasir merah berarti fokus, hijau berarti istirahat. Titik di tutup menghitung sesi fokus.
Istirahat mulai otomatis, fokus berikutnya menunggu diklik.
Hitungan hilang jika Cinnamon di-restart.

Pasang:

    unzip -o ~/Downloads/pomodoro-toples.zip -d ~/.local/share/cinnamon/desklets/

Tekan Ctrl+Alt+Esc, klik kanan desktop, Add Desklets, pilih Toples Pomodoro.

Alarm diputar dengan `paplay` (paket `pulseaudio-utils`).

## Kontak

agusw.com@gmail.com
