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
#include <stdio.h>
#include <stdlib.h>
#include "temp_storage.h"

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

// the saved state of the mine belongs to one version of DOLY.MAP: when the
// map file changes (a new layout), the old state and respawn data are dropped
void doly_check_state(const char *map) {
    FILE *f;
    uint32_t h = 2166136261u, old = 0;
    int c;
    if (map == NULL || istrcmp(map, "DOLY.MAP") != 0) return;
    f = fopen_icase(build_pathname(2, gpathtable[SR_MAP], "DOLY.MAP"), "rb");
    if (f == NULL) return;
    while ((c = fgetc(f)) != EOF) { h ^= (uint32_t)c; h *= 16777619u; }
    fclose(f);
    if (temp_storage_find("doly.ver") == (int32_t)sizeof(old)) temp_storage_retrieve("doly.ver", &old, sizeof(old));
    if (old == h) return;
    if (old != 0 || temp_storage_find("DOLY.MAP") >= 0) {
        SEND_LOG("(DOLY) The mine changed, its old state is dropped");
        temp_storage_delete("DOLY.MAP");
        temp_storage_delete("DOLY.MAP.rsp");
    }
    temp_storage_store("doly.ver", &h, sizeof(h));
}

/* ------------------------------------------------------------------------
 * Loot of the mine's monsters: items of the game besides money (the money
 * is in the monster records) and materials. Items are numbers in ITEMS.DAT
 * (1-based); an item whose place does not match is left out, so another
 * edition of ITEMS.DAT cannot drop something strange.
 * ------------------------------------------------------------------------ */

#define IT_KOZENA_VESTA     2    // Kožená vesta (armour)
#define IT_KROUZKOVA_ZBROJ  3    // Kroužková zbroj (armour)
#define IT_DVOUBRITA_SEKYRA 20   // Dvoubřitá sekyra (weapon)
#define IT_VYSOKE_BOTY      23   // Vysoké kožené boty
#define IT_LECIVY_LEKTVAR   40   // Léčivý lektvar
#define IT_MANA_LEKTVAR     41   // Mana lektvar

typedef struct { short item; short chance; short place; } DOLY_LOOT;   // chance in tenths of a percent

static const struct {
    const char *name;            // monster name (Kamenicky)
    DOLY_LOOT loot[6];
} doly_loot[] = {
    {"Proklet" "\x98" " horn" "\xA1" "k", {      // Prokletý horník
        {IT_LECIVY_LEKTVAR, 200, PL_NIKAM}, {IT_VYSOKE_BOTY, 80, PL_NOHY}, {IT_KOZENA_VESTA, 40, PL_TELO_H}, {0, 0, 0}}},
    {"D" "\x96" "ln" "\xA1" " zlobr", {          // Důlní zlobr
        {IT_DVOUBRITA_SEKYRA, 120, PL_RUKA}, {IT_KOZENA_VESTA, 70, PL_TELO_H}, {IT_KROUZKOVA_ZBROJ, 35, PL_TELO_H},
        {IT_LECIVY_LEKTVAR, 150, PL_NIKAM}, {0, 0, 0}}},
    {"Krystalov" "\x98" " pavouk", {             // Krystalový pavouk
        {IT_MANA_LEKTVAR, 220, PL_NIKAM}, {IT_LECIVY_LEKTVAR, 100, PL_NIKAM}, {0, 0, 0}}},
    {"Str" "\xA0" "\x91" "ce hlubin", {          // Strážce hlubin: always
        {IT_KROUZKOVA_ZBROJ, 1000, PL_TELO_H}, {IT_LECIVY_LEKTVAR, 1000, PL_NIKAM}, {IT_LECIVY_LEKTVAR, 1000, PL_NIKAM},
        {IT_MANA_LEKTVAR, 1000, PL_NIKAM}, {0, 0, 0}}},
};

// fills a 0-terminated list with the loot of a killed monster; elites roll twice as well
int doly_roll_loot(const char *name, int elite, short *out, int max) {
    size_t m;
    int n = 0, i;
    for (m = 0; m < sizeof(doly_loot) / sizeof(doly_loot[0]); m++) {
        if (strcmp(name, doly_loot[m].name) != 0) continue;
        for (i = 0; doly_loot[m].loot[i].item && n < max - 1; i++) {
            const DOLY_LOOT *l = &doly_loot[m].loot[i];
            int chance = elite ? l->chance * 2 : l->chance;
            if (l->item > it_count_orgn) continue;
            if (glob_items[l->item - 1].umisteni != l->place) continue;
            if (rnd(1000) >= chance) continue;
            out[n++] = l->item;
        }
        break;
    }
    out[n] = 0;
    if (n) SEND_LOG("(DOLY) Loot of '%s': %d items", name, n);
    return n;
}

// actions of a monster in a round of battle: the cursed miner swings his
// pickaxe once or twice, at random
int doly_mob_actions(const char *name, int ap) {
    size_t n = strlen(name), m = strlen(doly_loot[0].name);
    if (n >= m && strcmp(name + n - m, doly_loot[0].name) == 0) return 1 + rnd(2);   // elites too ("Elitní ...")
    return ap;
}
