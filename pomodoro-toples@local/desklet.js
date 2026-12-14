const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const Main = imports.ui.main;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Clutter = imports.gi.Clutter;
const Mainloop = imports.mainloop;
const Util = imports.misc.util;

const UUID = "pomodoro-toples@local";

// Sesi setelah `phase` selesai; `done` = jumlah sesi fokus yang sudah tuntas.
function nextPhase(phase, done) {
    if (phase !== "focus") return "focus";
    return done > 0 && done % 4 === 0 ? "long" : "short";
}

function clock(seconds) {
    let s = Math.max(0, Math.ceil(seconds));
    return ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
}

// Menggambar di kanvas 100 x 128. left = sisa waktu (1 penuh, 0 habis).
function drawJar(cr, left, phase, running, frame, dots) {
    const wood = [0.45, 0.23, 0.08], brass = [0.82, 0.62, 0.24];
    const sand = phase === "focus" ? [0.82, 0.18, 0.12] : [0.25, 0.62, 0.25];
    const fill = (c, a) => { cr.setSourceRGBA(c[0], c[1], c[2], a === undefined ? 1 : a); };
    const poly = (p, c, a) => {
        cr.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) cr.lineTo(p[i], p[i + 1]);
        cr.closePath(); fill(c, a); cr.fill();
    };
    const box = (x, y, w, h, r) => {
        cr.newSubPath();
        cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
        cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
        cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
        cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
        cr.closePath();
    };

    // kaca
    box(8, 18, 84, 106, 18); fill([1, 1, 1], 0.38); cr.fill();
    box(8, 18, 84, 106, 18); fill([1, 1, 1], 0.9); cr.setLineWidth(2); cr.stroke();

    // jam pasir
    poly([28, 29, 72, 29, 51.5, 61, 72, 93, 28, 93, 48.5, 61], [1, 0.97, 0.9], 0.75);
    let top = 32 * Math.sqrt(left);
    if (top > 0.3) {
        let half = 1.5 + 20.5 * top / 32;
        poly([50 - half, 61 - top, 50 + half, 61 - top, 51.5, 61, 48.5, 61], sand);
    }
    let low = 32 * (1 - Math.sqrt(left));
    if (low > 0.3) {
        let half = 22 - 20.5 * low / 32;
        poly([28, 93, 72, 93, 50 + half, 93 - low, 50 - half, 93 - low], sand);
    }
    if (running && left > 0) {
        for (let y = 61 + (frame % 4); y < 92 - low; y += 4)
            poly([49.3, y, 50.7, y, 50.7, y + 2, 49.3, y + 2], sand);
    }
    for (let y of [25, 93]) { box(24, y, 52, 5, 2); fill(wood); cr.fill(); }

    // pantulan kaca
    box(14, 30, 4, 62, 2); fill([1, 1, 1], 0.55); cr.fill();

    // label kertas untuk waktu
    box(22, 101, 56, 18, 4); fill([0.98, 0.9, 0.68]); cr.fill();

    // tutup dan penghitung sesi
    box(16, 5, 68, 15, 4); fill(wood); cr.fill();
    box(14, 17, 72, 4, 2); fill(brass); cr.fill();
    for (let i = 0; i < 4; i++) {
        cr.newSubPath();
        cr.arc(32 + i * 12, 11.5, 3.2, 0, 2 * Math.PI);
        fill(i < dots ? [0.95, 0.25, 0.15] : [1, 0.9, 0.72], i < dots ? 1 : 0.45);
        cr.fill();
    }
}

class PomodoroDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        for (let [key, prop] of [["focus", "focusMin"], ["short-break", "shortMin"], ["long-break", "longMin"]])
            this.settings.bind(key, prop, () => this._durationChanged());
        this.settings.bind("sound", "sound");
        this.settings.bind("scale", "scale", () => this._build());
        this.alarm = metadata.path + "/alarm.wav";
        this.frame = 0;
        this._resetAll();
        this._build();
        this._menu.addAction("Ulangi sesi ini", () => this._load(this.phase));
        this._menu.addAction("Lewati sesi ini", () => this._load(nextPhase(this.phase, this.done)));
        this._menu.addAction("Tes bunyi", () => this._playAlarm());
        this._menu.addAction("Reset semua", () => { this._resetAll(); this._render(); });
        this._timer = Mainloop.timeout_add(200, () => { this._tick(); return true; });
    }

    _now() { return GLib.get_monotonic_time() / 1e6; }

    _length(phase) {
        return 60 * (phase === "focus" ? this.focusMin : phase === "short" ? this.shortMin : this.longMin);
    }

    _load(phase) {
        this.phase = phase;
        this.total = this._length(phase);
        this.remaining = this.total;
        this.running = false;
        this._render();
    }

    _resetAll() {
        this.done = 0;
        this.phase = "focus";
        this.total = this._length("focus");
        this.remaining = this.total;
        this.running = false;
    }

    // Perubahan lama sesi hanya berlaku langsung bila sesi belum dimulai.
    _durationChanged() {
        if (!this.running && this.remaining === this.total) this._load(this.phase);
    }

    _build() {
        let k = this.scale * global.ui_scale;
        let px = n => Math.round(n * k);
        let root = new St.Widget({ layout_manager: new Clutter.FixedLayout() });
        root.set_size(px(100), px(128));
        this.area = new St.DrawingArea();
        this.area.set_size(px(100), px(128));
        this.area.connect("repaint", area => this._repaint(area));
        root.add_child(this.area);
        this.label = new St.Label({ text: "" });
        this.label.set_style("text-align: center; font-family: monospace; font-weight: bold; " +
            "color: #3a1c0a; font-size: " + (12 * this.scale) + "px;");
        this.label.set_position(px(22), px(103));
        this.label.set_size(px(56), px(16));
        root.add_child(this.label);
        // Tombol di atas badan toples menelan klik, sehingga Cinnamon tidak memulai geser.
        // Untuk memindahkan desklet, seret tutupnya.
        let button = new St.Button({ reactive: true });
        button.set_position(0, px(22));
        button.set_size(px(100), px(106));
        button.connect("clicked", () => this._toggle());
        root.add_child(button);
        this.setContent(root);
        this._render();
    }

    _render() {
        if (!this.label) return;
        let paused = !this.running && this.remaining < this.total;
        this.label.set_text(paused && this.frame % 6 < 3 ? "JEDA" : clock(this.remaining));
        this.area.queue_repaint();
    }

    _tick() {
        this.frame++;
        if (this.running) {
            this.remaining = this.end - this._now();
            if (this.remaining <= 0) this._finish();
        }
        this._render();
    }

    _finish() {
        let ended = this.phase;
        if (ended === "focus") this.done++;
        this._load(nextPhase(ended, this.done));
        if (ended === "focus") {
            Main.notify("Toples Pomodoro", "Fokus selesai. Istirahat " + Math.round(this.total / 60) + " menit.");
            this._start();
        } else {
            Main.notify("Toples Pomodoro", "Istirahat selesai. Klik toples untuk fokus lagi.");
        }
        if (this.sound) this._playAlarm();
    }

    _playAlarm() {
        Util.spawn(["paplay", this.alarm]);
    }

    _start() {
        this.running = true;
        this.end = this._now() + this.remaining;
    }

    _toggle() {
        if (this.running) {
            this.remaining = this.end - this._now();
            this.running = false;
        } else {
            this._start();
        }
        this._render();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / 100, h / 128);
        let dots = this.done % 4 || (this.phase === "long" ? 4 : 0);
        let left = Math.max(0, Math.min(1, this.remaining / this.total));
        drawJar(cr, left, this.phase, this.running, this.frame, dots);
        cr.$dispose();
    }

    on_desklet_removed() {
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new PomodoroDesklet(metadata, deskletId);
}
