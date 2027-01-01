/* Opens Glitter's libraries in the process before anything asks for them by soname. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#define EXPORT __attribute__ ((visibility ("default")))
#define N_ELEMENTS(array) (sizeof (array) / sizeof *(array))

typedef struct
{
  const char *name;
  int minimum;
  const char *libraries[6];
} Group;

#define ALWAYS INT_MAX
#define GROUP(name, minimum, ...) { #name, minimum, { __VA_ARGS__ } },

static const Group groups[] = {
#include "groups.def"
};

static const Group libshumate_groups[] = {
#include "libshumate.def"
};

#undef GROUP
#undef ALWAYS

/* Libraries that have an archive of their own, with the groups that only they need. An application that needs one
 * unpacks it over the main archive. */
static const struct
{
  const char *name;
  const Group *groups;
  size_t n_groups;
} optional_libraries[] = {
  { "libgtksourceview-5.so.0", NULL, 0 },
  { "libvte-2.91-gtk4.so.0", NULL, 0 },
  { "libshumate-1.0.so.1", libshumate_groups, N_ELEMENTS (libshumate_groups) },
};

static const char *const system_dirs[] = { "/usr/lib/" MULTIARCH, "/usr/lib64" };

static char *
join (const char *folder, const char *name)
{
  char *path;

  if (asprintf (&path, "%s/%s", folder, name) < 0)
    abort ();

  return path;
}

/* Reads the version in the file name of the system's copy, or returns -1 without one. */
static int
system_version (const char *library)
{
  for (size_t i = 0; i < N_ELEMENTS (system_dirs); i++)
    {
      char *path = join (system_dirs[i], library);
      char target[PATH_MAX];
      const char *suffix, *found = realpath (path, target);
      int version = 0;

      free (path);
      if (!found)
        continue;

      suffix = strstr (target, ".so.");
      if (suffix)
        sscanf (suffix, ".so.%*d.%d", &version);
      return version;
    }

  return -1;
}

/* The libraries of a group share private symbols, so they all come from the system or all from Glitter. */
static int
is_carried (const Group *group)
{
  for (const char *const *library = group->libraries; *library; library++)
    if (system_version (*library) < group->minimum)
      return 1;

  return 0;
}

/* Returns the release of the copy in a folder, or -1 without one. A single executable unpacks the loader to /tmp, where
 * any user can put a VERSION and libraries, so a folder with the sticky bit of a shared one holds no copy. */
static int
copy_release (const char *root)
{
  struct stat info;
  char *path;
  FILE *file;
  int release = -1;

  if (stat (root, &info) != 0 || info.st_mode & S_ISVTX)
    return -1;

  path = join (root, "VERSION");
  file = fopen (path, "r");
  free (path);
  if (file)
    {
      if (fscanf (file, GLITTER_MAJOR ".%d", &release) != 1)
        release = -1;
      fclose (file);
    }

  return release;
}

/* Neither binds the calls between the libraries nor makes their symbols global, so that a library that replaces
 * functions of another one, such as gtk4-layer-shell, can still be opened afterward. */
static int
open_library (const char *folder, const char *library)
{
  char *path = join (folder, library);
  void *handle = dlopen (path, RTLD_LAZY | RTLD_LOCAL);

  free (path);

  return handle != NULL;
}

static int
open_groups (const char *libdir, const Group *list, size_t n_groups)
{
  for (size_t i = 0; i < n_groups; i++)
    if (is_carried (&list[i]))
      {
        char *folder = join (libdir, list[i].name);

        for (const char *const *library = list[i].libraries; *library; library++)
          if (!open_library (folder, *library))
            return 0;
        free (folder);
      }

  return 1;
}

/* Returns the folder that holds a file, or an empty string when the file is gone. */
static char *
folder_of (const char *file)
{
  char *path = realpath (file, NULL);

  if (!path)
    return strdup ("");
  *strrchr (path, '/') = '\0';

  return path;
}

/* Returns the folder of the application's own copy, which may not exist, or NULL when it is unknown. A single
 * executable unpacks the loader without its libraries, and then they are in a glitter folder beside the executable. */
static char *
own_copy (void)
{
  Dl_info loader;
  char *copy;

  if (!dladdr ((const void *) copy_release, &loader))
    return NULL;
  copy = folder_of (loader.dli_fname);

  if (copy_release (copy) < 0)
    {
      free (copy);
      copy = join (folder_of ("/proc/self/exe"), "glitter");
    }

  return copy;
}

/* Opens a library that the copy or the application's own one has. A shared copy may lack one that the application needs. */
static int
open_optional_library (const char *root, const char *own, const char *library, const Group *list, size_t n_groups)
{
  const char *const copies[] = { root, own };

  for (size_t i = 0; i < N_ELEMENTS (copies); i++)
    {
      char *libdir = join (copies[i], "lib");
      char *path = join (libdir, library);
      int found = access (path, F_OK) == 0;
      int opened = found && open_groups (libdir, list, n_groups) && open_library (libdir, library);

      free (path);
      free (libdir);
      if (found)
        return opened;
    }

  return 1;
}

/* Returns NULL, or a message when a library does not open. */
EXPORT const char *
glitter_open (void)
{
  const char *shared = "/usr/lib/glitter/" GLITTER_MAJOR;
  char *own = own_copy ();
  const char *root = own && copy_release (own) > copy_release (shared) ? own : shared;
  char *libdir;

  if (!own || copy_release (root) < 0)
    return "Glitter does not find its libraries";
  libdir = join (root, "lib");

  if (!open_groups (libdir, groups, N_ELEMENTS (groups)) || !open_library (libdir, "libgtk-4.so.1") ||
      !open_library (libdir, "libadwaita-1.so.0"))
    return dlerror ();
  free (libdir);

  for (size_t i = 0; i < N_ELEMENTS (optional_libraries); i++)
    if (!open_optional_library (root, own, optional_libraries[i].name, optional_libraries[i].groups,
                                optional_libraries[i].n_groups))
      return dlerror ();
  free (own);

  return NULL;
}

/* Node provides this function. It is weak so that other programs can load the module too. */
extern int napi_throw_error (void *env, const char *code, const char *message) __attribute__ ((weak));

EXPORT void *
napi_register_module_v1 (void *env, void *exports)
{
  const char *message = glitter_open ();

  if (message)
    napi_throw_error (env, NULL, message);

  return exports;
}
