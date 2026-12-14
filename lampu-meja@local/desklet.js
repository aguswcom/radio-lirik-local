const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Clutter = imports.gi.Clutter;
const Mainloop = imports.mainloop;
const Cairo = imports.cairo;

const UUID = "lampu-meja@local";
// koordinat layar 1366x768: kotak klik di kap lampu, dan kanvas cahaya
const HEAD = { x: 160, y: 320, w: 136, h: 100 };
const GLOW = { x: 100, y: 320, w: 300, h: 385 };

function scheduled(hour, on, off) {
    if (on === off) return false;
    return on < off ? hour >= on && hour < off : hour >= on || hour < off;
}

// Digambar dalam koordinat layar.
function drawLamp(cr, lit, power) {
    const opening = (rx, ry) => {
        cr.save();
        cr.translate(228.7, 397);
        cr.rotate(-0.223);
        cr.scale(rx, ry);
        cr.newSubPath();
        cr.arc(0, 0, 1, 0, 2 * Math.PI);
        cr.restore();
    };

    if (!lit) {
        // redupkan bohlam yang di wallpaper tergambar menyala
        opening(63, 11.5);
        cr.setSourceRGBA(0.30, 0.25, 0.21, 0.93);
        cr.fill();
        cr.newSubPath();
        cr.arc(225, 399, 11, 0, 2 * Math.PI);
        cr.setSourceRGBA(0.55, 0.51, 0.46, 0.9);
        cr.fill();
        return;
    }

    // kerucut cahaya, berlapis supaya tepinya lembut
    for (let k = 0; k < 4; k++) {
        let g = new Cairo.LinearGradient(0, 395, 0, 690);
        g.addColorStopRGBA(0, 1, 0.82, 0.35, Math.min(1, 0.11 * power));
        g.addColorStopRGBA(1, 1, 0.72, 0.25, Math.min(1, 0.035 * power));
        cr.moveTo(170 + k * 4, 411);
        cr.lineTo(289 - k * 4, 385);
        cr.lineTo(394 - k * 18, 668);
        cr.lineTo(150 + k * 16, 688);
        cr.closePath();
        cr.setSource(g);
        cr.fill();
    }

    // genangan cahaya di meja
    cr.save();
    cr.translate(272, 672);
    cr.scale(122, 30);
    let pool = new Cairo.RadialGradient(0, 0, 0, 0, 0, 1);
    pool.addColorStopRGBA(0, 1, 0.9, 0.55, Math.min(1, 0.55 * power));
    pool.addColorStopRGBA(1, 1, 0.75, 0.3, 0);
    cr.setSource(pool);
    cr.newSubPath();
    cr.arc(0, 0, 1, 0, 2 * Math.PI);
    cr.fill();
    cr.restore();

    // pendar di sekitar bohlam
    let halo = new Cairo.RadialGradient(232, 409, 3, 232, 409, 46);
    halo.addColorStopRGBA(0, 1, 0.96, 0.7, Math.min(1, 0.75 * power));
    halo.addColorStopRGBA(1, 1, 0.8, 0.3, 0);
    cr.setSource(halo);
    cr.newSubPath();
    cr.arc(232, 409, 46, 0, 2 * Math.PI);
    cr.fill();
}

class LampDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        for (let [key, prop] of [["auto", "auto"], ["on-hour", "onHour"], ["off-hour", "offHour"], ["brightness", "power"]])
            this.settings.bind(key, prop, () => this._changed());
        this.manual = null;
        this.lit = false;

        let k = global.ui_scale;
        let root = new St.Widget({ layout_manager: new Clutter.FixedLayout() });
        root.set_size(HEAD.w * k, HEAD.h * k);
        // Kanvas sengaja lebih besar dari desklet: cahaya tergambar, tetapi klik ke ikon tetap tembus.
        this.area = new St.DrawingArea();
        this.area.set_position((GLOW.x - HEAD.x) * k, (GLOW.y - HEAD.y) * k);
        this.area.set_size(GLOW.w * k, GLOW.h * k);
        this.area.connect("repaint", area => this._repaint(area));
        root.add_child(this.area);
        let button = new St.Button({ reactive: true });
        button.set_size(HEAD.w * k, HEAD.h * k);
        button.connect("clicked", () => this._toggle());
        root.add_child(button);
        this.setContent(root);

        this._update();
        this._timer = Mainloop.timeout_add_seconds(15, () => { this._update(); return true; });
    }

    on_desklet_added_to_desktop() {
        this.actor.set_position(HEAD.x * global.ui_scale, HEAD.y * global.ui_scale);
        this._draggable.inhibit = true;
    }

    _scheduled() {
        let d = GLib.DateTime.new_now_local();
        return scheduled(d.get_hour() + d.get_minute() / 60, this.onHour, this.offHour);
    }

    _update() {
        let plan = this.auto && this._scheduled();
        // pilihan manual gugur saat jadwal otomatis berganti
        if (this.manual && this.auto && this.manual.plan !== plan) this.manual = null;
        this.lit = this.manual ? this.manual.lit : plan;
        this.area.queue_repaint();
    }

    _toggle() {
        this.manual = { lit: !this.lit, plan: this.auto && this._scheduled() };
        this._update();
    }

    _changed() {
        this.manual = null;
        this._update();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / GLOW.w, h / GLOW.h);
        cr.translate(-GLOW.x, -GLOW.y);
        drawLamp(cr, this.lit, this.power);
        cr.$dispose();
    }

    on_desklet_removed() {
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new LampDesklet(metadata, deskletId);
}
