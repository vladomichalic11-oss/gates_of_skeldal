#include <string.h>
#if defined(__linux__) || defined(__EMSCRIPTEN__)
  #include <malloc.h>
#elif defined(__APPLE__)
  #include <stdlib.h>
#endif
