// Another app receives all of the clipboard, the primary selection or a drop, also while the app that sends it keeps the
// stream.
import Gdk from "gi://Gdk?version=4.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import { check, holdButton, moveBy, pressKey, run, until, wait } from "./lib.js";

const TYPE = "text/x-report";
const SPACE = 57;

const Report = GObject.registerClass(class Report extends GObject.Object {});
const streams = [];

const provideReport = () => {
    const value = new GObject.Value();
    value.init(Report.$gtype);
    value.set_object(new Report());
    return Gdk.ContentProvider.new_for_value(value);
};

/** What arrives until the end of the stream, or null if the stream does not end. */
const receive = async (source) => {
    const cancellable = new Gio.Cancellable();
    const transfer = { received: null };
    source.read_async([TYPE], GLib.PRIORITY_DEFAULT, cancellable, (_source, result) => {
        const [input] = source.read_finish(result);
        const output = Gio.MemoryOutputStream.new_resizable();
        output.splice_async(input, Gio.OutputStreamSpliceFlags.CLOSE_TARGET, GLib.PRIORITY_DEFAULT, cancellable, (_output, done) => {
            try {
                output.splice_finish(done);
                transfer.received = new TextDecoder().decode(output.steal_as_bytes().toArray());
            } catch {}
        });
    });
    for (let i = 0; i < 100 && transfer.received === null; i++) await wait(10);
    cancellable.cancel();
    return transfer.received;
};

/** Moves the pointer over the screen until it is over a window, and returns where that is. */
const find = async (window) => {
    const motion = new Gtk.EventControllerMotion();
    window.child.add_controller(motion);
    for (let y = 50; y < 768; y += 100) {
        for (let x = 50; x < 1024; x += 100) {
            moveBy(-5000, -5000);
            moveBy(x, y);
            await wait(20);
            if (motion.contains_pointer) return [x, y];
        }
    }
    throw new Error(`the pointer does not find the ${window.title}`);
};

run(async () => {
    Gdk.content_register_serializer(Report.$gtype, TYPE, (serializer) => {
        const stream = serializer.get_output_stream();
        streams.push(stream);
        stream.write_all_async(new TextEncoder().encode("report"), GLib.PRIORITY_DEFAULT, null, (_stream, result) => {
            stream.write_all_finish(result);
            serializer.return_success();
        });
    });

    // One window is wide and the other tall, so that each stays in sight when the other one covers it
    const sender = new Gtk.Window({ title: "Sender", child: new Gtk.Label({ label: "Sender" }), default_width: 900, default_height: 200 });
    const source = new Gtk.DragSource({ actions: Gdk.DragAction.COPY, content: provideReport() });
    sender.child.add_controller(source);
    const keys = new Gtk.EventControllerKey();
    keys.connect("key-pressed", () => {
        sender.get_clipboard().set_content(provideReport());
        sender.get_primary_clipboard().set_content(provideReport());
    });
    sender.add_controller(keys);
    pressKey(SPACE);
    sender.present();
    await until(() => sender.is_active, "the sender is active");
    await wait(500);
    pressKey(SPACE);
    await wait(300);

    const other = Gdk.Display.open(GLib.getenv("WAYLAND_DISPLAY"));
    const receiver = new Gtk.Window({ title: "Receiver", display: other, child: new Gtk.Label({ label: "Receiver" }), default_width: 200, default_height: 600 });
    let dropped;
    const target = new Gtk.DropTargetAsync({ actions: Gdk.DragAction.COPY, formats: Gdk.ContentFormats.new([TYPE]) });
    target.connect("drop", (_target, drop) => {
        receive(drop)
            .then((text) => {
                drop.finish(Gdk.DragAction.COPY);
                dropped = text;
            })
            .catch(logError);
        return true;
    });
    receiver.child.add_controller(target);
    receiver.present();
    await until(() => receiver.is_active, "the receiver is active");
    await wait(500);

    check("the clipboard", await receive(receiver.get_clipboard()), "report");
    check("the primary selection", await receive(receiver.get_primary_clipboard()), "report");

    const [endX, endY] = await find(receiver);
    const [startX, startY] = await find(sender);
    holdButton(true);
    await wait(100);
    for (let step = 0; step < 20; step++) {
        moveBy((endX - startX) / 20, (endY - startY) / 20);
        await wait(8);
    }
    await wait(300);
    holdButton(false);
    await until(() => dropped !== undefined, "the drop arrives");
    check("a drop", dropped, "report");
    check("the sender still holds a stream of each transfer", streams.length >= 3, true);
});
