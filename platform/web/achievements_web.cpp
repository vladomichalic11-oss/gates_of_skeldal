#include <stddef.h>
#include <emscripten.h>
#include "../achievements.h"

/* Web version: achievements are kept by the page (browser storage, shared by
 * all playthroughs on the device) which also shows the notification. */

void achievements_init(void) {}
void achievements_shutdown(void) {}

int8_t set_achievement(const char *id) {
    MAIN_THREAD_EM_ASM({
        if (Module.onAchievement) Module.onAchievement(UTF8ToString($0));
    }, id);
    return 0;
}

int8_t clear_achievement(const char *) { return -1; }
char achievements_available(void) { return 1; }
const char *achievements_backend_name(void) { return "web"; }
char *achievements_status(void) { return NULL; }
