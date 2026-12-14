# Radio Lirik

Desklet Cinnamon berbentuk radio kayu lama. Mengendalikan pemutar musik lewat MPRIS dan menampilkan lirik dari file `.lrc`.

Dibuat untuk LMDE dengan Cinnamon 6 dan Rhythmbox.
**Status:** versi 1.1, hanya diuji dengan tes tiruan, belum diverifikasi di Cinnamon asli.

## Fitur

- Judul, artis, dan waktu lagu
- Lirik bergulir, baris aktif disorot
- Equalizer balok warna jika lirik tidak ditemukan
- Tombol previous, play/pause, next
- Kenop volume dan tune, serta skala frekuensi sebagai progress bar

## Pemasangan

```bash
mkdir -p ~/.local/share/cinnamon/desklets
unzip -o ~/Downloads/radio-lirik.zip -d ~/.local/share/cinnamon/desklets/
```

1. Tekan `Ctrl+Alt+Esc` untuk me-restart Cinnamon.
2. Klik kanan desktop, pilih **Add Desklets**, pilih **Radio Lirik**, klik **+**.
3. Di tab **General settings**, matikan **snap to grid** agar posisinya bebas.

Posisi yang disarankan untuk layar 1366x768: x=380, y=490.

## Pemakaian

| Bagian | Fungsi |
|---|---|
| Tombol kiri / tengah / kanan | Previous / play-pause / next |
| Tombol play saat player tertutup | Membuka player |
| Scroll atau klik sekeliling kenop VOL | Volume sistem (sama dengan di panel) |
| Scroll di kenop TUNE | Maju atau mundur 5 detik |
| Klik skala frekuensi | Lompat ke bagian lagu |

Lagu dipilih dari Rhythmbox. Desklet mengikuti lagu yang sedang diputar.

## Lirik

Simpan file `.lrc` satu folder dengan lagunya:

```
Musik/
  Lagu.mp3
  Lagu.lrc
```

Nama `Artis - Judul.lrc` di folder yang sama juga dikenali. Gunakan encoding UTF-8.

Contoh isi:

```
[00:12.00]Baris pertama
[00:17.50]Baris kedua
```

## Pengaturan

| Pengaturan | Keterangan | Bawaan |
|---|---|---|
| Nama player MPRIS | `rhythmbox`, `vlc`, `audacious`, dan lainnya | `rhythmbox` |
| Ukuran radio | 0.7 sampai 1.6 | 1.0 |
| Geser lirik | Nilai positif membuat lirik muncul lebih cepat | 0 detik |
| Ukuran huruf lirik aktif | 10 sampai 20 | 14 |
| Warna lirik aktif | Bebas | Kuning hangat |

Player selain Rhythmbox belum diuji.

## Mengatasi masalah

**Tertulis "Radio mati".** Pastikan player berjalan, lalu cek MPRIS:

```bash
gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.ListNames | grep -o "org.mpris.MediaPlayer2[^']*"
```

Jika Rhythmbox tidak muncul, pasang `sudo apt install rhythmbox-plugins`, lalu buka ulang Rhythmbox.

**Lirik tidak muncul.** Cek nama dan lokasi file `.lrc`. Setelah menambah file, ganti lagu lalu putar lagi.

**Lirik tidak pas.** Atur **Geser lirik**.

**Desklet error atau tidak muncul.** Jalankan `cinnamon-looking-glass`, lalu buka tab **Log**.

## Keterbatasan

- Equalizer membaca semua suara yang keluar dari komputer, bukan hanya lagunya.
- Belum ada sampul album dan tombol pilih folder.

## Melepas

Hapus desklet dari desktop, lalu:

```bash
rm -r ~/.local/share/cinnamon/desklets/radio-lirik@local
```

## Equalizer

Muncul jika lirik tidak ditemukan, bergerak mengikuti nada lagu (bass di kiri, treble di kanan).
Butuh `parec` (paket `pulseaudio-utils`). Yang dibaca adalah suara keluaran, bukan mikrofon,
dan tidak disimpan atau dikirim. Tanpa `parec`, animasinya acak.

## Kontak

agusw.com@gmail.com
