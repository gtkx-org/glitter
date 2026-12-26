// A submenu opens when the pointer comes to rest on its item before the menu is on the screen. Sway then sends no enter
// event for the menu until the pointer moves again, and Mutter does.
import Gdk from "gi://Gdk?version=4.0";
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";
import { check, findItem, runProgram, until, wait } from "./lib.js";

const RIGHT_BUTTON = 0x111;

runProgram(async () => {
    const pointer = Gio.Subprocess.new([ARGV[0]], Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
    const answers = new Gio.DataInputStream({ base_stream: pointer.get_stdout_pipe() });
    const send = (line) => {
        pointer.get_stdin_pipe().write_all(`${line}\n`, null);
        answers.read_line(null);
    };
    send("move 400 300");

    const submenu = new Gio.Menu();
    submenu.append("One", null);
    const menu = new Gio.Menu();
    menu.append("First", null);
    menu.append_submenu("Second", submenu);
    const popover = Gtk.PopoverMenu.new_from_model_full(menu, Gtk.PopoverMenuFlags.NESTED);
    popover.has_arrow = false;
    popover.halign = Gtk.Align.START;
    const box = new Gtk.Box();
    popover.set_parent(box);
    const click = new Gtk.GestureClick({ button: Gdk.BUTTON_SECONDARY });
    click.connect("released", (_, _presses, x, y) => {
        popover.pointing_to = new Gdk.Rectangle({ x, y, width: 1, height: 1 });
        popover.popup();
        // The menu is drawn after this handler, so the pointer is there first
        send("move 440 345");
    });
    box.add_controller(click);
    const window = new Gtk.Window({ child: box, fullscreened: true });
    window.present();
    await until(() => window.get_width() === 1024, "the window opens");
    await wait(500);

    send("move 401 301");
    send(`press ${RIGHT_BUTTON}`);
    send(`release ${RIGHT_BUTTON}`);
    await until(() => popover.get_mapped(), "the menu opens");
    await wait(1500);
    check("the submenu under the resting pointer opens", findItem(popover, "One").get_mapped(), true);
    pointer.force_exit();
});
