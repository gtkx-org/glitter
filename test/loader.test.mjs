import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, test } from "node:test";

const system = `/usr/lib/${process.arch === "x64" ? "x86_64" : "aarch64"}-linux-gnu`;
const own = "/usr/lib/glitter-probe/glitter";
const major = readFileSync(`${own}/VERSION`, "utf8").split(".")[0];
const shared = `/usr/lib/glitter/${major}`;
const copy = "/tmp/glitter";

const run = (root, script) =>
    spawnSync(process.execPath, ["-e", `process.dlopen({ exports: {} }, "${root}/glitter.node"); ${script}`], {
        encoding: "utf8",
    });

const foldersOf = (root) => {
    const { stdout, stderr } = run(root, `console.log(process.getBuiltinModule("fs").readFileSync("/proc/self/maps", "utf8"))`);
    assert.equal(stderr, "");
    return new Map([...stdout.matchAll(/(\/\S+)\/(\S+\.so)[.\d]*$/gm)].map(([, folder, library]) => [library, folder]));
};

afterEach(() => {
    rmSync(shared, { recursive: true, force: true });
    rmSync(copy, { recursive: true, force: true });
});

test("opens the GTK and libadwaita beside the loader", () => {
    const folders = foldersOf(own);
    assert.equal(folders.get("libgtk-4.so"), `${own}/lib`);
    assert.equal(folders.get("libadwaita-1.so"), `${own}/lib`);
});

test("uses the system's copy of a library that is new enough", () => {
    assert.equal(foldersOf(own).get("libglib-2.0.so"), system);
});

test("carries a library that is too old on the system", () => {
    assert.equal(foldersOf(own).get("libwayland-client.so"), `${own}/lib/wayland`);
});

test("carries a whole group when the system has only a part of it", (t) => {
    const missing = `${system}/libcairo-script-interpreter.so.2`;
    renameSync(missing, `${missing}.moved`);
    t.after(() => renameSync(`${missing}.moved`, missing));
    const folders = foldersOf(own);
    assert.equal(folders.get("libcairo.so"), `${own}/lib/cairo`);
    assert.equal(folders.get("libcairo-gobject.so"), `${own}/lib/cairo`);
});

test("prefers a shared copy of the same release", () => {
    cpSync(own, shared, { recursive: true });
    const folders = foldersOf(own);
    assert.equal(folders.get("libgtk-4.so"), `${shared}/lib`);
    assert.equal(folders.get("libwayland-client.so"), `${shared}/lib/wayland`);
});

test("ignores an older shared copy", () => {
    cpSync(own, shared, { recursive: true });
    cpSync(own, copy, { recursive: true });
    writeFileSync(`${shared}/VERSION`, `${major}.1\n`);
    writeFileSync(`${copy}/VERSION`, `${major}.2\n`);
    assert.equal(foldersOf(copy).get("libgtk-4.so"), `${copy}/lib`);
});

test("leaves the environment unchanged", () => {
    const { stdout } = run(own, "console.log(JSON.stringify(process.env))");
    assert.deepEqual(JSON.parse(stdout), { ...process.env });
});

test("throws when a library does not open", () => {
    cpSync(own, copy, { recursive: true });
    rmSync(`${copy}/lib/libadwaita-1.so.0`);
    assert.notEqual(run(copy, "").status, 0);
});
