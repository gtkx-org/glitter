// A list that scrolls to a row before it has a size ends up where it does with a size.
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, openWindow, run, until } from "./lib.js";

const VIEWS = {
    list: (model, factory) => new Gtk.ListView({ model, factory }),
    grid: (model, factory) => new Gtk.GridView({ model, factory, max_columns: 1 }),
    columns: (model, factory) => {
        const view = new Gtk.ColumnView({ model });
        view.append_column(new Gtk.ColumnViewColumn({ factory }));
        return view;
    },
};
const ACTIONS = {
    "grab_focus()": (view) => view.grab_focus(),
    "scroll_to()": (view, row) =>
        view instanceof Gtk.ColumnView
            ? view.scroll_to(row, null, Gtk.ListScrollFlags.FOCUS, null)
            : view.scroll_to(row, Gtk.ListScrollFlags.FOCUS, null),
};

const scrollTo = async (kind, action, row, hasSize) => {
    const factory = new Gtk.SignalListItemFactory();
    factory.connect("setup", (_, item) => item.set_child(new Gtk.Label({ height_request: 30 })));
    factory.connect("bind", (_, item) => item.child.set_label(item.item.string));
    const rows = Gtk.StringList.new(Array.from({ length: 100 }, (_, index) => `Row ${index}`));
    const view = VIEWS[kind](new Gtk.SingleSelection({ model: rows, selected: row }), factory);
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    box.append(new Gtk.Button({ label: "Other" }));
    const window = await openWindow(box);

    box.append(new Gtk.ScrolledWindow({ child: view, vexpand: true }));
    if (!hasSize) ACTIONS[action](view, row);
    await until(() => view.vadjustment.page_size > 0, "the list gets a size");
    if (hasSize) ACTIONS[action](view, row);
    await drawFrames(window);
    const position = Math.round(view.vadjustment.value);
    window.destroy();
    return position;
};

run(async () => {
    for (const kind of Object.keys(VIEWS)) {
        for (const action of Object.keys(ACTIONS)) {
            check(`${kind}, ${action} on a visible row`, await scrollTo(kind, action, 5, false), 0);
            const position = await scrollTo(kind, action, 50, true);
            check(`${kind}, ${action} on a row out of view`, await scrollTo(kind, action, 50, false), position);
        }
    }
});
