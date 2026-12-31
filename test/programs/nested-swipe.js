// A finger that swipes over a navigation view without a page to go back to moves the view around it: a split view, another
// navigation view or an overlay split view. The mouse's back button goes back in the inner view first.
import Adw from "gi://Adw?version=1";
import Gtk from "gi://Gtk?version=4.0";
import { check, moveTo, openWindow, pressBackButton, run, swipe, wait } from "./lib.js";

const page = (title, child = new Gtk.Label({ label: title })) => new Adw.NavigationPage({ title, tag: title, child });

const navigation = (...pages) => {
    const view = new Adw.NavigationView({ animate_transitions: false });
    for (const one of pages) view.push(one);
    return view;
};

const shown = (view) => view.visible_page.tag;

const swipeOver = async (child, read) => {
    const window = await openWindow(child);
    // The first touch of a new touchscreen only adds the device
    await swipe([900, 700], [900, 700]);
    await wait(500);
    const before = read();
    await swipe([5, 400], [900, 405]);
    await wait(800);
    const after = read();
    window.destroy();
    return [before, after];
};

run(async () => {
    Adw.init();
    for (const [name, build] of [
        ["a page", () => new Gtk.Label({ label: "Page" })],
        ["a navigation view", () => navigation(page("Page"))],
    ]) {
        const split = new Adw.NavigationSplitView({ sidebar: page("List"), content: page("Content", build()), collapsed: true, show_content: true });
        check(`a split view around ${name}`, await swipeOver(split, () => split.show_content), [true, false]);

        const outer = navigation(page("List"), page("Content", build()));
        check(`a navigation view around ${name}`, await swipeOver(outer, () => shown(outer)), ["Content", "List"]);

        const drawer = new Adw.OverlaySplitView({ sidebar: new Gtk.Label({ label: "Sidebar" }), content: build(), collapsed: true, show_sidebar: false });
        check(`an overlay split view around ${name}`, await swipeOver(drawer, () => drawer.show_sidebar), [false, true]);
    }

    const inner = navigation(page("First"), page("Second"));
    const outer = navigation(page("List"), page("Content", inner));
    const places = await swipeOver(outer, () => `${shown(outer)} ${shown(inner)}`);
    check("a navigation view with two pages in another", places, ["Content Second", "Content First"]);

    for (const pause of [50, 700]) {
        const inner = navigation(page("First"), page("Second"), page("Third"));
        const outer = navigation(page("List"), page("Content", inner));
        const window = await openWindow(outer);
        moveTo(outer);
        await wait(300);
        const places = [];
        for (let press = 0; press < 4; press++) {
            pressBackButton();
            await wait(pause);
            places.push(`${shown(outer)} ${shown(inner)}`);
        }
        check(`the back button, pressed every ${pause} ms`, places, ["Content Second", "Content First", "List First", "List First"]);
        window.destroy();
    }
}, { touch: true });
