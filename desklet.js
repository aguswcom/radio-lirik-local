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

const UUID = "radio-lirik@local";
const PATH = "/org/mpris/MediaPlayer2";
const PLAYER = "org.mpris.MediaPlayer2.Player";
const PROPS = "org.freedesktop.DBus.Properties";
const BARS = 24;
const SEGMENTS = 10;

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

    _knob(cx, onScroll) {
        let knob = this._place(new St.Widget({ reactive: true }), cx - 19, 129, 38, 38);
        knob.connect("scroll-event", (actor, event) => {
            let d = event.get_scroll_direction();
            if (d === Clutter.ScrollDirection.UP) onScroll(1);
            else if (d === Clutter.ScrollDirection.DOWN) onScroll(-1);
            return Clutter.EVENT_STOP;
        });
        let dot = new St.Widget();
        dot.set_style("background-color: #ffe4a8; border-radius: 4px;");
        return this._place(dot, cx - 2, 137, 4, 4);
    }

    _turn(dot, cx, fraction) {
        let a = (-135 + 270 * Math.min(1, Math.max(0, fraction))) * Math.PI / 180;
        dot.set_position(this._u(cx + 9 * Math.sin(a) - 2), this._u(148 - 9 * Math.cos(a) - 2));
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

        this.volDot = this._knob(71, step => this._setVolume(step * 0.05));
        this.tuneDot = this._knob(489, step => this._seekTo(
            this.state && this.state.length ? (this.pos + step * 5) / this.state.length : 0));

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

    // Animasi hiasan: tidak membaca suara asli dari player.
    _animate() {
        let playing = !!this.state && this.state.status === "Playing";
        this.levels = this.levels.map((old, i) => {
            let target = playing ? Math.random() * (1 - 0.45 * i / BARS) : 0;
            return target > old ? target : old * 0.75 + target * 0.25;
        });
        this.eq.queue_repaint();
    }

    _showEq(show) {
        if (show) {
            this.eq.show();
            if (!this._eqTimer)
                this._eqTimer = Mainloop.timeout_add(100, () => { this._animate(); return true; });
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

    _setVolume(delta) {
        if (!this.state) return;
        let v = Math.min(1, Math.max(0, this.state.volume + delta));
        this.state.volume = v;
        this._dbus(PROPS, "Set", new GLib.Variant("(ssv)",
            [PLAYER, "Volume", new GLib.Variant("d", v)]));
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
        this.title.set_text(title);
        this.time.set_text(time);
        this.prevLine.set_text(prev);
        this.curLine.set_text(cur);
        this.nextLine.set_text(next);
        this.needle.set_position(this._u(141 + 276 * progress), this._u(128));
        this._turn(this.volDot, 71, s ? s.volume : 0);
        this._turn(this.tuneDot, 489, progress);
    }

    on_desklet_removed() {
        this._alive = false;
        if (this._timer) Mainloop.source_remove(this._timer);
        this._timer = null;
        this._stopEq();
        this.settings.finalize();
    }
}

function main(metadata, deskletId) {
    return new RadioDesklet(metadata, deskletId);
}
