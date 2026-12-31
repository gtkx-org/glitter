// A popover that closes gives the focus back to the widget that had it, and leaves the window as active as it was.
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, openWindow, pressKey, run, until } from "./lib.js";

const ESCAPE = 1;
const ENTER = 28;

const column = (...children) => {
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    for (const child of children) box.append(child);
    return box;
};

/** Where the popover is: the widget that it belongs to, and the one with the focus. */
const STRUCTURES = {
    "on the focused row of a popover": ({ second }) => [second, second],
    "on the box around the rows of a popover": ({ rows, second }) => [rows, second],
    "beside the popover with the focus": ({ rows, beside }) => [rows, beside],
    "on a box in the window": ({ rows, second }) => [rows, second],
};
const WAYS = {
    "popdown()": (popover) => popover.popdown(),
    Escape: () => pressKey(ESCAPE),
    "an item": () => pressKey(ENTER),
};

const closePopover = async (structure, way) => {
    const popovers = [];
    const open = async (popover, parent) => {
        popovers.unshift(popover);
        popover.set_parent(parent);
        popover.popup();
        await until(() => popover.get_mapped() && popover.get_width() > 0, "a popover opens");
        await drawFrames(window);
    };
    const [opener, first, second, beside] = ["opener", "first", "second", "beside"].map((label) => new Gtk.Button({ label }));
    const rows = column(first, second);
    const isInWindow = structure === "on a box in the window";
    const window = await openWindow(isInWindow ? column(opener, rows) : column(opener));

    if (!isInWindow) await open(new Gtk.Popover({ child: rows }), opener);
    if (structure === "beside the popover with the focus") {
        await open(new Gtk.Popover({ child: beside, autohide: false, position: Gtk.PositionType.RIGHT }), rows);
    }
    const [parent, focus] = STRUCTURES[structure]({ rows, second, beside });
    focus.grab_focus();

    const actions = new Gio.SimpleActionGroup();
    actions.add_action(new Gio.SimpleAction({ name: "run" }));
    window.insert_action_group("test", actions);
    const model = new Gio.Menu();
    model.append("Run", "test.run");
    const popover = Gtk.PopoverMenu.new_from_model(model);
    await open(popover, parent);
    await until(() => window.get_focus()?.is_ancestor(popover), "the menu gets the focus");

    const activeChanges = [];
    window.connect("notify::is-active", () => activeChanges.push(window.is_active));
    WAYS[way](popover);
    await until(() => !popover.visible, "the menu closes");
    await drawFrames(window);
    const closed = { focus: window.get_focus()?.label ?? null, activeChanges: [...activeChanges] };
    for (const opened of popovers) opened.unparent();
    window.destroy();
    return [closed, { focus: focus.label, activeChanges: [] }];
};

const closeWithoutKeyboard = async () => {
    const opener = new Gtk.Button({ label: "opener" });
    const window = await openWindow(opener, { keyboard: false });
    const popover = new Gtk.Popover({ child: new Gtk.Button({ label: "inside" }) });
    popover.set_parent(opener);
    const activeChanges = [];
    const handler = window.connect("notify::is-active", () => activeChanges.push(window.is_active));
    popover.popup();
    // Mutter closes the popover right away, because no event in the window came before it
    await until(() => activeChanges.length > 0 && !popover.get_mapped(), "the popover opens and closes");
    await drawFrames(window);
    window.disconnect(handler);
    popover.unparent();
    window.destroy();
    return [activeChanges, [true, false]];
};

run(async () => {
    check("a window without the keyboard focus, active while a popover is open", ...(await closeWithoutKeyboard()));
    for (const structure of Object.keys(STRUCTURES)) {
        for (const way of Object.keys(WAYS)) {
            check(`${structure}, closed with ${way}`, ...(await closePopover(structure, way)));
        }
    }
});
