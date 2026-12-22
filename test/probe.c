/* Loads Glitter the way an application does, and then a library that links GTK by soname. */
#include <dlfcn.h>
#include <stdio.h>

static void *
require (void *result)
{
  if (!result)
    fprintf (stderr, "%s\n", dlerror ());

  return result;
}

int
main (void)
{
  void *loader = require (dlopen ("/usr/lib/glitter-probe/glitter/glitter.node", RTLD_LAZY));
  const char *(*glitter_open) (void) = loader ? require (dlsym (loader, "glitter_open")) : NULL;
  const char *message = glitter_open ? glitter_open () : "no loader";
  void *app;
  int (*run) (void);

  if (message)
    {
      fprintf (stderr, "%s\n", message);
      return 1;
    }

  app = require (dlopen ("/usr/lib/glitter-probe/window.so", RTLD_NOW));
  run = app ? require (dlsym (app, "run")) : NULL;

  return run ? run () : 1;
}
