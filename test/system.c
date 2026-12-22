/* Opens libraries of the system that link GTK by soname, in the order and with the flags of GTKX, and prints the size
 * of a layer surface at the top edge of the screen. The compositor makes only a layer surface as wide as the screen and
 * as high as its contents. */
#include <dlfcn.h>
#include <gtk/gtk.h>

static void *
open_library (const char *name)
{
  void *library = dlopen (name, RTLD_NOW | RTLD_GLOBAL);

  if (!library)
    g_error ("%s", dlerror ());

  return library;
}

static gpointer
symbol (void *library, const char *name)
{
  gpointer address = dlsym (library, name);

  if (!address)
    g_error ("%s", dlerror ());

  return address;
}

__attribute__ ((visibility ("default"))) void *
napi_register_module_v1 (void *env, void *exports)
{
  void *layer_shell = open_library ("libgtk4-layer-shell.so.0");
  void *source_view = open_library ("libgtksourceview-5.so.0");
  void (*init_for_window) (GtkWindow *) = symbol (layer_shell, "gtk_layer_init_for_window");
  void (*set_anchor) (GtkWindow *, int edge, gboolean) = symbol (layer_shell, "gtk_layer_set_anchor");
  GtkWidget *(*new_source_view) (void) = symbol (source_view, "gtk_source_view_new");
  GtkWindow *window;

  open_library ("libgtk-4.so.1");
  gtk_init ();

  window = GTK_WINDOW (gtk_window_new ());
  gtk_window_set_child (window, new_source_view ());
  init_for_window (window);
  for (int edge = 0; edge < 3; edge++)
    set_anchor (window, edge, TRUE);
  gtk_window_present (window);
  while (gtk_widget_get_width (GTK_WIDGET (window)) == 0)
    g_main_context_iteration (NULL, TRUE);

  g_print ("layer surface: %dx%d\n", gtk_widget_get_width (GTK_WIDGET (window)), gtk_widget_get_height (GTK_WIDGET (window)));

  return exports;
}
