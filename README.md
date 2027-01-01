# Glitter

Glitter is [GTKX](https://github.com/gtkx-org/gtkx)'s distribution of GTK and libadwaita: the upstream releases with our patches on top, built so that every application can carry its own copy. It runs on any system with glibc 2.28 or later.

An archive holds GTK, libadwaita, Cairo, the other libraries they need where a system's own are too old, and `glitter.node`. That module opens the libraries by path when Node loads it, before anything asks for them by soname:

- GTK, libadwaita and Cairo always come from Glitter.
- Any other supporting library comes from the system when it is new enough, and from Glitter otherwise. `loader/groups.def` lists them with the versions they need.
- A shared copy in `/usr/lib/glitter/<major version>` is used instead of the application's own when it is not older.
- GtkSourceView, VTE and libshumate have archives of their own. The loader opens such a library when the copy in use has it, or else the application's own copy, and leaves it to the system otherwise.
- libshumate's archive also holds libsoup and json-glib, which `loader/libshumate.def` lists. They are used only with that libshumate, and only where the system has none that is new enough.

`GtkVideo` and `GtkMediaFile` play files only where the system has GStreamer 1.24 or later. Glitter's VTE is built without ICU, so a terminal supports only UTF-8.

## Packaging an application

1. Put the unpacked archive in the package with everything in it, for example in `/usr/lib/<application>/glitter`. If the application uses GtkSourceView, VTE or libshumate, unpack its archive over that folder.
2. Load `glitter.node` before anything that links GLib or GTK.
3. Take the package's dependencies and recommendations from the archive's `depends.json`, and from `depends-gtksourceview.json`, `depends-vte.json` or `depends-libshumate.json` with that library. They list them for a deb and an rpm. The application starts without the recommended packages.

The npm package `@gtkx/glitter` installs the same archives, unpacked: see [Releases](#releases).

A single executable, such as one from `bun build --compile`, cannot hold the libraries. Put them in a folder named `glitter` beside the executable.

`glitter.node` keeps the symbols of the libraries local. If your application looks up GTK's functions by name in the whole process, for example for the signal handlers in a `GtkBuilder` file, open `libgtk-4.so.1` again with `RTLD_GLOBAL`. Open gtk4-layer-shell with `RTLD_GLOBAL` too, after `glitter.node` and before that.

## Building in a Flatpak

Flathub requires an application to build its libraries from source. `glitter-<version>-flatpak.tar.xz` holds modules for a [Flatpak manifest](https://docs.flatpak.org/en/latest/manifests.html#modules) that build the patched libraries into `/app`, on the GNOME runtime of the same GNOME version. The dynamic linker looks there before it looks in the runtime, so the application does not need `glitter.node`.

Unpack the archive beside the manifest as `glitter`, and list `glitter/glitter.json` before the modules that use GTK. Add `glitter/gtksourceview.json`, `glitter/vte.json` and `glitter/libshumate.json` after it if the application uses GtkSourceView, VTE or libshumate, and `glitter/gir.json` if your build generates bindings from GIR files: it builds those of the GLib and gdk-pixbuf that Glitter is built against, and nothing of it stays in the application.

`flatpak/` describes the modules. A `library` in it is a name in `sources.json` or a folder in `patches/`. `pango-flatpak` is the version of Pango in the runtime, whose other libraries use the copy in `/app` too.

## Building

You need Podman, Git, `jq` and `curl`, and Node.js for the npm packages and the test of the loader.

```sh
scripts/build                 # everything, from clean
scripts/build gtk libadwaita  # only these components, after a complete build
scripts/archive-sources       # the sources of the committed release
scripts/archive-flatpak       # the modules for a Flatpak
scripts/pack-npm              # the npm packages, from the archives of both architectures and the two above
```

The archives are written to `dist/`, each with its SHA-256 file:

- `glitter-<version>-linux-<arch>.tar.xz` is what an application carries.
- `glitter-<version>-linux-<arch>-gtksourceview.tar.xz` adds GtkSourceView to it, `glitter-<version>-linux-<arch>-vte.tar.xz` adds VTE and `glitter-<version>-linux-<arch>-libshumate.tar.xz` adds libshumate. The GIR file is in `share/gir-1.0` and the typelib in `lib/girepository-1.0`, and an application needs neither to run.
- `glitter-<version>-linux-<arch>-gir.tar.xz` holds the GIR files of the main archive to generate bindings from.
- `glitter-<version>-flatpak.tar.xz` holds the modules for a Flatpak, with their patches.
- `glitter-<version>-sources.tar` holds the exact sources, patches and scripts. Publish it with every release, because the LGPL requires it.

The build uses six jobs. Set `JOBS` to change that. The log of each component is in `build/logs/`.

## Releases

Every push is built and tested for x86-64 and arm64. To release, set `VERSION`, merge, and push a tag with that version: the workflow publishes the archives of both architectures, the modules for a Flatpak and the sources as a GitHub release, and then the same content to npm. Release `50.38` is version `50.38.0` of these packages:

- `@gtkx/glitter-linux-x64-gnu` and `@gtkx/glitter-linux-arm64-gnu` hold the archives of an architecture, unpacked: the main archive in `base/`, and the others in `gir/`, `gtksourceview/`, `vte/` and `libshumate/`.
- `@gtkx/glitter` installs the one for the system. It holds the modules for a Flatpak in `flatpak/`, and the URL and SHA-256 of the sources on GitHub in `sources.json`.

npm drops links from a package, so `scripts/pack-npm` fails when an archive has one.

## Testing

```sh
test/package                      # a deb and an rpm of a small application, in build/test/
test/loader                       # the loader's choices and the system's libraries that link GTK, on Debian 13
test/pointer                      # lists, menus and swipes with a pointer, a keyboard and a touchscreen, in a headless Mutter or Sway on Debian 13
test/install build/test           # install and run the package on every supported distribution
test/install build/test debian12  # or only on some
test/flatpak                      # build the modules for a Flatpak on the GNOME runtime and run a program on them
test/npm                          # install the packages in dist/npm/ and compare them with the archives
```

`test/pointer` runs the programs in `test/programs`, or only those you name. To run them with a GTK build on your own system, give its library folder to `test/programs/run`.

`test/install` takes any folder with a deb and an rpm, so you can also give it the packages of a real application. It starts the command in the package's desktop file, and fails when the application shows no window, when one of its processes takes GTK, libadwaita or Cairo from the system, when a library is loaded twice, and when the application logs a critical message.

## Patches

`patches/<library>/` holds the patches of each library, in the order they apply. Work on them as commits:

```sh
scripts/import-patches gtk    # src/gtk: the upstream tag with one commit per patch
cd src/gtk                    # add, amend, reorder or drop commits
cd ../..
scripts/export-patches gtk    # write the commits back to patches/gtk
scripts/build gtk
```

`import-patches` starts from the upstream tag again and drops the commits you have not exported.

End the message of every commit with these fields, which follow [DEP-3](https://dep-team.pages.debian.net/deps/dep3/):

| Field | Value |
|---|---|
| `Bug-GTKX` | the GTKX issue, if there is one |
| `Packet` | the folder that holds the reproduction and the upstream draft |
| `Bug` | the upstream issue, if there is one |
| `Forwarded` | the upstream merge request, `no`, or `not-needed` for a patch that only Glitter needs |
| `Flatpak` | `not-needed` for a patch that a library in `/app` does not need, because `glitter.node` does not load it or its release has the change, so the modules for a Flatpak leave it out |
| `Applied-Upstream` | `no`, or the release or branch and the commit |

To patch another library, add its `git` repository and `tag` to `sources.json`.

## Moving to a new upstream release

1. Change `version`, `url`, `sha256` and `tag` in `sources.json`.
2. Run `scripts/import-patches <library>`. When a patch conflicts, resolve it in `src/<library>` and run `git am --continue`, or `git am --skip` when `Applied-Upstream` says that the release has it.
3. Run `scripts/export-patches <library>`.
4. Compare the versions that GTK's `meson.build` requires with `loader/groups.def` and `sources.json`, and those of libshumate with `loader/libshumate.def`.
5. For a new GNOME release, change the runtime in `test/flatpak.json`, `test/flatpak` and `scripts/base-image`, and `pango-flatpak` in `sources.json` to the Pango of that runtime.
6. Set `VERSION` to the GNOME release and our own counter, such as `50.1`.
7. Build and run every test.

## License

The scripts, the loader and the tests are under the [Mozilla Public License 2.0](LICENSE), and each patch keeps the license of the library it changes.
