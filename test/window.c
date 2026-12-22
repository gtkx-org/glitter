/* A window with the widgets that need Glitter's own data: settings schemas, emoji and translations. */
#include <adwaita.h>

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
}

int
run (void)
{
  AdwApplication *app = adw_application_new ("org.gtkx.GlitterProbe", G_APPLICATION_NON_UNIQUE);

  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);

  return g_application_run (G_APPLICATION (app), 0, NULL);
}
