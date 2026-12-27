/* A window with the widgets that need Glitter's own data: settings schemas, emoji, translations and the schema of
 * GtkSourceView's language files. A terminal runs a command, and a map downloads tiles. The window is shown once their
 * results are in, and a wrong result is a critical message. */
#include <adwaita.h>
#include <gtksourceview/gtksource.h>
#include <shumate/shumate.h>
#include <vte/vte.h>
#include <locale.h>

typedef enum
{
  RESULT_TERMINAL = 1 << 0,
  RESULT_TILE = 1 << 1,
  RESULT_HTTPS = 1 << 2,
  RESULT_ALL = (1 << 3) - 1,
} Result;

static GtkWindow *window;
static guint results;

static void
check (gboolean is_true, const char *message)
{
  if (is_true)
    g_print ("%s\n", message);
  else
    g_critical ("failed: %s", message);
}

static void
finish (Result result)
{
  if ((g_atomic_int_or (&results, result) | result) == RESULT_ALL)
    g_idle_add_once ((GSourceOnceFunc) gtk_window_present, window);
}

/* The system's Pango may lack this fix. */
static void
check_ellipsis (GtkWidget *widget)
{
  PangoLayout *layout = gtk_widget_create_pango_layout (widget, "A line that does not fit");
  PangoAttrList *attributes = pango_attr_list_new ();
  int whole, ellipsized;
  char *maps;

  pango_attr_list_insert (attributes, pango_attr_line_height_new (0.5));
  pango_layout_set_attributes (layout, attributes);
  pango_layout_get_size (layout, NULL, &whole);
  pango_layout_set_width (layout, 50 * PANGO_SCALE);
  pango_layout_set_ellipsize (layout, PANGO_ELLIPSIZE_END);
  pango_layout_get_size (layout, NULL, &ellipsized);
  g_file_get_contents ("/proc/self/maps", &maps, NULL, NULL);
  if (strstr (maps, "/glitter/lib/pango/"))
    check (pango_layout_is_ellipsized (layout) && ellipsized == whole, "the ellipsis has the line height");
  g_free (maps);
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
  check (gtk_source_buffer_iter_has_context_class (buffer, &start, "keyword"), "the source view highlights keywords");
  g_object_unref (buffer);

  return view;
}

static void
on_child_exited (VteTerminal *terminal)
{
  char *text = vte_terminal_get_text_format (terminal, VTE_FORMAT_TEXT);

  check (strstr (text, "glitter") != NULL, "the terminal shows the output of a command");
  g_free (text);
  finish (RESULT_TERMINAL);
}

static GtkWidget *
new_terminal (void)
{
  char *command[] = { "/bin/echo", "glitter", NULL };
  GtkWidget *widget = vte_terminal_new ();
  VteTerminal *terminal = VTE_TERMINAL (widget);
  GError *error = NULL;
  gboolean is_set = vte_terminal_set_encoding (terminal, "ISO-8859-1", &error);

  check (!is_set && error && g_str_equal (vte_terminal_get_encoding (terminal), "UTF-8"),
         "the terminal refuses an encoding other than UTF-8");
  g_clear_error (&error);
  g_signal_connect (terminal, "child-exited", G_CALLBACK (on_child_exited), NULL);
  vte_terminal_spawn_async (terminal, VTE_PTY_DEFAULT, NULL, command, NULL, G_SPAWN_DEFAULT, NULL, NULL, NULL, -1, NULL,
                            NULL, NULL);

  return widget;
}

static gboolean
serve_tile (GThreadedSocketService *service, GSocketConnection *connection)
{
  const char *response = "HTTP/1.1 200 OK\r\nContent-Length: 7\r\nConnection: close\r\n\r\nglitter";
  char request[4096];

  g_input_stream_read (g_io_stream_get_input_stream (G_IO_STREAM (connection)), request, sizeof request, NULL, NULL);
  g_output_stream_write_all (g_io_stream_get_output_stream (G_IO_STREAM (connection)), response, strlen (response),
                             NULL, NULL, NULL);

  return TRUE;
}

/* The client has to speak the protocol that the connection agreed on. The system's glib-networking tells it which. The
 * connection stays open without an answer, or else the client tries again. */
static gboolean
serve_https (GThreadedSocketService *service, GSocketConnection *connection, GObject *source, GTlsCertificate *certificate)
{
  const char *protocols[] = { "h2", NULL };
  GIOStream *stream = g_tls_server_connection_new (G_IO_STREAM (connection), certificate, NULL);
  char request[4] = "", *agreed;

  g_object_set (stream, "advertised-protocols", protocols, NULL);
  g_input_stream_read_all (g_io_stream_get_input_stream (stream), request, 3, NULL, NULL, NULL);
  g_object_get (stream, "negotiated-protocol", &agreed, NULL);
  check (g_str_equal (request, agreed ? "PRI" : "GET"), "the map speaks the protocol of its HTTPS connection");
  g_free (agreed);
  finish (RESULT_HTTPS);

  return TRUE;
}

static ShumateDataSourceRequest *
request_tile (const char *scheme, GCallback serve, gpointer data)
{
  GSocketService *service = g_threaded_socket_service_new (1);
  guint16 port = g_socket_listener_add_any_inet_port (G_SOCKET_LISTENER (service), NULL, NULL);
  char *url = g_strdup_printf ("%s://localhost:%d/{z}/{x}/{y}", scheme, port);
  ShumateDataSource *source = SHUMATE_DATA_SOURCE (shumate_tile_downloader_new (url));

  g_signal_connect (service, "run", serve, data);
  g_free (url);

  return shumate_data_source_start_request (source, 0, 0, 0, NULL);
}

static void
on_tile_downloaded (ShumateDataSourceRequest *request)
{
  GBytes *tile = shumate_data_source_request_get_data (request);

  check (tile && g_bytes_get_size (tile) == 7, "the map downloads a tile");
  finish (RESULT_TILE);
}

/* test/check provides the locale */
static void
check_scale (void)
{
  char *locale = g_strdup (setlocale (LC_MESSAGES, NULL));
  ShumateViewport *viewport = shumate_viewport_new ();
  GtkWidget *scale;

  setlocale (LC_MESSAGES, "ru_RU.UTF-8");
  scale = g_object_ref_sink (GTK_WIDGET (shumate_scale_new (viewport)));
  check (g_strcmp0 (gtk_label_get_label (GTK_LABEL (gtk_widget_get_first_child (scale))), "1\u00a0м") == 0,
         "the scale finds its translation");
  setlocale (LC_MESSAGES, locale);

  g_object_unref (scale);
  g_object_unref (viewport);
  g_free (locale);
}

static GtkWidget *
new_map (void)
{
  const char *file = "/usr/lib/glitter-probe/localhost.pem";

  g_signal_connect (request_tile ("http", G_CALLBACK (serve_tile), NULL), "notify::completed",
                    G_CALLBACK (on_tile_downloaded), NULL);
  g_tls_backend_set_default_database (g_tls_backend_get_default (), g_tls_file_database_new (file, NULL));
  request_tile ("https", G_CALLBACK (serve_https), g_tls_certificate_new_from_file (file, NULL));
  check_scale ();

  return GTK_WIDGET (shumate_simple_map_new ());
}

static void
activate (GtkApplication *app)
{
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 6);
  GtkWidget *entry = gtk_entry_new ();

  window = GTK_WINDOW (adw_application_window_new (app));
  gtk_box_append (GTK_BOX (box), adw_header_bar_new ());
  gtk_box_append (GTK_BOX (box), entry);
  gtk_box_append (GTK_BOX (box), gtk_color_chooser_widget_new ());
  gtk_box_append (GTK_BOX (box), gtk_file_chooser_widget_new (GTK_FILE_CHOOSER_ACTION_OPEN));
  gtk_box_append (GTK_BOX (box), gtk_video_new_for_filename ("/etc/os-release"));
  gtk_box_append (GTK_BOX (box), new_source_view ());
  gtk_box_append (GTK_BOX (box), new_terminal ());
  gtk_box_append (GTK_BOX (box), new_map ());
  gtk_widget_set_parent (gtk_emoji_chooser_new (), entry);
  adw_application_window_set_content (ADW_APPLICATION_WINDOW (window), box);
  check_ellipsis (GTK_WIDGET (window));
}

int
run (void)
{
  AdwApplication *app = adw_application_new ("org.gtkx.GlitterProbe", G_APPLICATION_NON_UNIQUE);

  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);

  return g_application_run (G_APPLICATION (app), 0, NULL);
}
