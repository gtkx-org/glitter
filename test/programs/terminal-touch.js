// A finger that swipes over a terminal scrolls it and keeps its selection, a tap clears the selection, and a long press
// opens the context menu. The pointer doesn't select text after a swipe.
import Gtk from "gi://Gtk?version=4.0";
import Vte from "gi://Vte?version=3.91";
import { check, holdButton, moveBy, openWindow, run, swipe, until, wait } from "./lib.js";

const MIDDLE = [500, 400];

run(async () => {
    const menu = new Gtk.Popover({ child: new Gtk.Label({ label: "Menu" }) });
    const terminal = new Vte.Terminal({ scroll_unit_is_pixels: true, context_menu: menu });
    terminal.feed(Array.from({ length: 300 }, (_, line) => `line ${line}`).join("\r\n"));
    const scrolled = new Gtk.ScrolledWindow({ child: terminal });
    await openWindow(scrolled);
    const adjustment = scrolled.vadjustment;
    await until(() => adjustment.value > 0, "the terminal shows its last line");
    // A touch while the terminal still glides after a swipe only stops it
    const swipeToRest = async () => {
        await swipe([500, 200], [500, 600]);
        let last;
        do {
            last = adjustment.value;
            await wait(300);
        } while (adjustment.value !== last);
    };
    // The first touch of a new touchscreen only adds the device
    await swipe(MIDDLE, MIDDLE);
    await wait(500);

    terminal.select_all();
    const bottom = adjustment.value;
    await swipeToRest();
    check("a swipe scrolls", adjustment.value < bottom, true);
    check("a swipe keeps the selection", terminal.get_has_selection(), true);

    await swipe(MIDDLE, MIDDLE);
    await wait(500);
    check("a tap clears the selection", terminal.get_has_selection(), false);

    await swipeToRest();
    moveBy(300, 300);
    await wait(100);
    moveBy(200, 100);
    await wait(100);
    check("the pointer selects nothing after a swipe", terminal.get_has_selection(), false);

    holdButton(true);
    await wait(100);
    moveBy(100, 50);
    await wait(100);
    holdButton(false);
    await wait(100);
    check("the pointer selects text with its button held", terminal.get_has_selection(), true);

    await swipe(MIDDLE, MIDDLE, 120);
    check("a long press opens the context menu", menu.get_mapped(), true);
}, { touch: true });
