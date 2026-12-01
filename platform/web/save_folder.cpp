#include "../save_folder.h"

// The web shell mounts a persistent (IndexedDB backed) file system here
// before the game starts.
const char *get_default_savegame_directory(void) {
    return "/saves";
}
