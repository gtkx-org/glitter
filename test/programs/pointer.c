/* pointer: a pointer for a Sway of 1024x768, which moves and presses as the lines of its input say:
 * move <x> <y>, press <button>, release <button>. It answers each line once the compositor has it. */
#include <stdio.h>
#include <string.h>
#include <wayland-client.h>
#include "virtual-pointer.h"

static struct zwlr_virtual_pointer_manager_v1 *manager;

static void add(void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
    if (strcmp(interface, zwlr_virtual_pointer_manager_v1_interface.name) == 0)
        manager = wl_registry_bind(registry, name, &zwlr_virtual_pointer_manager_v1_interface, 1);
}

static void removed(void *data, struct wl_registry *registry, uint32_t name) {}

int main(void) {
    struct wl_display *display = wl_display_connect(NULL);
    wl_registry_add_listener(wl_display_get_registry(display), &(struct wl_registry_listener) {add, removed}, NULL);
    wl_display_roundtrip(display);
    struct zwlr_virtual_pointer_v1 *pointer = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(manager, NULL);
    char line[100];
    for (uint32_t time = 0, x, y; fgets(line, sizeof line, stdin); time += 10) {
        if (sscanf(line, "move %u %u", &x, &y) == 2)
            zwlr_virtual_pointer_v1_motion_absolute(pointer, time, x, y, 1024, 768);
        else if (sscanf(line, "press %u", &x) == 1)
            zwlr_virtual_pointer_v1_button(pointer, time, x, WL_POINTER_BUTTON_STATE_PRESSED);
        else if (sscanf(line, "release %u", &x) == 1)
            zwlr_virtual_pointer_v1_button(pointer, time, x, WL_POINTER_BUTTON_STATE_RELEASED);
        zwlr_virtual_pointer_v1_frame(pointer);
        wl_display_roundtrip(display);
        puts("done");
        fflush(stdout);
    }
    return 0;
}
