/*
 * Materials of the web version (blacksmith mod, step 1)
 *
 * Monsters drop materials which are collected for upgrading items at the
 * blacksmith. Every dropped piece is a unique item (like money), created
 * from the table below, so saved games stay compatible: the items live in
 * the "added items" part of the save. Pictures:
 *  - inventory icons: an extra icon library IKONYnn.LIB (18 icons 45x55)
 *  - floor pictures: MATnn.PCX
 * The web build embeds both in /webassets/materials and copies them to the
 * items directory of the game before the items are loaded.
 *
 * Names are in Kamenicky encoding (like all texts of the game).
 */
#include <platform/platform.h>
#include <libs/event.h>
#include <libs/memman.h>
#include "globals.h"
#include <string.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    const char *monster;   // prefix of the monster name ("Ohniv*" = special rule)
    const char *name;
    const char *desc;
    int chance;            // drop chance in percent
    int price;
} MATERIAL_DEF;

static const MATERIAL_DEF materials[] = {
  {"Sk", "Sk" "\xA9" "et" "\xA1" " ruda", "Hrub" "\x98" " kus rezav" "\x82" " rudy", 25, 5},  // 0 Skřetí ruda
  {"Stryga", "Stryg" "\xA1" " odvar", "Zelen" "\x98" " p" "\xA0" "chnouc" "\xA1" " odvar", 40, 10},  // 1 Strygí odvar
  {"Dryada", "T" "\x88" "tiva dry" "\xA0" "dy", "Tenk" "\xA0" " st" "\xA9" "\xA1" "b" "\xA9" "it" "\xA0" " t" "\x88" "tiva", 40, 8},  // 2 Tětiva dryády (40 + 15 = 55 %)
  {"Apagh", "Tes" "\xA0" "k apagha", "Ostr" "\x98" " zahnut" "\x98" " tes" "\xA0" "k", 30, 8},  // 3 Tesák apagha
  {"Bruxa", "Up" "\xA1" "\xA9" "\xA1" " bl" "\xA0" "na", "Svra" "\xA8" "t" "\x88" "l" "\xA0" " tmav" "\x88" " rud" "\xA0" " bl" "\xA0" "na", 50, 15},  // 4 Upíří blána
  {"Duch", "Esence ducha", "Ml" "\x82" "\x87" "n" "\xA0" " mlha v lahvi" "\x87" "ce", 40, 12},  // 5 Esence ducha
  {"Knecht", "\x80" "ern" "\xA0" " ocel", "\x97" "lomek tmav" "\x82" "ho pl" "\xA0" "tu", 25, 10},  // 6 Černá ocel
  {"Mnich", "Ritu" "\xA0" "ln" "\xA1" " pe" "\x87" "e" "\x9F", "Mal" "\x98" " o" "\xA8" "oupan" "\x98" " kovov" "\x98" " symbol", 25, 10},  // 7 Rituální pečeť
  {"Pira", "Piran" "\xA1" " zub", "Drobn" "\x98" " troj" "\xA3" "heln" "\xA1" "kov" "\x98" " zub", 15, 5},  // 8 Piraní zub
  {"Vodn", "Vodn" "\xA1" " j" "\xA0" "dro", "Z" "\xA0" "\xA9" "iv" "\x82" " modr" "\x82" " j" "\xA0" "dro", 40, 15},  // 9 Vodní jádro
  {"Pavouk", "Pavou" "\x87" "\xA1" " vl" "\xA0" "kno", "Zamotan" "\x82" " " "\xA8" "edob" "\xA1" "l" "\x82" " vl" "\xA0" "kno", 40, 10},  // 10 Pavoučí vlákno
  {"Grifon", "Grifon" "\xA1" " dr" "\xA0" "p", "Mohutn" "\x98" " zlatohn" "\x88" "d" "\x98" " dr" "\xA0" "p", 40, 20},  // 11 Grifoní dráp
  {"Mag (", "Magick" "\x98" " krystal", "Fialov" "\x98" " krystal pln" "\x98" " many", 15, 12},  // 12 Magický krystal
  {"Golem", "Kost golema", "Popraskan" "\xA0" " star" "\xA0" " kost", 60, 20},  // 13 Kost golema
  {"Ledov", "Dra" "\x87" "\xA1" " " "\xA8" "upina", "Ostr" "\xA0" " ledov" "\x88" " modr" "\xA0" " " "\xA8" "upina", 100, 80},  // 14 Dračí šupina
  {"Ohniv*", "\x92" "hav" "\x98" " uhl" "\xA1" "k", "Kus l" "\xA0" "vy, kter" "\x98" " nevychladne", 30, 15},  // 15 Žhavý uhlík
  {"Tworg", "Roh tworga", "Zahnut" "\x98" " roh s chlupy", 40, 15},  // 16 Roh tworga
  {"Ohniv*drak", "Ohniv" "\xA0" " " "\xA8" "upina", "\x92" "hnouc" "\xA1" " " "\xA8" "upina ohniv" "\x82" "ho draka", 100, 80},  // 17 Ohnivá šupina
  // Zapomenuté doly (second icon library)
  {"Proklet" "\x98" " horn" "\xA1" "k", "Proklet" "\x98" " kahan", "Lampa s proklet" "\x98" "m plamenem", 60, 10},  // 18 Prokletý kahan (60 + 15 = 75 %)
  {"D" "\x96" "ln" "\xA1" " zlobr", "Zlob" "\xA9" "\xA1" " kel", "Vylomen" "\x98" " kel d" "\x96" "ln" "\xA1" "ho zlobra", 50, 15},  // 19 Zlobří kel
  {"Krystalov" "\x98" " pavouk", "Krystal z h" "\xA9" "betu", "Fialov" "\x98" " krystal s chitinem", 40, 14},  // 20 Krystal z hřbetu
  {"Str" "\xA0" "\x91" "ce hlubin", "Srdce hlubin", "K" "\xA0" "men se " "\x91" "hnouc" "\xA1" "mi " "\x91" "ilami", 100, 150},  // 21 Srdce hlubin
};

#define IT_LIB_SIZE_PUBLIC 18      // icons in one IKONYnn.LIB
#define MATERIAL_COUNT ((int)(sizeof(materials)/sizeof(materials[0])))
#define MATERIAL_MAGIC 0x5EDA     // TITEM.rezerva[10]; rezerva[11] = material index

static int material_icon_base = -1;    // first icon number of the materials
static int material_pic_handle = -1;   // handle of MAT00.PCX
static int material_lib_index = -1;    // number of our IKONYnn.LIB

#ifdef __EMSCRIPTEN__
int web_copy_file(const char *src, const char *dst_dir, const char *dst_name);
int web_copy_dir(const char *src_dir, const char *dst_dir);
#endif

// called from load_items() before the icon libraries are registered
void materials_install_icons(void) {
#ifdef __EMSCRIPTEN__
    char name[32];
    int i = 0;
    if (material_lib_index < 0) {
        while (1) {
            sprintf(name, "IKONY%02d.LIB", i);
            if (!test_file_exist(SR_ITEMS, name)) break;
            i++;
        }
        if (!web_copy_file("/webassets/materials/MATERIAL.LIB", gpathtable[SR_ITEMS], name)) {
            SEND_LOG("(MATERIALS) Icon library not installed");
            return;
        }
        material_lib_index = i;
        // materials 18.. live in the next library
        sprintf(name, "IKONY%02d.LIB", i + 1);
        if (!web_copy_file("/webassets/materials/MATERIA2.LIB", gpathtable[SR_ITEMS], name))
            SEND_LOG("(MATERIALS) Second icon library not installed");
        // the blacksmith's house in Caredbar
        web_copy_file("/webassets/smith/KOVACA.PCX", gpathtable[SR_GRAFIKA], "KOVACA.PCX");
        web_copy_file("/webassets/smith/KOVACB.PCX", gpathtable[SR_GRAFIKA], "KOVACB.PCX");
        // Elfir's house
        web_copy_file("/webassets/smith/ELFIRA.PCX", gpathtable[SR_GRAFIKA], "ELFIRA.PCX");
        web_copy_file("/webassets/smith/ELFIRB.PCX", gpathtable[SR_GRAFIKA], "ELFIRB.PCX");
        // Zapomenuté doly
        web_copy_file("/webassets/doly/DOLY.MAP", gpathtable[SR_MAP], "DOLY.MAP");
        web_copy_file("/webassets/doly/DOLY.TXT", gpathtable[SR_MAP], "DOLY.TXT");
        web_copy_file("/webassets/doly/DOLY.DEC", gpathtable[SR_MAP], "DOLY.DEC");   // things in its rooms
        web_copy_dir("/webassets/doly/deco", gpathtable[SR_ENEMIES]);
        web_copy_dir("/webassets/doly/mobs", gpathtable[SR_ENEMIES]);   // the mine's monsters
        web_copy_dir("/webassets/doly/sounds", gpathtable[SR_ZVUKY]);   // and their own sounds
        web_copy_file("/webassets/globmap/ROVMAP21.PCX", gpathtable[SR_DIALOGS], "ROVMAP21.PCX");   // its label on the global map
        {
            static const char *tex[] = {"DOLYW01A", "DOLYW01B", "DOLYW02A", "DOLYW02B", "DOLYW03A", "DOLYW03B",
                "DOLYW04A", "DOLYW04B", "DOLYF01A", "DOLYF01B", "DOLYC01A", "DOLYC01B", "DOLYVA", "DOLYVB", "DOLYS01A", "DOLYS01B",
                "DOLYD0A", "DOLYD0B", "DOLYD1A", "DOLYD1B", "DOLYD2A", "DOLYD2B", "DOLYD3A", "DOLYD3B", "DOLYX01A", "DOLYX01B",
                "DOLYE01A", "DOLYE01B", "DOLYE02A", "DOLYE02B", "DOLYE03A", "DOLYE03B", "DOLYE04A", "DOLYE04B",
                "DOLYE05A", "DOLYE05B", "DOLYE06A", "DOLYE06B", "DOLYE07A", "DOLYE07B"};   // decorated walls
            size_t t;
            for (t = 0; t < sizeof(tex) / sizeof(tex[0]); t++) {
                char src[64], dst[32];
                sprintf(src, "/webassets/doly/%s.PCX", tex[t]);
                sprintf(dst, "%s.PCX", tex[t]);
                web_copy_file(src, gpathtable[SR_GRAFIKA], dst);
            }
        }
        for (i = 0; i < MATERIAL_COUNT; i++) {
            char src[64];
            sprintf(src, "/webassets/materials/MAT%02d.PCX", i);
            sprintf(name, "MAT%02d.PCX", i);
            web_copy_file(src, gpathtable[SR_ITEMS], name);
        }
    }
    material_icon_base = material_lib_index * IT_LIB_SIZE_PUBLIC;
#endif
}

// called at the end of load_items(): floor pictures get their own handles
void materials_register_pictures(int *hl) {
    char name[32];
    int i;
    if (material_icon_base < 0) return;
    sprintf(name, "MAT%02d.PCX", 0);
    if (!test_file_exist(SR_ITEMS, name)) { material_icon_base = -1; return; }
    material_pic_handle = *hl;
    for (i = 0; i < MATERIAL_COUNT; i++) {
        sprintf(name, "MAT%02d.PCX", i);
        def_handle((*hl)++, name, pcx_fade_decomp, SR_ITEMS);
    }
    SEND_LOG("(MATERIALS) %d materials ready, icons from %d, pictures from handle %d",
             MATERIAL_COUNT, material_icon_base, material_pic_handle);
}

static void material_fill(TITEM *t, int k) {
    if (t->rezerva[9] > 1) {
        char buf[64];
        snprintf(buf, sizeof(buf), "%s (%d)", materials[k].name, t->rezerva[9]);
        strcopy_n(t->jmeno, buf, sizeof(t->jmeno));
    } else
        strcopy_n(t->jmeno, materials[k].name, sizeof(t->jmeno));
    strcopy_n(t->popis, materials[k].desc, sizeof(t->popis));
    t->ikona = (unsigned short)(material_icon_base + k);
    t->vzhled = (unsigned short)(material_pic_handle + k - face_arr[0]);
    t->rezerva[10] = MATERIAL_MAGIC;
    t->rezerva[11] = (short)k;
}

int material_of_item(int item) {
    const TITEM *t;
    if (item <= 0 || item > item_count) return -1;
    t = glob_items + item - 1;
    if (t->rezerva[10] != MATERIAL_MAGIC) return -1;
    if (t->rezerva[11] < 0 || t->rezerva[11] >= MATERIAL_COUNT) return -1;
    return t->rezerva[11];
}

// creates one piece of material k, returns the item number (0 = not available)
short material_create(int k) {
    TITEM t;
    int i, base = -1;
    if (material_icon_base < 0 || k < 0 || k >= MATERIAL_COUNT) return 0;
    // a plain "other" item (gem) of the game as the template
    for (i = 0; i < it_count_orgn; i++)
        if (glob_items[i].druh == TYP_OTHER && glob_items[i].umisteni == PL_NIKAM) { base = i; break; }
    if (base < 0) return 0;
    t = glob_items[base];
    memset(t.zmeny, 0, sizeof(t.zmeny));
    memset(t.podminky, 0, sizeof(t.podminky));
    t.spell = 0; t.magie = 0; t.use_event = 0; t.user_value = 0; t.keynum = 0;
    t.hmotnost = 1;
    t.cena = (unsigned short)materials[k].price;
    t.cena_high = 0;
    t.flags = 0;
    t.rezerva[9] = 1;
    material_fill(&t, k);
    return create_unique_item(&t);
}

// pictures and texts of materials in a loaded game follow the current version
void materials_fixup_items(void) {
    int i;
    smith_fix_descriptions();
    if (material_icon_base < 0) return;
    for (i = it_count_orgn; i < item_count; i++) {
        TITEM *t = glob_items + i;
        if (t->rezerva[10] == MATERIAL_MAGIC && !(t->flags & ITF_FREE)
            && t->rezerva[11] >= 0 && t->rezerva[11] < MATERIAL_COUNT)
            material_fill(t, t->rezerva[11]);
    }
}

static int name_starts(const char *name, const char *prefix) {
    return strncmp(name, prefix, strlen(prefix)) == 0;
}

// which material a monster drops (-1 = none)
int material_for_monster(const char *name) {
    int k;
    if (name_starts(name, "Ohniv")) return strstr(name, "drak") ? 17 : 15;
    for (k = 0; k < MATERIAL_COUNT; k++)
        if (materials[k].monster[strlen(materials[k].monster) - 1] != '*'
            && name_starts(name, materials[k].monster)) return k;
    return -1;
}

// roll for a drop when a monster dies; elites always drop
#define MATERIAL_CHANCE_BONUS 15   // percent points added to every chance of the table
#define MATERIAL_DOUBLE_CHANCE 5   // percent: a second piece

// the material of a killed monster; *extra gets a second piece now and then (or 0)
short material_roll_drop(const char *name, int elite, short *extra) {
    int k = material_for_monster(name);
    int chance;
    if (extra) *extra = 0;
    if (k < 0 || material_icon_base < 0) return 0;
    chance = materials[k].chance + MATERIAL_CHANCE_BONUS;
    if (!elite && rnd(100) >= chance) return 0;
    if (extra && rnd(100) < MATERIAL_DOUBLE_CHANCE) *extra = material_create(k);
    SEND_LOG("(MATERIALS) Drop: %d from '%s'%s", k, name, extra && *extra ? " (two)" : "");
    return material_create(k);
}

// web: state of the materials for testing (JSON)
const char *web_materials_debug(void) {
    static char out[2048];
    int i, n = 0;
    char f1[16] = "MAT00.PCX", f2[16];
    sprintf(f2, "IKONY%02d.LIB", material_lib_index < 0 ? 0 : material_lib_index);
    n += snprintf(out + n, sizeof(out) - n,
        "{\"icon_base\":%d,\"pic_handle\":%d,\"lib\":%d,\"face0\":%d,\"ikon_libs\":%d,\"items\":%d,\"orgn\":%d,"
        "\"mat00\":%d,\"lib_exists\":%d,\"path\":\"%s\"",
        material_icon_base, material_pic_handle, material_lib_index, face_arr[0], ikon_libs,
        item_count, it_count_orgn, test_file_exist(SR_ITEMS, f1), test_file_exist(SR_ITEMS, f2),
        gpathtable[SR_ITEMS]);
    if (material_pic_handle >= 0) {
        THANDLE_DATA *h = get_handle(material_pic_handle);
        n += snprintf(out + n, sizeof(out) - n, ",\"h\":{\"file\":\"%.12s\",\"status\":%d,\"offset\":%u,\"path\":%d}",
                      h->src_file, h->status, (unsigned)h->offset, h->path);
    }
    n += snprintf(out + n, sizeof(out) - n, ",\"mats\":[");
    for (i = it_count_orgn; i < item_count && n < (int)sizeof(out) - 80; i++) {
        const TITEM *t = glob_items + i;
        if (t->rezerva[10] != MATERIAL_MAGIC) continue;
        n += snprintf(out + n, sizeof(out) - n, "[%d,%d,%d,%d,%d],", i + 1, t->rezerva[11], t->ikona, t->vzhled, t->rezerva[9]);
    }
    if (out[n - 1] == ',') n--;
    n += snprintf(out + n, sizeof(out) - n, "],\"sel\":%d,\"inv\":[", (int)(human_selected - postavy));
    for (i = 0; i < POCET_POSTAV && n < (int)sizeof(out) - 200; i++) {
        int j;
        if (!postavy[i].used) continue;
        n += snprintf(out + n, sizeof(out) - n, "[");
        for (j = 0; j < postavy[i].inv_size && n < (int)sizeof(out) - 20; j++)
            n += snprintf(out + n, sizeof(out) - n, "%d,", postavy[i].inv[j]);
        if (out[n - 1] == ',') n--;
        n += snprintf(out + n, sizeof(out) - n, "],");
    }
    if (out[n - 1] == ',') n--;
    snprintf(out + n, sizeof(out) - n, "]}");
    return out;
}

/* ------------------------------------------------------------------------
 * Stacks: a material item carries a count (TITEM.rezerva[9], 0 = 1).
 * Name, price and weight of the item follow the count.
 * ------------------------------------------------------------------------ */

#define MATERIAL_COUNT_FIELD 9
#define MATERIAL_STACK_MAX 999

int material_count(int item) {
    int c;
    if (material_of_item(item) < 0) return 0;
    c = glob_items[item - 1].rezerva[MATERIAL_COUNT_FIELD];
    return c < 1 ? 1 : c;
}

void material_set_count(int item, int count) {
    TITEM *t = glob_items + item - 1;
    int k = t->rezerva[11];
    int32_t price = (int32_t)materials[k].price * count;
    t->rezerva[MATERIAL_COUNT_FIELD] = (short)count;
    if (count > 1) {
        char buf[64];
        snprintf(buf, sizeof(buf), "%s (%d)", materials[k].name, count);
        strcopy_n(t->jmeno, buf, sizeof(t->jmeno));
    } else {
        strcopy_n(t->jmeno, materials[k].name, sizeof(t->jmeno));
    }
    t->cena = (unsigned short)(price & 0xFFFF);
    t->cena_high = (unsigned short)(price >> 16);
    t->hmotnost = (short)((count + 4) / 5);      // 5 pieces weigh as one gem
}

// tries to add the material item to a stack of the same material in the
// inventory; on success the item disappears (its slot in the item list is freed)
int material_merge_into_inv(short *inv, int inv_size, short item) {
    int k = material_of_item(item), i;
    if (k < 0) return 0;
    for (i = 0; i < inv_size; i++) {
        int c, add;
        if (!inv[i] || inv[i] == item || material_of_item(inv[i]) != k) continue;
        c = material_count(inv[i]);
        add = material_count(item);
        if (c + add > MATERIAL_STACK_MAX) continue;
        material_set_count(inv[i], c + add);
        glob_items[item - 1].flags |= ITF_FREE;
        glob_items[item - 1].rezerva[10] = 0;
        return 1;
    }
    return 0;
}

// merges all materials of a null-terminated item list into the inventory,
// the merged items are removed from the list; returns how many remain
int material_merge_list(short *inv, int inv_size, short *list) {
    int r = 0, w = 0;
    if (list == NULL) return 0;
    for (r = 0; list[r]; r++) {
        short it = (short)abs(list[r]);
        if (material_merge_into_inv(inv, inv_size, it)) continue;
        list[w++] = list[r];
    }
    list[w] = 0;
    return w;
}

int materials_icon_base(void) { return material_icon_base; }

int material_total(void) { return MATERIAL_COUNT; }

const char *material_name(int k) {
    return k >= 0 && k < MATERIAL_COUNT ? materials[k].name : "";
}

// takes n pieces from the stack in the slot (the slot is emptied when nothing remains)
void material_take_from_stack(short *slot, int n) {
    int c = material_count(*slot);
    if (c <= 0) return;
    if (n >= c) {
        glob_items[*slot - 1].flags |= ITF_FREE;
        glob_items[*slot - 1].rezerva[10] = 0;
        *slot = 0;
    } else {
        material_set_count(*slot, c - n);
    }
}
