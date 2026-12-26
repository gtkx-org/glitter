// A key that moves the focus in a menu right after the pointer moved keeps it there.
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";
import { check, drawFrames, findItem, moveBy, moveTo, openWindow, pressKey, run, until, wait } from "./lib.js";

const DOWN = 108;
const LABELS = ["Plan", "Done", "Later"];
const SUBMENU_LABELS = ["One", "Two"];

const pressDown = async (hasSubmenu) => {
    const box = new Gtk.Box({ halign: Gtk.Align.CENTER, valign: Gtk.Align.START });
    const window = await openWindow(box);
    const actions = new Gio.SimpleActionGroup();
    actions.add_action(new Gio.SimpleAction({ name: "run" }));
    window.insert_action_group("test", actions);
    const submenu = new Gio.Menu();
    submenu.append("One", "test.run");
    submenu.append("Two", "test.run");
    const model = new Gio.Menu();
    for (const label of LABELS) {
        if (hasSubmenu && label === "Plan") model.append_submenu(label, submenu);
        else model.append(label, "test.run");
    }
    const menu = Gtk.PopoverMenu.new_from_model_full(model, Gtk.PopoverMenuFlags.NESTED);
    menu.set_parent(box);
    menu.popup();
    await until(() => window.get_focus()?.is_ancestor(menu), "the menu gets the focus");
    await wait(200);

    moveTo(findItem(menu, "Plan"));
    await wait(300);
    if (hasSubmenu) moveTo(findItem(menu, "Later"));
    else moveBy(5, 0);
    pressKey(DOWN);
    await wait(200);
    await drawFrames(window);
    const label = [...LABELS, ...SUBMENU_LABELS].find((name) => findItem(menu, name) === window.get_focus());
    menu.unparent();
    window.destroy();
    return label;
};

run(async () => {
    check("Down after a motion over the first item", await pressDown(false), "Done");
    check("Down after a motion from an open submenu", await pressDown(true), "Two");
});
