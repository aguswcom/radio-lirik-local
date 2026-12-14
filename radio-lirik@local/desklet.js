const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const Clutter = imports.gi.Clutter;
const Pango = imports.gi.Pango;
const Mainloop = imports.mainloop;
const Util = imports.misc.util;
const ByteArray = imports.byteArray;
const Cvc = imports.gi.Cvc;

const UUID = "radio-lirik@local";
const PATH = "/org/mpris/MediaPlayer2";
const PLAYER = "org.mpris.MediaPlayer2.Player";
const PROPS = "org.freedesktop.DBus.Properties";
const BARS = 24;
const SEGMENTS = 10;
const RATE = 16000;
const WINDOW = 1024;

// FFT radix-2 di tempat; panjang harus pangkat dua.
function fft(re, im) {
    let n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            let a = re[i]; re[i] = re[j]; re[j] = a;
            let b = im[i]; im[i] = im[j]; im[j] = b;
        }
    }
    for (let len = 2; len <= n; len <<= 1) {
        let wr = Math.cos(-2 * Math.PI / len), wi = Math.sin(-2 * Math.PI / len);
        for (let i = 0; i < n; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
                let a = i + k, b = a + len / 2;
                let tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr; im[b] = im[a] - ti;
                re[a] += tr; im[a] += ti;
                let next = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = next;
            }
        }
    }
}

// Kekuatan (dB) tiap pita nada, dari bass (60 Hz) sampai treble (7 kHz).
function spectrum(samples) {
    let n = samples.length, re = new Array(n), im = new Array(n).fill(0);
    for (let i = 0; i < n; i++)
        re[i] = samples[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
    fft(re, im);
    let out = [], lo = 1;
    for (let b = 0; b < BARS; b++) {
        let hz = 60 * Math.pow(7000 / 60, (b + 1) / BARS);
        let hi = Math.max(lo + 1, Math.round(hz * n / RATE));
        let peak = 0;
        for (let k = lo; k < hi && k < n / 2; k++) peak = Math.max(peak, Math.hypot(re[k], im[k]));
        out.push(20 * Math.log10(peak / n + 1e-9) + 1.5 * b * 12 / BARS); // treble diangkat sedikit
        lo = hi;
    }
    return out;
}

function parseLrc(text) {
    let lines = [], offset = 0;
    for (let raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
        let off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
        if (off) { offset = parseInt(off[1], 10) / 1000; continue; }
        let tags = [], m, rest = raw.trim();
        while ((m = rest.match(/^\[(\d+):(\d{1,2}(?:[.:]\d+)?)\]/))) {
            tags.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(":", ".")));
            rest = rest.slice(m[0].length);
        }
        let words = rest.replace(/<\d+:\d+(\.\d+)?>/g, "").trim();
        for (let t of tags) lines.push({ t: t, text: words });
    }
    for (let l of lines) l.t = Math.max(0, l.t - offset);
    return lines.sort((a, b) => a.t - b.t);
}

function currentLine(lines, pos) {
    let i = -1;
    while (i + 1 < lines.length && lines[i + 1].t <= pos) i++;
    return i;
}

// Rhythmbox hanya melaporkan detik bulat, jadi pecahan detiknya diperkirakan.
function estimate(guess, reported) {
    if (reported !== Math.floor(reported)) return reported;
    if (guess < reported || guess > reported + 2) return reported;
    return Math.min(guess, reported + 0.999);
}

function clock(s) {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
}

function unpack(v) {
    return v && v.deep_unpack ? v.deep_unpack() : v;
}

function readLyrics(url, artist, title) {
    if (!url || !url.startsWith("file:")) return [];
    let song = Gio.File.new_for_uri(url).get_path();
    if (!song) return [];
    let dir = GLib.path_get_dirname(song);
    let base = song.replace(/\.[^./]*$/, "");
    let names = [base + ".lrc", base + ".LRC"];
    if (artist && title)
        names.push(dir + "/" + (artist + " - " + title).replace(/\//g, "_") + ".lrc");
    for (let name of names) {
        if (!GLib.file_test(name, GLib.FileTest.EXISTS)) continue;
        try {
            let data = GLib.file_get_contents(name)[1];
            return parseLrc(ByteArray.toString(data));
        } catch (e) {
            global.logError(UUID + ": gagal membaca " + name + ": " + e);
        }
    }
    return [];
}

class RadioDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.dir = metadata.path;
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        for (let key of ["scale", "font-size", "color"])
            this.settings.bind(key, key.replace("-", "_"), () => this._build());
        this.settings.bind("player", "player", () => this._resetTrack());
        this.settings.bind("offset", "offset");
        this._alive = true;
        this.mixer = new Cvc.MixerControl({ name: "Radio Lirik" });
        this.mixer.open();
        this.proc = null;
        this.bands = null;
        this.noAudio = false;
        this.volUntil = 0;
        this._resetTrack();
        this._build();
        this._timer = Mainloop.timeout_add(250, () => { this._poll(); return true; });
    }

    _resetTrack() {
        this.state = null;
        this.trackKey = null;
        this.lines = [];
        this.pos = 0;
        this.stamp = 0;
    }

    _u(n) { return Math.round(n * this.scale * global.ui_scale); }

    _place(actor, x, y, w, h) {
        actor.set_position(this._u(x), this._u(y));
        actor.set_size(this._u(w), this._u(h));
        this.box.add_child(actor);
        return actor;
    }

    _label(x, y, w, h, size, color, extra) {
        let label = new St.Label({ text: "" });
        label.set_style("text-align: center; font-family: serif; font-size: " +
            (size * this.scale) + "px; color: " + color + ";" + (extra || ""));
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        return this._place(label, x, y, w, h);
    }

    _button(cx, icon, action) {
        let button = new St.Button({ reactive: true, can_focus: true });
        let image = new St.Icon({ icon_name: icon, icon_type: St.IconType.SYMBOLIC });
        image.set_style("color: #3a1c0a; icon-size: " + (13 * this.scale) + "px;");
        button.set_child(image);
        button.connect("clicked", action);
        this._place(button, cx - 12, 145, 24, 24);
        return image;
    }

    _knob(cx, onScroll, onClick) {
        let knob = this._place(new St.DrawingArea({ reactive: true }), cx - 19, 129, 38, 38);
        knob.fraction = 0;
        knob.connect("repaint", area => this._drawKnob(area));
        knob.connect("scroll-event", (actor, event) => {
            let d = event.get_scroll_direction();
            if (d === Clutter.ScrollDirection.UP) onScroll(1);
            else if (d === Clutter.ScrollDirection.DOWN) onScroll(-1);
            return Clutter.EVENT_STOP;
        });
        // klik di sekeliling kenop memutar ke arah itu; klik tidak menggeser desklet
        knob.connect("button-press-event", (actor, event) => {
            if (event.get_button() !== 1) return Clutter.EVENT_PROPAGATE;
            let [x, y] = event.get_coords();
            let [ok, localX, localY] = actor.transform_stage_point(x, y);
            if (ok && onClick) {
                let deg = Math.atan2(localX - actor.width / 2, actor.height / 2 - localY) * 180 / Math.PI;
                onClick(Math.min(1, Math.max(0, (deg + 135) / 270)));
            }
            return Clutter.EVENT_STOP;
        });
        return knob;
    }

    _drawKnob(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / 38, h / 38);
        let a = (-135 + 270 * area.fraction) * Math.PI / 180;
        let ray = (angle, from, to, width) => {
            cr.setLineWidth(width);
            cr.moveTo(19 + from * Math.sin(angle), 19 - from * Math.cos(angle));
            cr.lineTo(19 + to * Math.sin(angle), 19 - to * Math.cos(angle));
            cr.stroke();
        };
        cr.arc(19, 19, 13, 0, 2 * Math.PI);
        cr.setSourceRGB(0.23, 0.11, 0.04);
        cr.fill();
        cr.setSourceRGB(0.55, 0.36, 0.16);
        for (let i = 0; i < 16; i++) ray(a + i * Math.PI / 8, 10, 13, 1.4); // gerigi ikut berputar
        cr.setSourceRGB(1, 0.89, 0.62);
        ray(a, 2, 11.5, 2.6);
        cr.$dispose();
    }

    _turn(knob, fraction) {
        knob.fraction = Math.min(1, Math.max(0, fraction));
        knob.queue_repaint();
    }

    _build() {
        this.box = new St.Widget({ layout_manager: new Clutter.FixedLayout() });
        this.box.set_size(this._u(560), this._u(190));
        let back = new St.Widget();
        back.set_style('background-image: url("' + this.dir + '/radio.png"); background-size: ' +
            (560 * this.scale) + "px " + (190 * this.scale) + "px;");
        this._place(back, 0, 0, 560, 190);

        this.title = this._label(138, 25, 234, 17, 11, "#f1d9a6");
        this.time = this._label(374, 25, 50, 17, 10, "#c9a870");
        this.prevLine = this._label(138, 45, 284, 18, 11, "#a98b5c");
        this.curLine = this._label(138, 63, 284, 36, this.font_size, this.color, "font-weight: bold;");
        this.curLine.clutter_text.line_wrap = true;
        this.curLine.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this.nextLine = this._label(138, 101, 284, 18, 11, "#a98b5c");

        this.eq = this._place(new St.DrawingArea(), 142, 46, 276, 72);
        this.eq.connect("repaint", area => this._drawEq(area));
        this.eq.hide();
        this.levels = new Array(BARS).fill(0);

        this.needle = new St.Widget();
        this.needle.set_style("background-color: #c0261a;");
        this._place(this.needle, 141, 128, 2, 15);
        let dial = this._place(new St.Widget({ reactive: true }), 130, 127, 300, 17);
        dial.connect("button-press-event", (actor, event) => {
            if (event.get_button() !== 1) return Clutter.EVENT_PROPAGATE;
            let [x, y] = event.get_coords();
            let [ok, localX] = actor.transform_stage_point(x, y);
            if (ok) this._seekTo((localX / this._u(1) - 12) / 276);
            return Clutter.EVENT_STOP;
        });

        this._button(236, "media-skip-backward-symbolic", () => this._call("Previous"));
        this.playIcon = this._button(280, "media-playback-start-symbolic", () => {
            if (this.state) this._call("PlayPause");
            else Util.spawnCommandLine(this.player);
        });
        this._button(324, "media-skip-forward-symbolic", () => this._call("Next"));

        this.volKnob = this._knob(71, step => this._stepVolume(step * 0.05), v => this._setVolume(v));
        this.tuneKnob = this._knob(489, step => {
            if (this.state && this.state.length) this._seekTo((this.pos + step * 5) / this.state.length);
        });

        this.setContent(this.box);
        this._render();
    }

    _drawEq(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        let dx = w / BARS, dy = h / SEGMENTS;
        for (let i = 0; i < BARS; i++) {
            let lit = Math.max(1, Math.round(this.levels[i] * SEGMENTS));
            for (let j = 0; j < lit; j++) {
                // hijau di bawah, kuning di tengah, merah di puncak
                let [r, g, b] = j < 5 ? [0.3, 0.85, 0.35] : j < 8 ? [1, 0.8, 0.2] : [0.95, 0.25, 0.15];
                cr.setSourceRGB(r, g, b);
                cr.rectangle(i * dx + 1, h - (j + 1) * dy + 1, dx - 3, dy - 2);
                cr.fill();
            }
        }
        cr.$dispose();
    }

    _animate() {
        let playing = !!this.state && this.state.status === "Playing";
        this.levels = this.levels.map((old, i) => {
            let target = 0;
            if (playing && this.bands) target = this.bands[i];
            else if (playing && this.noAudio) target = Math.random() * (1 - 0.45 * i / BARS);
            return target > old ? old * 0.3 + target * 0.7 : old * 0.8 + target * 0.2;
        });
        this.eq.queue_repaint();
    }

    // Membaca suara yang keluar dari speaker (bukan mikrofon), hanya selama equalizer tampil.
    _listen(on) {
        if (!on) {
            if (this.proc) this.proc.force_exit();
            this.proc = null;
            this.bands = null;
            return;
        }
        if (this.proc || this.noAudio) return;
        try {
            this.proc = Gio.Subprocess.new(["parec", "-d", "@DEFAULT_MONITOR@", "--format=s16le",
                "--rate=" + RATE, "--channels=1", "--latency-msec=40"],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            this.noAudio = true; // parec tidak ada: animasi acak
            global.logError(UUID + ": " + e);
            return;
        }
        this.samples = new Array(WINDOW).fill(0);
        this.odd = null;
        this.loud = -30;
        this._read(this.proc);
    }

    _feed(bytes) {
        let fresh = [], i = 0;
        if (this.odd !== null && bytes.length) {
            fresh.push(this.odd | (bytes[0] << 8));
            i = 1;
        }
        for (; i + 1 < bytes.length; i += 2) fresh.push(bytes[i] | (bytes[i + 1] << 8));
        this.odd = i < bytes.length ? bytes[i] : null;
        for (let v of fresh) this.samples.push((v > 32767 ? v - 65536 : v) / 32768);
        this.samples.splice(0, this.samples.length - WINDOW);

        let db = spectrum(this.samples);
        // penyesuaian otomatis: lagu pelan maupun keras tetap mengisi layar
        this.loud = Math.max(Math.max(...db), this.loud - 0.3, -55);
        this.bands = db.map(x => Math.min(1, Math.max(0, (x - this.loud + 36) / 36)));
    }

    _read(proc) {
        proc.get_stdout_pipe().read_bytes_async(2048, GLib.PRIORITY_DEFAULT, null, (stream, res) => {
            let data = null;
            try { data = stream.read_bytes_finish(res).get_data(); } catch (e) { global.logError(UUID + ": " + e); }
            if (!this._alive || proc !== this.proc) return;
            if (!data || !data.length) {
                this.noAudio = true;
                this._listen(false);
                return;
            }
            this._feed(data);
            this._read(proc);
        });
    }

    _showEq(show) {
        let playing = !!this.state && this.state.status === "Playing";
        if (!playing) this.noAudio = false;
        this._listen(show && playing);
        if (show) {
            this.eq.show();
            if (!this._eqTimer)
                this._eqTimer = Mainloop.timeout_add(60, () => { this._animate(); return true; });
        } else {
            this.eq.hide();
            this._stopEq();
        }
    }

    _stopEq() {
        if (this._eqTimer) Mainloop.source_remove(this._eqTimer);
        this._eqTimer = null;
    }

    _dbus(iface, method, params, done) {
        Gio.DBus.session.call("org.mpris.MediaPlayer2." + this.player, PATH, iface, method,
            params, null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null,
            (bus, res) => {
                let reply = null;
                try { reply = bus.call_finish(res); } catch (e) { /* player tidak berjalan */ }
                if (this._alive && done) done(reply);
            });
    }

    _call(method, params) { this._dbus(PLAYER, method, params || null); }

    _sink() {
        if (this.mixer.get_state() !== Cvc.MixerControlState.READY) return null;
        return this.mixer.get_default_sink();
    }

    // Volume sistem, sama dengan yang ada di panel (1 = 100%).
    _volume() {
        let sink = this._sink();
        if (!sink) return null;
        return sink.is_muted ? 0 : sink.volume / this.mixer.get_vol_max_norm();
    }

    _setVolume(v) {
        let sink = this._sink();
        if (!sink) return;
        v = Math.max(0, v);
        sink.volume = Math.round(v * this.mixer.get_vol_max_norm());
        sink.push_volume();
        if (sink.is_muted && v > 0) sink.change_is_muted(false);
        this._render();
    }

    _stepVolume(delta) {
        let v = this._volume();
        // tidak melewati 100%, kecuali memang sudah diperkuat dari panel
        if (v !== null) this._setVolume(Math.min(Math.max(1, v), v + delta));
    }

    _seekTo(fraction) {
        let s = this.state;
        if (!s || !s.length || !s.trackId) return;
        let target = Math.min(1, Math.max(0, fraction)) * s.length;
        this.pos = target;
        this._call("SetPosition", new GLib.Variant("(ox)", [s.trackId, Math.round(target * 1e6)]));
    }

    _poll() {
        if (this.busy) return;
        this.busy = true;
        this._dbus(PROPS, "GetAll", new GLib.Variant("(s)", [PLAYER]), reply => {
            this.busy = false;
            if (!reply) { this._resetTrack(); this._render(); return; }
            this._update(reply.deep_unpack()[0]);
        });
    }

    _update(props) {
        let meta = unpack(props.Metadata) || {};
        let artists = unpack(meta["xesam:artist"]) || [];
        let s = {
            status: unpack(props.PlaybackStatus),
            volume: Number(unpack(props.Volume) || 0),
            title: unpack(meta["xesam:title"]) || "",
            artist: [].concat(artists).join(", "),
            url: unpack(meta["xesam:url"]) || "",
            trackId: unpack(meta["mpris:trackid"]),
            length: Number(unpack(meta["mpris:length"]) || 0) / 1e6
        };
        let reported = Number(unpack(props.Position) || 0) / 1e6;
        let now = GLib.get_monotonic_time() / 1e6;
        let key = s.url + "|" + s.trackId + "|" + s.title;
        if (key !== this.trackKey) {
            this.trackKey = key;
            this.lines = readLyrics(s.url, s.artist, s.title);
            this.pos = reported;
        } else {
            let elapsed = this.state && this.state.status === "Playing" ? now - this.stamp : 0;
            this.pos = estimate(this.pos + elapsed, reported);
        }
        this.stamp = now;
        this.state = s;
        this._render();
    }

    _render() {
        let s = this.state;
        let playing = !!s && s.status === "Playing";
        this.playIcon.set_icon_name(playing ? "media-playback-pause-symbolic" : "media-playback-start-symbolic");
        let title = "~ Radio Lirik ~", time = "", prev = "", cur, next = "", progress = 0;
        if (!s) {
            cur = "Radio mati";
            next = "Tekan ▶ untuk menyalakan";
        } else {
            if (s.title) title = s.artist ? s.title + " — " + s.artist : s.title;
            time = s.title ? clock(this.pos) : "";
            if (s.length) progress = Math.min(1, this.pos / s.length);
            if (this.lines.length) {
                let i = currentLine(this.lines, this.pos + this.offset);
                prev = i > 0 ? this.lines[i - 1].text : "";
                cur = (i >= 0 ? this.lines[i].text : "") || "♪";
                next = i + 1 < this.lines.length ? this.lines[i + 1].text : "";
            } else {
                cur = s.title ? "" : "Pilih lagu di player";
            }
        }
        this._showEq(!!s && !!s.title && !this.lines.length);
        let volume = this._volume();
        if (volume !== null) {
            let percent = Math.round(volume * 100), now = GLib.get_monotonic_time() / 1e6;
            if (this.percent !== undefined && percent !== this.percent) this.volUntil = now + 2;
            this.percent = percent;
            if (now < this.volUntil) title = percent ? "Volume " + percent + "%" : "Volume 0% / bisu";
        }
        this.title.set_text(title);
        this.time.set_text(time);
        this.prevLine.set_text(prev);
        this.curLine.set_text(cur);
        this.nextLine.set_text(next);
        this.needle.set_position(this._u(141 + 276 * progress), this._u(128));
        this._turn(this.volKnob, volume === null ? 0 : volume);
        this._turn(this.tuneKnob, progress);
    }

    on_desklet_removed() {
        this._alive = false;
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this._stopEq();
        this._listen(false);
        this.mixer.close();
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new RadioDesklet(metadata, deskletId);
}
