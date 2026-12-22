/* Opens Glitter's libraries in the process before anything asks for them by soname. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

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

/* Returns the release of a copy of the given major version, or -1 without one. */
static int
copy_release (const char *root)
{
  char *path = join (root, "VERSION");
  FILE *file = fopen (path, "r");
  int release = -1;

  free (path);
  if (file)
    {
      if (fscanf (file, GLITTER_MAJOR ".%d", &release) != 1)
        release = -1;
      fclose (file);
    }

  return release;
}

static int
open_library (const char *folder, const char *library)
{
  char *path = join (folder, library);
  void *handle = dlopen (path, RTLD_LAZY | RTLD_GLOBAL);

  free (path);

  return handle != NULL;
}

/* Returns NULL, or a message when a library does not open. */
EXPORT const char *
glitter_open (void)
{
  const char *shared = "/usr/lib/glitter/" GLITTER_MAJOR;
  char own[PATH_MAX];
  const char *root = own;
  char *libdir;
  Dl_info info;

  if (!dladdr ((const void *) copy_release, &info) || !realpath (info.dli_fname, own))
    return "Glitter does not find its own folder";
  *strrchr (own, '/') = '\0';

  if (copy_release (shared) >= copy_release (own))
    root = shared;
  libdir = join (root, "lib");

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
