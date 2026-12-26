/* A window with the widgets that need Glitter's own data: settings schemas, emoji, translations and the schema of
 * GtkSourceView's language files. */
#include <adwaita.h>
#include <gtksourceview/gtksource.h>

static void
check_ellipsis (GtkWidget *widget)
{
  PangoLayout *layout = gtk_widget_create_pango_layout (widget, "A line that does not fit");
  PangoAttrList *attributes = pango_attr_list_new ();
  int whole, ellipsized;

  pango_attr_list_insert (attributes, pango_attr_line_height_new (0.5));
  pango_layout_set_attributes (layout, attributes);
  pango_layout_get_size (layout, NULL, &whole);
  pango_layout_set_width (layout, 50 * PANGO_SCALE);
  pango_layout_set_ellipsize (layout, PANGO_ELLIPSIZE_END);
  pango_layout_get_size (layout, NULL, &ellipsized);
  g_print ("the ellipsis %s the line height\n",
           pango_layout_is_ellipsized (layout) && ellipsized == whole ? "has" : "lacks");
  pango_attr_list_unref (attributes);
  g_object_unref (layout);
}

static GtkWidget *
new_source_view (void)
{
  const char *folders[] = { "/usr/lib/glitter-probe", "resource:///org/gnome/gtksourceview/language-specs/", NULL };
  GtkSourceLanguageManager *languages = gtk_source_language_manager_get_default ();
  GtkSourceBuffer *buffer = gtk_source_buffer_new (NULL);
  GtkWidget *view = gtk_source_view_new_with_buffer (buffer);
  GtkTextIter start, end;

  gtk_source_language_manager_set_search_path (languages, folders);
  gtk_source_buffer_set_language (buffer, gtk_source_language_manager_get_language (languages, "probe"));
  gtk_text_buffer_set_text (GTK_TEXT_BUFFER (buffer), "glitter", -1);
  gtk_text_buffer_get_bounds (GTK_TEXT_BUFFER (buffer), &start, &end);
  gtk_source_buffer_ensure_highlight (buffer, &start, &end);
  g_print ("the source view %s keywords\n",
           gtk_source_buffer_iter_has_context_class (buffer, &start, "keyword") ? "highlights" : "misses");
  g_object_unref (buffer);

  return view;
}

static void
activate (GtkApplication *app)
{
  GtkWidget *window = adw_application_window_new (app);
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 6);
  GtkWidget *entry = gtk_entry_new ();

  gtk_box_append (GTK_BOX (box), adw_header_bar_new ());
  gtk_box_append (GTK_BOX (box), entry);
  gtk_box_append (GTK_BOX (box), gtk_color_chooser_widget_new ());
  gtk_box_append (GTK_BOX (box), gtk_file_chooser_widget_new (GTK_FILE_CHOOSER_ACTION_OPEN));
  gtk_box_append (GTK_BOX (box), gtk_video_new_for_filename ("/etc/os-release"));
  gtk_box_append (GTK_BOX (box), new_source_view ());
  gtk_widget_set_parent (gtk_emoji_chooser_new (), entry);
  adw_application_window_set_content (ADW_APPLICATION_WINDOW (window), box);
  gtk_window_present (GTK_WINDOW (window));
  check_ellipsis (window);
}

int
run (void)
{
  AdwApplication *app = adw_application_new ("org.gtkx.GlitterProbe", G_APPLICATION_NON_UNIQUE);

  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);

  return g_application_run (G_APPLICATION (app), 0, NULL);
}
