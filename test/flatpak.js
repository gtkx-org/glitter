#!/usr/bin/env -S gjs -m
// An application on the libraries of its Flatpak, with the input methods of the runtime.
import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GtkSource from "gi://GtkSource?version=5";
import Pango from "gi://Pango";
import PangoCairo from "gi://PangoCairo";
import Shumate from "gi://Shumate?version=1.0";
import System from "system";
import Vte from "gi://Vte?version=3.91";

const check = (isTrue, message) => {
    if (!isTrue) {
        printerr(`failed: ${message}`);
        System.exit(1);
    }
};

const ellipsizedHeight = (lineHeight) => {
    const layout = Pango.Layout.new(PangoCairo.FontMap.get_default().create_context());
    const attributes = Pango.AttrList.new();
    attributes.insert(Pango.attr_line_height_new_absolute(lineHeight * Pango.SCALE));
    layout.set_attributes(attributes);
    layout.set_font_description(Pango.FontDescription.from_string("Sans 20px"));
    layout.set_text("A label with a long text", -1);
    layout.set_ellipsize(Pango.EllipsizeMode.END);
    layout.set_width(100 * Pango.SCALE);
    return layout.get_pixel_size()[1];
};

const app = new Adw.Application({ application_id: "org.gtkx.GlitterTest", flags: Gio.ApplicationFlags.NON_UNIQUE });
app.connect("activate", () => {
    const content = new Adw.ToolbarView({ content: new GtkSource.View() });
    content.add_top_bar(new Shumate.SimpleMap());
    content.add_bottom_bar(new Vte.Terminal());
    const window = new Adw.ApplicationWindow({ application: app, content });
    window.present();
    window.get_frame_clock().connect("after-paint", () => {
        const [, maps] = GLib.file_get_contents("/proc/self/maps");
        const text = new TextDecoder().decode(maps);
        const files = new Set(text.split("\n").map((line) => line.slice(line.indexOf("/"))));
        const libraries = [...files].filter((file) => /\/lib(?:gtk-4|gtksourceview-5|adwaita-1|cairo[\w-]*|pango\w*-1\.0|shumate-1\.0|vte-2\.91-gtk4)\.so/.test(file));
        check(libraries.length === 11, `loads ${libraries.join(" ")}`);
        check(libraries.every((library) => library.startsWith("/app/lib/")), `loads ${libraries.join(" ")}`);
        check(ellipsizedHeight(16) === 16, "an ellipsized line has the line height that was set");
        check(text.includes("/libim-ibus.so"), "loads the input method of the runtime");
        print(`ok: ${libraries.join(" ")}`);
        app.quit();
    });
});
app.run([]);
