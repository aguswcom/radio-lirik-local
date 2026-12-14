# Kucing Meja

Desklet Cinnamon. Belum diverifikasi di Cinnamon asli.
![](kucingaksi.png)

| Keadaan | Tingkah kucing |
|---|---|
| CPU di bawah 15% selama 20 detik, tanpa musik | Tidur |
| Santai biasa | Duduk, berkedip, mengibaskan ekor |
| Musik diputar | Bergoyang mengikuti hentakan suara, muncul not musik |
| CPU di atas 70% | Mata membelalak |
| Diklik | Senang, muncul hati |

Pasang:

    unzip -o ~/Downloads/kucing-meja.zip -d ~/.local/share/cinnamon/desklets/

Lalu tekan Ctrl+Alt+Esc, klik kanan desktop, pilih Add Desklets, pilih Kucing Meja.

## Goyang mengikuti musik

Butuh `parec` (paket `pulseaudio-utils`). Saat musik diputar, desklet membaca suara keluaran komputer
(bukan mikrofon), hanya untuk mengukur kerasnya. Tidak disimpan atau dikirim.
Suara lain, misalnya video di browser, ikut terbaca. Tanpa `parec`, kucing bergoyang dengan irama tetap.

## Ganti skin

Klik kanan kucing, pilih **Configure**, lalu pilih **Warna kucing**: oren, hitam, putih, sapi, telon, abu-abu, siam, atau mujair.

## Kontak

agusw.com@gmail.com
