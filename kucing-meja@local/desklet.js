const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const Mainloop = imports.mainloop;
const ByteArray = imports.byteArray;

const UUID = "kucing-meja@local";

function parseStat(text) {
    let v = text.split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
    return { idle: v[3] + v[4], total: v.reduce((a, b) => a + b, 0) };
}

function mood(cpu, music, petted, quietSeconds) {
    if (petted) return "happy";
    if (cpu > 70) return "surprised";
    if (music) return "dance";
    return quietSeconds >= 20 ? "sleep" : "sit";
}

// Menggambar di kanvas 130 x 110.
// Tenaga (RMS) potongan audio PCM 16-bit little-endian.
function loudness(bytes) {
    let sum = 0, n = bytes.length >> 1;
    for (let i = 0; i < n; i++) {
        let v = bytes[2 * i] | (bytes[2 * i + 1] << 8);
        if (v > 32767) v -= 65536;
        sum += v * v;
    }
    return n ? Math.sqrt(sum / n) : 0;
}

// Hentakan = suara yang tiba-tiba lebih keras dari rata-rata; kepala ganti arah.
function follow(b, rms, now) {
    b.peak = Math.max(rms, b.peak * 0.995, 600);
    let level = rms / b.peak;
    if (rms > 600 && rms > b.avg * 1.25 && now - b.last > 0.28) {
        b.side = -b.side;
        b.last = now;
        b.bounce = 6 * level;
    } else {
        b.bounce *= 0.75;
    }
    b.avg = b.avg * 0.9 + rms * 0.1;
    b.level = Math.max(level, b.level * 0.97);
    return b;
}

function newBeat() {
    return { peak: 600, avg: 0, side: 1, last: 0, bounce: 0, level: 0 };
}

function newPose() {
    return { sway: 0, vSway: 0, bounce: 0, vBounce: 0, wag: 0, vWag: 0, level: 0 };
}

// Gerak pegas: menuju sasaran dengan awalan dan akhiran yang lembut.
function glide(p, beat, now, dt) {
    let sway = beat ? beat.side * 6 * beat.level : 4 * Math.sin(now * 3.5);
    let spring = (key, speed, target, k, d) => {
        p[speed] += ((target - p[key]) * k - p[speed] * d) * dt;
        p[key] += p[speed] * dt;
    };
    spring("sway", "vSway", sway, 55, 12);
    spring("bounce", "vBounce", beat ? beat.bounce * 0.6 : 0, 120, 18);
    spring("wag", "vWag", p.sway * 1.8, 30, 8); // ekor menyusul belakangan
    p.level = beat ? beat.level : 1;
    return p;
}

const ORANGE = [0.70, 0.38, 0.12], BLACK = [0.13, 0.11, 0.12], WHITE = [0.95, 0.93, 0.89];
const BROWN = [0.28, 0.17, 0.11], YELLOW = [0.96, 0.78, 0.16], BLUE = [0.25, 0.55, 0.85];

// fur = bulu dasar, belly = dada, muzzle = moncong, paw = kaki, patches = belang [kiri, kanan]
const SKINS = {
    mujair: { fur: [0.53, 0.47, 0.37], belly: [0.85, 0.80, 0.68], mujair: [0.17, 0.13, 0.09], iris: [0.72, 0.80, 0.28] },
    oren: { fur: ORANGE, belly: [0.93, 0.79, 0.58], stripes: [0.27, 0.12, 0.04] },
    hitam: { fur: BLACK, belly: [0.24, 0.21, 0.22], iris: YELLOW },
    putih: { fur: WHITE, belly: [1, 0.99, 0.97] },
    sapi: { fur: WHITE, belly: [1, 0.99, 0.97], patches: [BLACK, BLACK], tail: BLACK, oneEye: true },
    telon: { fur: WHITE, belly: [1, 0.99, 0.97], patches: [ORANGE, BLACK], tail: ORANGE },
    abu: { fur: [0.47, 0.49, 0.53], belly: [0.82, 0.83, 0.85], stripes: [0.26, 0.28, 0.32], iris: YELLOW },
    siam: { fur: [0.89, 0.79, 0.63], belly: [0.96, 0.90, 0.78], muzzle: BROWN, paw: BROWN, ear: BROWN,
        tail: BROWN, iris: BLUE }
};

function isDark(c) { return c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1 < 0.3; }

function drawCat(cr, state, frame, pose, skinName) {
    const skin = SKINS[skinName] || SKINS.oren;
    const fur = skin.fur, cream = skin.belly, pink = [0.82, 0.39, 0.40], dark = [0.20, 0.09, 0.04];
    const muzzle = skin.muzzle || cream, paw = skin.paw || cream, patches = skin.patches;
    const paint = c => { cr.setSourceRGB(c[0], c[1], c[2]); };
    const oval = (x, y, rx, ry, c) => {
        cr.save(); cr.translate(x, y); cr.scale(rx, ry);
        cr.newSubPath(); cr.arc(0, 0, 1, 0, 2 * Math.PI);
        cr.restore(); paint(c); cr.fill();
    };
    const line = (points, c, width) => {
        paint(c); cr.setLineWidth(width); cr.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) cr.lineTo(points[i], points[i + 1]);
        cr.stroke();
    };
    const shape = (points, c) => {
        cr.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) cr.lineTo(points[i], points[i + 1]);
        cr.closePath(); paint(c); cr.fill();
    };

    const asleep = state === "sleep";
    const moving = state === "dance" && pose;
    const sway = moving ? pose.sway : 0;
    const breath = Math.sin(frame * 0.2) * (asleep ? 1.5 : 0.5);
    const wag = moving ? pose.wag : asleep ? 0 : Math.sin(frame * (state === "surprised" ? 1.2 : 0.35)) * 10;

    oval(65, 103, 46, 5, [0.35, 0.17, 0.05]);

    // ekor
    paint(skin.tail || fur); cr.setLineWidth(9);
    cr.moveTo(88, 94);
    if (asleep) cr.curveTo(108, 100, 70, 104, 44, 98);
    else cr.curveTo(120, 100, 112 + wag, 70, 104 + wag, 58);
    cr.stroke();
    const tail = asleep ? [88, 94, 108, 100, 70, 104, 44, 98] : [88, 94, 120, 100, 112 + wag, 70, 104 + wag, 58];
    const along = (t, i) => (1 - t) ** 3 * tail[i] + 3 * (1 - t) ** 2 * t * tail[i + 2] +
        3 * (1 - t) * t * t * tail[i + 4] + t ** 3 * tail[i + 6];
    if (skin.mujair)
        for (let t of [0.36, 0.56, 0.76]) oval(along(t, 0), along(t, 1), 4.6, 3, skin.mujair);
    oval(tail[6], tail[7], 4.5, 4.5, skin.mujair || skin.tail || fur);

    // badan
    oval(65 + sway * 0.3, asleep ? 86 : 79, asleep ? 36 : 27, (asleep ? 17 : 24) + breath, fur);
    if (patches) {
        if (asleep) {
            oval(45, 84, 10, 8, patches[0]);
            oval(85, 88, 10, 7, patches[1]);
        } else {
            oval(49 + sway * 0.3, 73, 8, 11, patches[0]);
            oval(81 + sway * 0.3, 87, 8, 9, patches[1]);
        }
    }
    if (skin.mujair) {
        if (asleep) {
            for (let x of [36, 46, 84, 94]) {
                let top = 86 - (17 + breath) * Math.sqrt(1 - ((x - 65) / 36) ** 2);
                line([x, top + 1, x + 2, top + 7, x + 1, top + 13], skin.mujair, 3);
            }
        } else {
            for (let side of [-1, 1])
                for (let [y, edge] of [[68, 22], [78, 26], [88, 24]])
                    line([65 + sway * 0.3 + side * edge, y, 65 + sway * 0.3 + side * 17, y + 3,
                        65 + sway * 0.3 + side * 11, y + 3], skin.mujair, 3);
        }
    }
    if (!asleep) oval(65 + sway * 0.4, 85, 14, 17, cream);
    oval(52, 99, 9, 5, paw);
    oval(78, 99, 9, 5, paw);

    const hx = 65 + sway, hy = asleep ? 76 + breath : 46 + (moving ? pose.bounce : 0);
    shape([hx - 24, hy - 8, hx - 21, hy - 32, hx - 6, hy - 19], skin.ear || (patches ? patches[0] : fur));
    shape([hx + 24, hy - 8, hx + 21, hy - 32, hx + 6, hy - 19], skin.ear || (patches ? patches[1] : fur));
    shape([hx - 20, hy - 14, hx - 19, hy - 26, hx - 11, hy - 19], pink);
    shape([hx + 20, hy - 14, hx + 19, hy - 26, hx + 11, hy - 19], pink);
    oval(hx, hy, 27, 22, fur);
    if (patches) {
        oval(hx - 13, hy - 6, 11, 11, patches[0]);
        if (skin.oneEye) oval(hx + 12, hy - 13, 8, 6, patches[1]);
        else oval(hx + 13, hy - 6, 11, 11, patches[1]);
    }
    if (skin.stripes)
        for (let dx of [-7, 0, 7]) line([hx + dx, hy - 21, hx + dx, hy - 14], skin.stripes, 2.5);
    if (skin.mujair) {
        line([hx - 10, hy - 11, hx - 7, hy - 19, hx, hy - 12, hx + 7, hy - 19, hx + 10, hy - 11], skin.mujair, 2.5);
        for (let side of [-1, 1]) {
            line([hx + side * 26, hy - 1, hx + side * 19, hy + 2], skin.mujair, 2.5);
            line([hx + side * 24, hy + 8, hx + side * 17, hy + 8], skin.mujair, 2.5);
        }
    }
    oval(hx, hy + 9, 13, 9, muzzle);
    const onMuzzle = isDark(muzzle) ? [0.85, 0.70, 0.66] : dark;

    const blink = state === "sit" && frame % 30 < 2;
    for (let side of [-1, 1]) {
        let ex = hx + side * 11, ey = hy - 2;
        // warna di bawah mata menentukan warna garis mata dan perlu tidaknya iris terang
        let under = patches && !(skin.oneEye && side > 0) ? patches[side < 0 ? 0 : 1] : fur;
        let stroke = isDark(under) ? YELLOW : dark;
        let iris = skin.iris || (isDark(under) ? YELLOW : null);
        if (asleep || blink) line([ex - 5, ey, ex, ey + 2, ex + 5, ey], stroke, 2);
        else if (state === "happy" || state === "dance") line([ex - 5, ey + 2, ex, ey - 3, ex + 5, ey + 2], stroke, 2.5);
        else {
            let big = state === "surprised";
            if (big) {
                oval(ex, ey, 7, 7, [1, 1, 1]);
                oval(ex, ey, 2.5, 2.5, dark);
            } else {
                if (iris) oval(ex, ey, 5.5, 6, iris);
                oval(ex, ey, iris ? 2.5 : 4.5, iris ? 4.5 : 5.5, dark);
                oval(ex + 1.5, ey - 2, 1.3, 1.3, [1, 1, 1]);
            }
        }
        for (let k of [-3, 3])
            line([hx + side * 15, hy + 8 + k / 2, hx + side * 36, hy + 8 + k], [0.93, 0.88, 0.80], 1);
    }
    shape([hx - 3, hy + 4, hx + 3, hy + 4, hx, hy + 8], pink);
    if (state === "surprised") oval(hx, hy + 13, 3, 4, onMuzzle);
    else line([hx - 5, hy + 11, hx - 2, hy + 13, hx, hy + 8, hx + 2, hy + 13, hx + 5, hy + 11], onMuzzle, 1.3);

    const rise = frame % 20;
    if (asleep) {
        for (let k = 0; k < 2; k++) {
            let y = 46 - ((frame + k * 10) % 20), x = 96 + k * 9, s = 4 + k * 2;
            line([x, y, x + s, y, x, y + s, x + s, y + s], [1, 1, 1], 2);
        }
    } else if (state === "dance" && (!moving || pose.level > 0.1)) {
        let y = 34 - rise;
        oval(108, y + 12, 4, 3, dark);
        line([112, y + 12, 112, y, 119, y + 4], dark, 2);
    } else if (state === "happy") {
        let x = 108, y = 36 - rise;
        cr.moveTo(x, y + 12);
        cr.curveTo(x - 16, y + 1, x - 6, y - 7, x, y + 1);
        cr.curveTo(x + 6, y - 7, x + 16, y + 1, x, y + 12);
        paint(pink); cr.fill();
    }
}

class CatDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        this.settings.bind("scale", "scale", () => this._resize());
        this.settings.bind("player", "player");
        this.settings.bind("skin", "skin", () => this.area && this.area.queue_repaint());
        this.settings.bind("follow-audio", "followAudio");
        this.proc = null;
        this.beat = null;
        this.noAudio = false;
        this.pose = newPose();
        this._motion = null;
        this.frame = 0;
        this.cpu = 0;
        this.music = false;
        this.petUntil = 0;
        this.quietSince = null;
        this.last = null;
        this._alive = true;

        this.area = new St.DrawingArea();
        this.area.connect("repaint", area => this._repaint(area));
        this._resize();
        this.setContent(this.area);
        this._timer = Mainloop.timeout_add(150, () => { this._tick(); return true; });
    }

    _now() { return GLib.get_monotonic_time() / 1e6; }

    _resize() {
        let k = this.scale * global.ui_scale;
        this.area.set_size(Math.round(130 * k), Math.round(110 * k));
        this.area.queue_repaint();
    }

    _sample() {
        try {
            let now = parseStat(ByteArray.toString(GLib.file_get_contents("/proc/stat")[1]));
            if (this.last && now.total > this.last.total)
                this.cpu = 100 * (1 - (now.idle - this.last.idle) / (now.total - this.last.total));
            this.last = now;
        } catch (e) {
            global.logError(UUID + ": " + e);
        }
        Gio.DBus.session.call("org.mpris.MediaPlayer2." + this.player, "/org/mpris/MediaPlayer2",
            "org.freedesktop.DBus.Properties", "Get",
            new GLib.Variant("(ss)", ["org.mpris.MediaPlayer2.Player", "PlaybackStatus"]),
            null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null, (bus, res) => {
                if (!this._alive) return;
                try {
                    this.music = bus.call_finish(res).deep_unpack()[0].deep_unpack() === "Playing";
                } catch (e) {
                    this.music = false; // player tidak berjalan
                }
            });
    }

    // Membaca suara yang sedang keluar dari speaker (bukan mikrofon), hanya saat musik diputar.
    _listen(on) {
        if (!on) {
            if (this.proc) this.proc.force_exit();
            this.proc = null;
            this.beat = null;
            return;
        }
        if (this.proc || this.noAudio) return;
        try {
            this.proc = Gio.Subprocess.new(["parec", "-d", "@DEFAULT_MONITOR@", "--format=s16le",
                "--rate=8000", "--channels=1", "--latency-msec=50"],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            this.noAudio = true; // parec tidak ada: pakai goyang biasa
            global.logError(UUID + ": " + e);
            return;
        }
        this._read(this.proc, newBeat());
    }

    _read(proc, beat) {
        proc.get_stdout_pipe().read_bytes_async(800, GLib.PRIORITY_DEFAULT, null, (stream, res) => {
            let data = null;
            try { data = stream.read_bytes_finish(res).get_data(); } catch (e) { global.logError(UUID + ": " + e); }
            if (!this._alive || proc !== this.proc) return;
            if (!data || !data.length) {
                // perekaman berhenti sendiri: kembali ke goyang biasa
                this.noAudio = true;
                this._listen(false);
                return;
            }
            this.beat = follow(beat, loudness(data), this._now());
            this._read(proc, beat);
        });
    }

    // Pewaktu cepat (30 fps), hanya berjalan saat musik diputar.
    _animate(on) {
        if (on && !this._motion) {
            let before = this._now();
            this._motion = Mainloop.timeout_add(33, () => {
                let now = this._now();
                glide(this.pose, this.beat, now, Math.min(0.05, now - before));
                before = now;
                this.area.queue_repaint();
                return true;
            });
        } else if (!on && this._motion) {
            Mainloop.source_remove(this._motion);
            this._motion = null;
            this.pose = newPose();
        }
    }

    _state() {
        let now = this._now();
        let quiet = this.quietSince === null ? 0 : now - this.quietSince;
        return mood(this.cpu, this.music, now < this.petUntil, quiet);
    }

    _tick() {
        this.frame++;
        if (this.frame % 7 === 0) {
            this._sample();
            if (this.cpu < 15 && !this.music) {
                if (this.quietSince === null) this.quietSince = this._now();
            } else {
                this.quietSince = null;
            }
            if (!this.music) this.noAudio = false;
            this._listen(this.music && this.followAudio);
            this._animate(this.music);
        }
        this.area.queue_repaint();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / 130, h / 110);
        drawCat(cr, this._state(), this.frame, this.pose, this.skin);
        cr.$dispose();
    }

    on_desklet_clicked() {
        this.petUntil = this._now() + 4;
        this.quietSince = null;
    }

    on_desklet_removed() {
        this._alive = false;
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this._listen(false);
        this._animate(false);
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new CatDesklet(metadata, deskletId);
}
