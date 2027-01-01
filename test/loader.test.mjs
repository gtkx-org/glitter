import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, test } from "node:test";

const system = `/usr/lib/${process.arch === "x64" ? "x86_64" : "aarch64"}-linux-gnu`;
const own = "/usr/lib/glitter-probe/glitter";
const major = readFileSync(`${own}/VERSION`, "utf8").split(".")[0];
const shared = `/usr/lib/glitter/${major}`;
const copy = "/tmp/glitter";
const app = "/tmp/app";
const unpacked = "/tmp";

const printMaps = `console.log(process.getBuiltinModule("fs").readFileSync("/proc/self/maps", "utf8"))`;

const run = (root, script, executable = process.execPath) =>
    spawnSync(executable, ["-e", `process.dlopen({ exports: {} }, "${root}/glitter.node"); ${script}`], {
        encoding: "utf8",
    });

const foldersIn = (maps) => {
    const folders = new Map();
    for (const [, folder, library] of maps.matchAll(/(\/\S+)\/(\S+\.so)[.\d]*$/gm)) {
        assert.equal(folders.get(library) ?? folder, folder, `${library} is loaded twice`);
        folders.set(library, folder);
    }
    return folders;
};

const foldersOf = (root, executable) => {
    const { stdout, stderr } = run(root, printMaps, executable);
    assert.equal(stderr, "");
    return foldersIn(stdout);
};

const optionalLibraries = [
    { library: "libgtksourceview-5.so", file: "libgtksourceview-5.so.0" },
    { library: "libvte-2.91-gtk4.so", file: "libvte-2.91-gtk4.so.0" },
    { library: "libshumate-1.0.so", file: "libshumate-1.0.so.1" },
];

const libshumateLibraries = [
    { library: "libjson-glib-1.0.so", file: "libjson-glib-1.0.so.0", group: "json" },
    { library: "libsoup-3.0.so", file: "libsoup-3.0.so.0", group: "soup" },
];

const removeOptionalLibraries = (root) => {
    for (const { file } of optionalLibraries) {
        rmSync(`${root}/lib/${file}`);
    }
    for (const { group } of libshumateLibraries) {
        rmSync(`${root}/lib/${group}`, { recursive: true });
    }
};

const hideSystemLibrary = (t, file) => {
    renameSync(`${system}/${file}`, `${system}/${file}.moved`);
    t.after(() => renameSync(`${system}/${file}.moved`, `${system}/${file}`));
};

const unpackLoader = () => {
    cpSync(`${own}/glitter.node`, `${unpacked}/glitter.node`);
    mkdirSync(app);
    cpSync(process.execPath, `${app}/app`);
};

afterEach(() => {
    rmSync(shared, { recursive: true, force: true });
    rmSync(copy, { recursive: true, force: true });
    rmSync(app, { recursive: true, force: true });
    for (const file of ["glitter.node", "VERSION", "lib"]) {
        rmSync(`${unpacked}/${file}`, { recursive: true, force: true });
    }
});

test("opens the GTK, libadwaita and Cairo beside the loader", () => {
    const folders = foldersOf(own);
    assert.equal(folders.get("libgtk-4.so"), `${own}/lib`);
    assert.equal(folders.get("libadwaita-1.so"), `${own}/lib`);
    assert.equal(folders.get("libcairo.so"), `${own}/lib/cairo`);
    assert.equal(folders.get("libcairo-gobject.so"), `${own}/lib/cairo`);
});

test("uses the system's copy of a library that is new enough", () => {
    assert.equal(foldersOf(own).get("libglib-2.0.so"), system);
});

test("carries a library that is too old on the system", () => {
    assert.equal(foldersOf(own).get("libwayland-client.so"), `${own}/lib/wayland`);
});

test("carries a whole group when the system has only a part of it", (t) => {
    hideSystemLibrary(t, "libpangoft2-1.0.so.0");
    const folders = foldersOf(own);
    assert.equal(folders.get("libpango-1.0.so"), `${own}/lib/pango`);
    assert.equal(folders.get("libpangocairo-1.0.so"), `${own}/lib/pango`);
});

test("prefers a shared copy of the same release", () => {
    cpSync(own, shared, { recursive: true });
    const folders = foldersOf(own);
    assert.equal(folders.get("libgtk-4.so"), `${shared}/lib`);
    assert.equal(folders.get("libwayland-client.so"), `${shared}/lib/wayland`);
});

for (const { library, file } of optionalLibraries) {
    test(`opens ${library} when it is in the copy`, () => {
        assert.equal(foldersOf(own).get(library), `${own}/lib`);
    });

    test(`does not open ${library} when it is not in the copy`, () => {
        cpSync(own, copy, { recursive: true });
        rmSync(`${copy}/lib/${file}`);
        assert.equal(foldersOf(copy).has(library), false);
    });

    test(`prefers the ${library} of a shared copy`, () => {
        cpSync(own, shared, { recursive: true });
        assert.equal(foldersOf(own).get(library), `${shared}/lib`);
    });

    test(`opens the application's ${library} when the shared copy has none`, () => {
        cpSync(own, shared, { recursive: true });
        rmSync(`${shared}/lib/${file}`);
        const folders = foldersOf(own);
        assert.equal(folders.get("libgtk-4.so"), `${shared}/lib`);
        assert.equal(folders.get(library), `${own}/lib`);
    });

    test(`throws when ${library} does not open`, () => {
        cpSync(own, copy, { recursive: true });
        writeFileSync(`${copy}/lib/${file}`, "");
        assert.notEqual(run(copy, "").status, 0);
    });
}

for (const { library, file, group } of libshumateLibraries) {
    test(`uses the system's ${library} for libshumate`, () => {
        assert.equal(foldersOf(own).get(library), system);
    });

    test(`carries ${library} for libshumate when the system has none`, (t) => {
        hideSystemLibrary(t, file);
        assert.equal(foldersOf(own).get(library), `${own}/lib/${group}`);
    });

    test(`carries ${library} from the copy that has libshumate`, (t) => {
        hideSystemLibrary(t, file);
        cpSync(own, shared, { recursive: true });
        removeOptionalLibraries(shared);
        const folders = foldersOf(own);
        assert.equal(folders.get("libgtk-4.so"), `${shared}/lib`);
        assert.equal(folders.get(library), `${own}/lib/${group}`);
    });

    test(`does not open ${library} without libshumate`, (t) => {
        hideSystemLibrary(t, file);
        cpSync(own, copy, { recursive: true });
        rmSync(`${copy}/lib/libshumate-1.0.so.1`);
        assert.equal(foldersOf(copy).has(library), false);
    });
}

test("ignores an older shared copy", () => {
    cpSync(own, shared, { recursive: true });
    cpSync(own, copy, { recursive: true });
    writeFileSync(`${shared}/VERSION`, `${major}.1\n`);
    writeFileSync(`${copy}/VERSION`, `${major}.2\n`);
    assert.equal(foldersOf(copy).get("libgtk-4.so"), `${copy}/lib`);
});

test("finds the copy beside the executable when the loader is unpacked alone", () => {
    unpackLoader();
    cpSync(own, `${app}/glitter`, { recursive: true });
    const folders = foldersOf(unpacked, `${app}/app`);
    assert.equal(folders.get("libgtk-4.so"), `${app}/glitter/lib`);
    assert.equal(folders.get("libwayland-client.so"), `${app}/glitter/lib/wayland`);
});

test("uses the shared copy when the application has none", () => {
    unpackLoader();
    cpSync(own, shared, { recursive: true });
    assert.equal(foldersOf(unpacked, `${app}/app`).get("libgtk-4.so"), `${shared}/lib`);
});

test("ignores a copy that any user can put beside an unpacked loader", () => {
    unpackLoader();
    cpSync(own, `${app}/glitter`, { recursive: true });
    cpSync(`${own}/lib`, `${unpacked}/lib`, { recursive: true });
    writeFileSync(`${unpacked}/VERSION`, `${major}.999\n`);
    assert.equal(foldersOf(unpacked, `${app}/app`).get("libgtk-4.so"), `${app}/glitter/lib`);
});

test("throws when there is no copy", () => {
    unpackLoader();
    assert.notEqual(run(unpacked, "", `${app}/app`).status, 0);
});

test("lets the system's libraries use its GTK", () => {
    cpSync(own, copy, { recursive: true });
    removeOptionalLibraries(copy);
    const { stdout } = run(copy, `process.dlopen({ exports: {} }, "/package/stage/system.so"); ${printMaps}`);
    const folders = foldersIn(stdout);
    assert.match(stdout, /^layer surface: 800x200$/m);
    assert.equal(folders.get("libgtk-4.so"), `${copy}/lib`);
    assert.equal(folders.get("libgtksourceview-5.so"), system);
    assert.equal(folders.get("libim-fcitx5.so"), `${system}/gtk-4.0/4.0.0/immodules`);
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
