# Meja Kerja: Wallpaper dan Desklet Cinnamon
 
Wallpaper ruang kerja dengan rak kayu, ditambah tujuh desklet yang membuat benda-benda di dalamnya
terasa hidup: radio memutar lagu, kucing bergoyang, kopi beruap, globe berputar.
 
![Wallpaper](wallpaper.png)
 
Dibuat untuk **LMDE dengan Cinnamon 6**, wallpaper ini, pada layar **1366x768**.
 
> **Catatan:** desklet diuji dengan tes tiruan dan belum diverifikasi sepenuhnya di berbagai komputer.
> Jika menemukan masalah, silakan laporkan.
 
## Isi
 
| | Desklet | Fungsi | Posisi |
|---|---|---|---|
| <img src="radio-lirik@local/icon.png" width="32"> | [Radio Lirik](radio-lirik@local/) | Radio kayu: kendali Rhythmbox, lirik LRC, equalizer, volume | Geser: x=380, y=490 |
| <img src="kucing-meja@local/icon.png" width="32"> | [Kucing Meja](kucing-meja@local/) | Tidur, joget, kaget saat CPU sibuk; 8 skin | Geser: x=278, y=590 |
| <img src="uap-kopi@local/icon.png" width="32"> | [Uap Kopi](uap-kopi@local/) | Uap cangkir mengikuti beban CPU | Geser: x=977, y=475 |
| <img src="pomodoro-toples@local/icon.png" width="32"> | [Toples Pomodoro](pomodoro-toples@local/) | Jam pasir fokus 25 menit, istirahat 5 menit | Geser: x=838, y=8 |
| <img src="jendela-langit@local/icon.png" width="32"> | [Jendela Langit](jendela-langit@local/) | Jendela berubah: sore, malam, hujan | Otomatis |
| <img src="lampu-meja@local/icon.png" width="32"> | [Lampu Meja Pintar](lampu-meja@local/) | Lampu bisa diklik, menyala otomatis malam hari | Otomatis |
| <img src="globe-putar@local/icon.png" width="32"> | [Globe Putar](globe-putar@local/) | Globe berputar pelan | Otomatis |
 
## Pemasangan
 
### 1. Paket pendukung
 
```bash
sudo apt install rhythmbox rhythmbox-plugins pulseaudio-utils wget
```
 
### 2. Desklet
 
Klik **Code > Download ZIP** di halaman ini, ekstrak, buka Terminal di folder hasil ekstrak, lalu:
 
```bash
mkdir -p ~/.local/share/cinnamon/desklets
cp -r ./*@local ~/.local/share/cinnamon/desklets/
```
 
### 3. Wallpaper
 
Klik kanan desktop, pilih **Change Desktop Background**, lalu pilih `wallpaper.png`.
 
### 4. Aktifkan
 
1. Tekan `Ctrl+Alt+Esc` untuk me-restart Cinnamon.
2. Klik kanan desktop, pilih **Add Desklets**.
3. Di tab **Manage**, pilih desklet lalu klik **+**.
4. Di tab **General settings**, matikan **snap to grid**.
5. Geser desklet ke posisi pada tabel. Setelah pas, aktifkan **Lock desklets**.
 
Tidak harus semuanya, pilih yang disukai saja.
 
## Pemakaian singkat
 
| Desklet | Cara pakai |
|---|---|
| Radio Lirik | Tombol previous/play/next. Scroll atau klik sekeliling kenop VOL. Scroll kenop TUNE untuk maju/mundur. Simpan file `.lrc` satu folder dengan lagunya, dengan nama sama. |
| Kucing Meja | Klik untuk mengelus. Klik kanan, **Configure**, untuk ganti skin. |
| Toples Pomodoro | Klik badan toples untuk mulai/jeda. Seret tutupnya untuk memindahkan. |
| Lampu Meja Pintar | Klik kap lampu. Jadwal otomatis 18.00 - 06.00. |
| Jendela Langit | Klik kanan, **Configure**, untuk mengganti kota dan suasana. |
| Globe Putar | Klik kanan, **Configure**, untuk mengatur kecepatan. |
 
Keterangan lengkap ada di README masing-masing folder.
 
## Privasi
 
- **Radio Lirik** dan **Kucing Meja** membaca suara keluaran komputer (bukan mikrofon) untuk animasi.
  Suara tidak disimpan atau dikirim.
- **Jendela Langit** mengirim nama kota ke [open-meteo.com](https://open-meteo.com/) untuk cuaca.
 
## Mengatasi masalah
 
| Masalah | Solusi |
|---|---|
| Ikon atau versi baru tidak muncul | `pkill -f cinnamon-settings`, lalu `Ctrl+Alt+Esc` |
| Desklet menempel di mouse | Tekan `Esc`, lalu kunci lewat **Lock desklets** |
| Radio tertulis "Radio mati" | Jalankan Rhythmbox dan putar lagu |
| Posisi lapisan meleset | Pastikan wallpaper dan resolusi 1366x768 sesuai |
| Desklet error | Jalankan `cinnamon-looking-glass`, lihat tab **Log** |
 
## Kredit
 
- Peta globe: [Natural Earth](https://www.naturalearthdata.com/)
- Data cuaca: [Open-Meteo](https://open-meteo.com/)
- Dibuat dengan  Claude dan ChatGPT
 
## Kontak
 
agusw.com@gmail.com
 
