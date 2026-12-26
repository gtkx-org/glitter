// A pointer that moves right after the press, or later, drags a widget that has a drag source out of a header bar. It moves
// the window from the empty area of the header bar, and from a widget whose drag source refuses the drag. The window is
// maximized, and a move restores it.
import Gdk from "gi://Gdk?version=4.0";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, holdButton, moveBy, moveTo, openWindow, run, until, wait } from "./lib.js";

const dragFrom = async (part, delay) => {
    const value = new GObject.Value();
    value.init(GObject.TYPE_STRING);
    value.set_string("text");
    const content = part === "source" ? Gdk.ContentProvider.new_for_value(value) : null;
    const source = new Gtk.DragSource({ content });
    let isDragged = false;
    source.connect("drag-begin", () => {
        isDragged = true;
    });
    const label = new Gtk.Label({ label: "Drag me" });
    label.add_controller(source);
    const empty = new Gtk.Box({ width_request: 100 });
    const titlebar = new Gtk.HeaderBar({ title_widget: new Gtk.Label({ label: "Title" }) });
    titlebar.pack_start(label);
    titlebar.pack_start(empty);
    const window = await openWindow(new Gtk.Box(), { titlebar });

    moveTo(part === "empty area" ? empty : label);
    await wait(100);
    holdButton(true);
    await wait(delay);
    moveBy(40, 40);
    await wait(200);
    for (let step = 0; step < 20; step++) {
        moveBy(5, 10);
        await wait(8);
    }
    await until(() => isDragged || !window.maximized, "a drag or a move begins");
    await wait(200);
    const result = { isDragged, isMoved: !window.maximized };
    holdButton(false);
    await drawFrames(window);
    window.destroy();
    return result;
};

run(async () => {
    for (const delay of [5, 150]) {
        const when = `${delay} ms after the press`;
        check(`a drag source, ${when}`, await dragFrom("source", delay), { isDragged: true, isMoved: false });
        check(`a drag source without content, ${when}`, await dragFrom("refusal", delay), { isDragged: false, isMoved: true });
        check(`the empty area, ${when}`, await dragFrom("empty area", delay), { isDragged: false, isMoved: true });
    }
});
