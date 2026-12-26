// The item whose submenu the pointer opened stays selected, also on a seat without a keyboard.
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";
import { check, findItem, holdButton, moveTo, openWindow, run, until, wait } from "./lib.js";

run(async () => {
    const submenu = new Gio.Menu();
    submenu.append("One", null);
    const menu = new Gio.Menu();
    menu.append("First", null);
    menu.append_submenu("Second", submenu);
    const model = new Gio.Menu();
    model.append_submenu("Menu", menu);
    const bar = Gtk.PopoverMenuBar.new_from_model(model);
    bar.valign = Gtk.Align.START;
    await openWindow(bar, { keyboard: false });

    moveTo(findItem(bar, "Menu"));
    await wait(200);
    holdButton(true);
    holdButton(false);
    await until(() => findItem(bar, "Second").get_mapped(), "the menu opens");
    await wait(300);
    moveTo(findItem(bar, "Second"));
    await until(() => findItem(bar, "One").get_mapped(), "the submenu opens");
    await wait(500);
    const isSelected = (findItem(bar, "Second").get_state_flags() & Gtk.StateFlags.SELECTED) !== 0;
    check("the item of the open submenu is selected", isSelected, true);
});
