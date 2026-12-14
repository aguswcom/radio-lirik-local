const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Mainloop = imports.mainloop;
const ByteArray = imports.byteArray;
const Cairo = imports.cairo;

const UUID = "uap-kopi@local";

function parseStat(text) {
    let v = text.split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
    return { idle: v[3] + v[4], total: v.reduce((a, b) => a + b, 0) };
}

// Menggambar di kanvas 120 x 115; pangkal uap ada di bawah (bibir cangkir).
function drawSteam(cr, load, phase) {
    let heat = Math.max(0, Math.min(1, load / 100));
    let hot = Math.max(0, (heat - 0.8) / 0.2);
    let wisps = 1 + heat * 5; // helai terakhir muncul bertahap
    let order = [[60, 0], [44, 2.1], [76, 4.2], [52, 1.2], [68, 3.3], [60, 5.1]];
    for (let i = 0; i < order.length; i++) {
        let presence = Math.max(0, Math.min(1, wisps - i));
        if (presence === 0) continue;
        let [base, shift] = order[i];
        let height = (48 + heat * 62) * (i ? 0.85 + (i % 3) * 0.07 : 1);
        let sway = 5 + heat * 9;
        for (let layer of [[9, 0.22], [3.5, 0.65]]) {
            let alpha = layer[1] * presence * (0.65 + 0.35 * heat);
            let g = new Cairo.LinearGradient(0, 112, 0, 112 - height);
            g.addColorStopRGBA(0, 1, 1 - 0.28 * hot, 1 - 0.55 * hot, 0);
            g.addColorStopRGBA(0.3, 1, 1 - 0.28 * hot, 1 - 0.55 * hot, alpha);
            g.addColorStopRGBA(1, 1, 1, 1, 0);
            cr.setSource(g);
            cr.setLineWidth(layer[0] * (0.8 + 0.5 * heat));
            for (let k = 0; k <= 24; k++) {
                let t = k / 24;
                let x = base + sway * t * Math.sin(t * 7 - phase + shift);
                if (k === 0) cr.moveTo(x, 112);
                else cr.lineTo(x, 112 - t * height);
            }
            cr.stroke();
        }
    }
}

class SteamDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        this.cpu = 0;
        this.shown = 0;
        this.phase = 0;
        this.last = null;
        this.ticks = 0;
        this.settings.bind("scale", "scale", () => this._build());
        this.settings.bind("show-percent", "showPercent", () => this._build());
        this._build();
        this._sample();
        this._time = this._now();
        this._timer = Mainloop.timeout_add(50, () => { this._tick(); return true; });
    }

    _now() { return GLib.get_monotonic_time() / 1e6; }

    _build() {
        let k = this.scale * global.ui_scale;
        let box = new St.BoxLayout({ vertical: true });
        this.label = new St.Label({ text: "" });
        this.label.set_style("text-align: center; font-weight: bold; color: #5a2c0c; padding-top: 5px; font-size: " +
            (11 * this.scale) + "px;");
        this.area = new St.DrawingArea();
        this.area.set_size(Math.round(120 * k), Math.round(115 * k));
        this.area.connect("repaint", area => this._repaint(area));
        box.add_child(this.area);
        // angka di bawah uap, sehingga tampak menempel di badan cangkir
        if (this.showPercent) box.add_child(this.label);
        this.setContent(box);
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
    }

    _tick() {
        let now = this._now();
        let dt = Math.min(0.1, now - this._time);
        this._time = now;
        if (++this.ticks % 20 === 0) {
            this._sample();
            this.label.set_text("CPU " + Math.round(this.cpu) + "%");
        }
        this.shown += (this.cpu - this.shown) * Math.min(1, dt * 1.5);
        // fase diakumulasi supaya perubahan kecepatan tidak membuat uap melompat
        this.phase += dt * (1.5 + this.shown / 100 * 4.5);
        this.area.queue_repaint();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / 120, h / 115);
        drawSteam(cr, this.shown, this.phase);
        cr.$dispose();
    }

    on_desklet_removed() {
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new SteamDesklet(metadata, deskletId);
}
