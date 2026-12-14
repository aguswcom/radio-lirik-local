const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const Mainloop = imports.mainloop;
const Cairo = imports.cairo;

const UUID = "jendela-langit@local";
const WIDTH = 64, HEIGHT = 488;
// koordinat mengikuti wallpaper pada layar 1366x768
const PANES = [[0, 0, 58, 0, 58, 82, 0, 50], [0, 83, 58, 112, 58, 250, 0, 232], [0, 252, 58, 268, 58, 481, 0, 483]];
const LAMP = [[32, 395, 64, 378, 10], [35, 405, 80, 490, 9], [52, 408, 96, 490, 9]];

// [jam, merah, hijau, biru, pekat, bintang]
const DAY = [
    [0, 12, 20, 52, 0.86, 1], [5, 12, 20, 52, 0.86, 1], [5.5, 255, 150, 90, 0.35, 0.2],
    [6.5, 255, 160, 80, 0, 0], [16, 255, 160, 80, 0, 0], [16.5, 255, 150, 70, 0.25, 0],
    [17.5, 245, 110, 70, 0.42, 0], [18.25, 12, 20, 52, 0.86, 1], [24, 12, 20, 52, 0.86, 1]
];
const TEST_HOUR = { siang: 12, sore: 17.2, malam: 22 };

function sky(hour) {
    let i = 1;
    while (i < DAY.length - 1 && DAY[i][0] < hour) i++;
    let a = DAY[i - 1], b = DAY[i];
    let f = Math.max(0, Math.min(1, (hour - a[0]) / (b[0] - a[0])));
    let v = a.map((x, k) => x + (b[k] - x) * f);
    return { r: v[1] / 255, g: v[2] / 255, b: v[3] / 255, alpha: v[4], night: v[5] };
}

// kode cuaca WMO: gerimis, hujan, hujan lebat, badai petir
function isRain(code) {
    return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
}

// acak tetap, supaya posisi bintang tidak berubah-ubah
function noise(n) {
    let v = Math.sin(n * 91.7) * 4375.85;
    return v - Math.floor(v);
}

function drawWindow(cr, s, rain, t) {
    let { r, g, b, alpha } = s;
    if (rain && s.night < 0.5) {
        [r, g, b] = [0.41, 0.46, 0.51];
        alpha = Math.max(alpha, 0.62);
    }
    if (alpha < 0.01 && !rain) return;

    cr.save();
    for (let p of PANES) {
        cr.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) cr.lineTo(p[i], p[i + 1]);
        cr.closePath();
    }
    cr.clip();
    cr.setSourceRGBA(r, g, b, alpha);
    cr.paint();

    const dot = (x, y, radius, c, a) => {
        cr.newSubPath();
        cr.arc(x, y, radius, 0, 2 * Math.PI);
        cr.setSourceRGBA(c[0], c[1], c[2], a);
        cr.fill();
    };
    if (s.night > 0.05 && !rain) {
        for (let i = 0; i < 55; i++) {
            let twinkle = 0.65 + 0.35 * Math.sin(t * (1 + noise(i + 3) * 2) + i);
            dot(2 + noise(i) * 54, 2 + noise(i + 100) * 330, 0.5 + noise(i + 200) * 0.7, [1, 0.98, 0.86], s.night * twinkle);
        }
        dot(30, 30, 13, [1, 0.93, 0.67], 0.22 * s.night);
        dot(30, 30, 9, [1, 0.96, 0.78], s.night);
        dot(35, 26, 8, [0.06, 0.09, 0.22], s.night);
    }
    if (rain) {
        cr.setLineWidth(0.8);
        for (let i = 0; i < 90; i++) {
            let y = (noise(i + 300) * 500 + t * (150 + noise(i + 400) * 120)) % 500 - 10;
            let x = noise(i + 500) * 64;
            cr.moveTo(x, y);
            cr.lineTo(x - 2, y + 6 + noise(i) * 8);
            cr.setSourceRGBA(0.88, 0.93, 1, 0.35 + noise(i + 600) * 0.35);
            cr.stroke();
        }
        for (let i = 0; i < 40; i++)
            dot(2 + noise(i + 700) * 54, 2 + noise(i + 800) * 476, 1.1 + noise(i + 900) * 0.6, [0.92, 0.96, 1], 0.6);
    }

    // hapus bagian yang tertutup lengan lampu
    cr.setOperator(Cairo.Operator.CLEAR);
    cr.newSubPath();
    cr.arc(33, 395.5, 15.5, 0, 2 * Math.PI);
    cr.fill();
    for (let l of LAMP) {
        cr.setLineWidth(l[4]);
        cr.moveTo(l[0], l[1]);
        cr.lineTo(l[2], l[3]);
        cr.stroke();
    }
    cr.restore();
}

class WindowDesklet extends Desklet.Desklet {
    constructor(metadata, deskletId) {
        super(metadata, deskletId);
        this.settings = new Settings.DeskletSettings(this, UUID, deskletId);
        this.settings.bind("city", "city", () => this._cityChanged());
        this.settings.bind("weather", "weather", () => { this.checked = 0; this.area.queue_repaint(); });
        this.settings.bind("time", "time", () => this.area.queue_repaint());
        this._alive = true;
        this.place = null;
        this.raining = false;
        this.checked = 0;
        this.ticks = 0;

        this.area = new St.DrawingArea();
        this.area.set_size(WIDTH * global.ui_scale, HEIGHT * global.ui_scale);
        this.area.connect("repaint", area => this._repaint(area));
        this.setContent(this.area);
        this._timer = Mainloop.timeout_add(100, () => { this._tick(); return true; });
    }

    // Selalu menempel di pojok kiri atas dan tidak bisa tergeser.
    on_desklet_added_to_desktop() {
        this.actor.set_position(0, 0);
        this._draggable.inhibit = true;
    }

    _now() { return GLib.get_monotonic_time() / 1e6; }

    _hour() {
        if (this.time !== "auto") return TEST_HOUR[this.time];
        let d = GLib.DateTime.new_now_local();
        return d.get_hour() + d.get_minute() / 60;
    }

    _rain() {
        return this.weather === "hujan" || (this.weather === "auto" && this.raining);
    }

    _cityChanged() {
        this.place = null;
        this.raining = false;
        // tunggu sebentar supaya tidak mencari tiap huruf diketik
        this.checked = this._now() - 900 + 3;
    }

    _getJson(url, done) {
        try {
            let proc = Gio.Subprocess.new(["wget", "-q", "-O", "-", "--timeout=15", "--tries=1", url],
                Gio.SubprocessFlags.STDOUT_PIPE);
            proc.communicate_utf8_async(null, null, (p, res) => {
                if (!this._alive) return;
                try {
                    done(JSON.parse(p.communicate_utf8_finish(res)[1]));
                } catch (e) {
                    global.logError(UUID + ": cuaca tidak terbaca: " + e);
                }
            });
        } catch (e) {
            global.logError(UUID + ": " + e);
        }
    }

    _checkWeather() {
        let city = this.city.trim();
        if (!city) return;
        if (!this.place) {
            this._getJson("https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
                encodeURIComponent(city), data => {
                    if (city !== this.city.trim() || !data.results) return;
                    this.place = data.results[0];
                    this._checkWeather();
                });
            return;
        }
        this._getJson("https://api.open-meteo.com/v1/forecast?current=weather_code&latitude=" +
            this.place.latitude + "&longitude=" + this.place.longitude, data => {
                this.raining = isRain(data.current.weather_code);
                this.area.queue_repaint();
            });
    }

    _tick() {
        this.ticks++;
        if (this.weather === "auto" && (this.checked === 0 || this._now() - this.checked > 900)) {
            this.checked = this._now();
            this._checkWeather();
        }
        // hujan 10 fps, bintang 5 fps, selain itu cukup tiap 30 detik
        let night = sky(this._hour()).night > 0.05;
        if (this._rain() || (night && this.ticks % 2 === 0) || this.ticks % 300 === 0)
            this.area.queue_repaint();
    }

    _repaint(area) {
        let cr = area.get_context();
        let [w, h] = area.get_surface_size();
        cr.scale(w / WIDTH, h / HEIGHT);
        drawWindow(cr, sky(this._hour()), this._rain(), this._now() % 3600);
        cr.$dispose();
    }

    on_desklet_removed() {
        this._alive = false;
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new WindowDesklet(metadata, deskletId);
}
