// What the programs share: a pointer and a keyboard of the headless Mutter they run in, and their checks.
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Graphene from "gi://Graphene";
import Gtk from "gi://Gtk?version=4.0";
import System from "system";

const REMOTE = "org.gnome.Mutter.RemoteDesktop";
const SCREEN_CAST = "org.gnome.Mutter.ScreenCast";
const SHIFT = 42;

// Kept here, because the connection closes when it is collected, and Mutter's session ends with it
const bus = Gio.DBus.session;

const callOn = (service, path, name, method, type, ...args) =>
    bus.call_sync(service, path, name, method, type ? new GLib.Variant(type, args) : null, null, 0, -1, null);

const call = (...args) => callOn(REMOTE, ...args);

let session = null;
let touchscreen = null;
let pointer = [0, 0];
let failed = false;

const notify = (method, type, ...args) => call(session, `${REMOTE}.Session`, method, type, ...args);

export const wait = (ms) =>
    new Promise((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)));

export const until = async (condition, what) => {
    for (let i = 0; i < 1000; i++) {
        if (condition()) return;
        await wait(10);
    }
    throw new Error(`never happened: ${what}`);
};

/** Waits until a window has drawn a number of frames, however long a busy machine takes for them. */
export const drawFrames = async (window, count = 5) => {
    const clock = window.get_frame_clock();
    let drawn = 0;
    const handler = clock.connect("after-paint", () => {
        drawn++;
    });
    clock.begin_updating();
    await until(() => drawn >= count, "the window draws");
    clock.end_updating();
    clock.disconnect(handler);
};

export const check = (what, value, expected) => {
    const ok = JSON.stringify(value) === JSON.stringify(expected);
    if (!ok) failed = true;
    print(ok ? `ok: ${what}` : `BAD: ${what}: ${JSON.stringify(value)} instead of ${JSON.stringify(expected)}`);
};

/** Runs an async program. It ends with an error when a check or the program fails. */
export const runProgram = (program) => {
    Gtk.init();
    const loop = new GLib.MainLoop(null, false);
    program()
        .catch((error) => {
            failed = true;
            print(`BAD: ${error}\n${error.stack}`);
        })
        .finally(() => loop.quit());
    loop.run();
    System.exit(failed ? 1 : 0);
};

/** Records the screen, because Mutter places touches on a recorded monitor only. Needs PipeWire. */
const addTouchscreen = () => {
    const [id] = call(session, "org.freedesktop.DBus.Properties", "Get", "(ss)", `${REMOTE}.Session`, "SessionId").recursiveUnpack();
    const options = { "remote-desktop-session-id": new GLib.Variant("s", id) };
    const [cast] = callOn(SCREEN_CAST, "/org/gnome/Mutter/ScreenCast", SCREEN_CAST, "CreateSession", "(a{sv})", options).deepUnpack();
    [touchscreen] = callOn(SCREEN_CAST, cast, `${SCREEN_CAST}.Session`, "RecordMonitor", "(sa{sv})", "", {}).deepUnpack();
};

/** Runs an async program with the pointer, the keyboard and, if it asks for one, a touchscreen of Mutter. */
export const run = (program, { touch = false } = {}) => {
    [session] = call("/org/gnome/Mutter/RemoteDesktop", REMOTE, "CreateSession").deepUnpack();
    if (touch) addTouchscreen();
    notify("Start");
    notify("NotifyPointerMotionRelative", "(dd)", -5000, -5000);
    runProgram(program);
};

/**
 * Opens a window at the origin of the screen, maximized if it has a title bar. Without a keyboard, no window gets the
 * keyboard focus.
 */
export const openWindow = async (child, { keyboard = true, titlebar = null } = {}) => {
    if (keyboard) pressKey(SHIFT);
    const window = new Gtk.Window({ child, titlebar, fullscreened: !titlebar, maximized: !!titlebar });
    window.present();
    await until(() => window.get_width() === 1024 && (window.is_active || !keyboard), "the window opens");
    // Mutter scales a new window up for a moment, and the pointer would land elsewhere in it
    await wait(500);
    // It opens a popover only after an event in its window
    if (keyboard) pressKey(SHIFT);
    await drawFrames(window);
    return window;
};

export const pressKey = (code) => {
    notify("NotifyKeyboardKeycode", "(ub)", code, true);
    notify("NotifyKeyboardKeycode", "(ub)", code, false);
};

/** Moves a finger over the screen from one point to another and lifts it while it moves. */
export const swipe = async ([startX, startY], [endX, endY], steps = 25) => {
    notify("NotifyTouchDown", "(sudd)", touchscreen, 0, startX, startY);
    for (let step = 1; step <= steps; step++) {
        await wait(8);
        const at = step / steps;
        notify("NotifyTouchMotion", "(sudd)", touchscreen, 0, startX + (endX - startX) * at, startY + (endY - startY) * at);
    }
    notify("NotifyTouchUp", "(u)", 0);
};

export const pressBackButton = () => {
    notify("NotifyPointerButton", "(ib)", 0x113, true);
    notify("NotifyPointerButton", "(ib)", 0x113, false);
};

export const holdButton = (held) => notify("NotifyPointerButton", "(ib)", 0x110, held);

export const moveBy = (x, y) => {
    notify("NotifyPointerMotionRelative", "(dd)", x, y);
    pointer = [pointer[0] + x, pointer[1] + y];
};

/** Moves the pointer to the center of a widget in the window or in one of its popovers. */
export const moveTo = (widget) => {
    const native = widget.get_native();
    const center = new Graphene.Point({ x: widget.get_width() / 2, y: widget.get_height() / 2 });
    const [, point] = widget.compute_point(native, center);
    let [x, y] = native.get_surface_transform();
    for (let surface = native.get_surface(); surface.get_parent?.(); surface = surface.get_parent()) {
        x += surface.get_position_x();
        y += surface.get_position_y();
    }
    moveBy(x + point.x - pointer[0], y + point.y - pointer[1]);
};

/** The item of a menu that has a label. */
export const findItem = (widget, label) => {
    if (widget instanceof Gtk.Label && widget.label === label) return widget.get_parent();
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const found = findItem(child, label);
        if (found) return found;
    }
    return null;
};
