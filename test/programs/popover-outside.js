// A popover stays at the nearest edge of the window when its parent is scrolled out of the window.
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, openWindow, run, until, wait } from "./lib.js";

run(async () => {
    const parent = new Gtk.Label({ label: "Parent", width_request: 100, height_request: 40 });
    const content = new Gtk.Fixed({ width_request: 4000, height_request: 4000 });
    content.put(parent, 2000, 2000);
    const view = new Gtk.ScrolledWindow({ child: content });
    const window = await openWindow(view);
    const popover = new Gtk.Popover({ child: new Gtk.Label({ label: "Popover" }), autohide: false, has_arrow: false });
    popover.set_parent(parent);
    const scroll = async (x, y) => {
        view.hadjustment.value = x;
        view.vadjustment.value = y;
        await drawFrames(window);
        await wait(200);
        const surface = popover.get_surface();
        return surface ? [surface.get_position_x(), surface.get_position_y()] : null;
    };

    await scroll(1700, 1700);
    popover.popup();
    await until(() => popover.get_mapped(), "the popover opens");
    const [x, y] = await scroll(1700, 1700);
    const above = await scroll(1700, 2500);
    check("above the window it keeps its column", above[0], x);
    check("above the window it is at the top", above[1] < 100, true);
    const left = await scroll(2500, 1700);
    check("beside the window it keeps its row", left[1], y);
    check("beside the window it is at the left", left[0] < 100, true);
    const below = await scroll(1700, 1000);
    check("below the window it keeps its column", below[0], x);
    check("below the window it is at the bottom", below[1] > 600, true);
    check("it comes back with its parent", await scroll(1700, 1700), [x, y]);
    popover.unparent();
    window.destroy();
});
