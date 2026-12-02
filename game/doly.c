/*
 * Zapomenuté doly (web version): a new map of the mod. The map file is
 * built by tools/mkdoly.py and copied into the maps of the game when the
 * game starts (materials_install_icons). The way in is a wall of a nook on
 * the Plains (Pláně), the way out the west wall of the entrance shaft:
 * walking into them moves the party to the other map.
 */
#include <platform/platform.h>
#include <libs/event.h>
#include <libs/memman.h>
#include "globals.h"
#include <string.h>

static const struct {
    const char *map;
    int sector, dir;
    const char *to;
    int to_sector, to_dir;
} portals[] = {
    {"PLANE.MAP", 596, 1, "DOLY.MAP", 1, 1},
    {"DOLY.MAP", 1, 3, "PLANE.MAP", 596, 3},
};

void macro_load_another_map(const TMA_LOADLEV *z);

// walking into a wall: returns 1 when it was a way to another map
int doly_portal_bump(void) {
    size_t i;
    if (level_fname == NULL || battle) return 0;
    for (i = 0; i < sizeof(portals) / sizeof(portals[0]); i++) {
        TMA_LOADLEV lev;
        if (viewsector != portals[i].sector || viewdir != portals[i].dir) continue;
        if (istrcmp(level_fname, portals[i].map) != 0) continue;
        if (!check_file_exists(build_pathname(2, gpathtable[SR_MAP], portals[i].to))) return 0;
        memset(&lev, 0, sizeof(lev));
        strcopy_n(lev.name, portals[i].to, sizeof(lev.name));
        lev.start_pos = (short)portals[i].to_sector;
        lev.dir = (char)portals[i].to_dir;
        SEND_LOG("(DOLY) %s -> %s", portals[i].map, portals[i].to);
        macro_load_another_map(&lev);
        return 1;
    }
    return 0;
}
