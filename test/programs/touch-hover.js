// A widget that a finger has tapped does not stay hovered.
import Gtk from "gi://Gtk?version=4.0";
import { check, openWindow, run, swipe, wait } from "./lib.js";

run(async () => {
    const box = new Gtk.Box({ homogeneous: true });
    const clicked = [];
    const buttons = ["one", "two"].map((label) => new Gtk.Button({ label }));
    for (const button of buttons) {
        button.connect("clicked", () => clicked.push(button.label));
        box.append(button);
    }
    const hovered = () => buttons.filter((button) => button.get_state_flags() & Gtk.StateFlags.PRELIGHT).map(({ label }) => label);

    const window = await openWindow(box);
    // The first touch of a new touchscreen only adds the device
    await swipe([900, 700], [900, 700]);
    await wait(500);
    clicked.length = 0;

    for (const [x, label] of [[256, "one"], [768, "two"], [256, "one"]]) {
        await swipe([x, 400], [x, 400]);
        await wait(300);
        check(`the button tapped at ${x}`, clicked.splice(0), [label]);
        check(`the buttons hovered after a tap at ${x}`, hovered(), []);
    }
    window.destroy();
}, { touch: true });
