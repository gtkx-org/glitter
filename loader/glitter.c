/* Opens Glitter's libraries in the process before anything asks for them by soname. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

#define EXPORT __attribute__ ((visibility ("default")))
#define N_ELEMENTS(array) (sizeof (array) / sizeof *(array))

typedef struct
{
  const char *name;
  int minimum;
  const char *libraries[6];
} Group;

static const Group groups[] = {
#define GROUP(name, minimum, ...) { #name, minimum, { __VA_ARGS__ } },
#include "groups.def"
#undef GROUP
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

/* Returns the folder of the copy to open, or NULL without one. A single executable unpacks the loader without its
 * libraries, and then they are in a glitter folder beside the executable. */
static char *
find_copy (void)
{
  const char *shared = "/usr/lib/glitter/" GLITTER_MAJOR;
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

  if (copy_release (shared) >= copy_release (copy))
    {
      free (copy);
      copy = strdup (shared);
    }

  return copy_release (copy) < 0 ? NULL : copy;
}

/* Returns NULL, or a message when a library does not open. */
EXPORT const char *
glitter_open (void)
{
  char *root = find_copy ();
  char *libdir;

  if (!root)
    return "Glitter does not find its libraries";
  libdir = join (root, "lib");
  free (root);

  for (size_t i = 0; i < N_ELEMENTS (groups); i++)
    if (is_carried (&groups[i]))
      {
        char *folder = join (libdir, groups[i].name);

        for (const char *const *library = groups[i].libraries; *library; library++)
          if (!open_library (folder, *library))
            return dlerror ();
        free (folder);
      }

  if (!open_library (libdir, "libgtk-4.so.1") || !open_library (libdir, "libadwaita-1.so.0"))
    return dlerror ();
  free (libdir);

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
