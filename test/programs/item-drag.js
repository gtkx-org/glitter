// In a list with a rubber band, a pointer that moves right after the press drags an item that has a drag source. The drag
// begins with a motion, because some compositors place its icon and find its target only then.
import Gdk from "gi://Gdk?version=4.0";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, holdButton, moveBy, moveTo, openWindow, run, until, wait } from "./lib.js";

const hasRubberBand = (view) => {
    for (let child = view.get_first_child(); child; child = child.get_next_sibling()) {
        if (child.get_css_name() === "rubberband") return true;
    }
    return false;
};

const dragItem = async (kind, hasSource, delay, steps) => {
    const rows = Gtk.StringList.new(Array.from({ length: 24 }, (_, index) => `Item ${index}`));
    const model = new Gtk.MultiSelection({ model: rows });
    const factory = new Gtk.SignalListItemFactory();
    const labels = [];
    let isDragged = false;
    factory.connect("setup", (_, item) => {
        const label = new Gtk.Label({ width_request: 120, height_request: 60 });
        if (hasSource) {
            const value = new GObject.Value();
            value.init(GObject.TYPE_STRING);
            value.set_string("item");
            const source = new Gtk.DragSource({ actions: Gdk.DragAction.COPY, content: Gdk.ContentProvider.new_for_value(value) });
            source.connect("drag-begin", () => {
                isDragged = true;
            });
            label.add_controller(source);
        }
        item.set_child(label);
    });
    factory.connect("bind", (_, item) => {
        item.child.set_label(item.item.string);
        labels[item.position] = item.child;
    });
    const view = new kind({ model, factory, enable_rubberband: true });
    const window = await openWindow(new Gtk.ScrolledWindow({ child: view }));

    moveTo(labels[1]);
    await wait(100);
    holdButton(true);
    await wait(delay);
    for (let step = 0; step < steps; step++) {
        moveBy(200 / steps, 160 / steps);
        await wait(8);
    }
    await wait(200);
    const beganEarly = isDragged || hasRubberBand(view);
    moveBy(1, 1);
    await until(() => isDragged || hasRubberBand(view), "a drag or a rubber band begins");
    await drawFrames(window);
    const result = { isDragged, hasRubberBand: hasRubberBand(view), beganEarly };
    holdButton(false);
    await drawFrames(window);
    window.destroy();
    return result;
};

run(async () => {
    for (const kind of [Gtk.GridView, Gtk.ListView]) {
        for (const delay of [5, 90, 150]) {
            for (const steps of [1, 20]) {
                const how = `${kind.$gtype.name}, ${delay} ms after the press, ${steps === 1 ? "in one step" : "smoothly"}`;
                const { beganEarly, ...result } = await dragItem(kind, true, delay, steps);
                check(how, result, { isDragged: true, hasRubberBand: false });
                if (delay === 5 && steps === 1) check(`${how}, then without a motion`, beganEarly, false);
            }
        }
        const how = `${kind.$gtype.name}, an item without a drag source`;
        check(how, await dragItem(kind, false, 5, 20), { isDragged: false, hasRubberBand: true, beganEarly: true });
    }
});
