const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Mainloop = imports.mainloop;
const Cairo = imports.cairo;

const UUID = "globe-putar@local";
// globe.png berisi 360 bingkai berukuran 116x116, 19 per baris
const FRAMES = 360, SIZE = 116, COLS = 19;
// posisi pada layar 1366x768; bagian atas globe (15 px) berada di luar layar
const X = 946, HEIGHT = 101, CUT = 15;

function frameAt(seconds, period) {
    return Math.floor((seconds % period) / period * FRAMES) % FRAMES;
}

class GlobeDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.sheet = Cairo.ImageSurface.createFromPNG(metadata.path + "/globe.png");
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        this.settings.bind("period", "period");
        this.index = -1;

        this.area = new St.DrawingArea();
        this.area.set_size(SIZE * global.ui_scale, HEIGHT * global.ui_scale);
        this.area.connect("repaint", area => this._repaint(area));
        this.setContent(this.area);
        this._tick();
        this._timer = Mainloop.timeout_add(100, () => { this._tick(); return true; });
    }

    on_desklet_added_to_desktop() {
        this.actor.set_position(X * global.ui_scale, 0);
        this._draggable.inhibit = true;
    }

    _tick() {
        let next = frameAt(GLib.get_monotonic_time() / 1e6, this.period);
        if (next === this.index) return;
        this.index = next;
        this.area.queue_repaint();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / SIZE, h / HEIGHT);
        let col = this.index % COLS, row = Math.floor(this.index / COLS);
        cr.setSourceSurface(this.sheet, -col * SIZE, -row * SIZE - CUT);
        cr.rectangle(0, 0, SIZE, HEIGHT);
        cr.fill();
        cr.$dispose();
    }

    on_desklet_removed() {
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new GlobeDesklet(metadata, deskletId);
}
