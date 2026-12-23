/* A window with the widgets that need Glitter's own data: settings schemas, emoji and translations. */
#include <adwaita.h>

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
