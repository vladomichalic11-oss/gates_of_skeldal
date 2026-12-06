/*
 * Blacksmith of the web version: upgrading items +1 .. +9
 *
 * An upgraded item is a unique copy of the original item (like the
 * materials): TITEM.rezerva[10] = UPGRADE_MAGIC, rezerva[7] = number of the
 * original item, rezerva[8] = level. The stats are always computed from the
 * original item, so nothing grows by rounding. Scripts of the game that ask
 * for an item also accept its upgraded copies (item_base_id).
 *
 * Costs follow the order in which the player meets the areas of the game:
 * weak items need few pieces of early materials, strong items need more,
 * later materials and from +3/+5 also a second and a third kind.
 *
 * The page talks to the blacksmith through web_smith_request(): requests are
 * done on the game thread (smith_poll), the answer is a JSON text.
 */
#include <platform/platform.h>
#include <libs/event.h>
#include <libs/memman.h>
#include <libs/cztable.h>
#include "globals.h"
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <stdarg.h>

#define ico_extract(n) (((const char *)ablock(ikon_libs + (n) / 18)) + 2993 * ((n) % 18))
#define UPGRADE_MAGIC 0x5EDB
#define UPGRADE_MAX 9

#define SMITH_MAP "CAREDBAR.MAP"
#define SMITH_SECTOR 603
#define SMITH_DIR 3

/* materials in the order of the areas of the game, with the expected number
 * of pieces from one walk through their area (drop chance x monsters) */
static const struct { int mat; float avail; } ladder[] = {
    { 0, 11.0f},   // Skřetí ruda       - skřetí jeskyně
    { 1,  5.6f},   // Strygí odvar      - skřetí jeskyně
    { 5,  6.0f},   // Esence ducha      - soutěska duší, začarovaný les
    {16,  4.4f},   // Roh tworga        - pláně
    {18,  5.4f},   // Prokletý kahan    - zapomenuté doly
    {20,  2.8f},   // Krystal z hřbetu  - zapomenuté doly
    {19,  2.5f},   // Zlobří kel        - zapomenuté doly
    { 2,  8.5f},   // Tětiva dryády     - les dryád
    { 3,  8.0f},   // Tesák apagha      - temný les
    { 4,  3.5f},   // Upíří blána       - temný les
    { 6,  9.0f},   // Černá ocel        - zviditelněné město
    { 7,  8.5f},   // Rituální pečeť    - zviditelněné město
    {11,  4.0f},   // Grifoní dráp      - větrná hora
    {12, 14.0f},   // Magický krystal   - větrná hora, jeskyně, podzemí
    { 8, 10.0f},   // Piraní zub        - pod vodou
    { 9,  3.6f},   // Vodní jádro       - pod vodou
    {15,  8.4f},   // Žhavý uhlík       - sopka
    {10,  4.0f},   // Pavoučí vlákno    - podzemí
};
#define LADDER_SIZE ((int)(sizeof(ladder)/sizeof(ladder[0])))

// item strength class 0..4: where on the ladder it starts and ends
static const int class_start[5] = {0, 1, 3, 8, 10};
static const int class_end[5]   = {9, 11, 13, 15, 17};
static const float class_mult[5] = {0.6f, 0.8f, 1.0f, 1.15f, 1.3f};

#define RARE_BONE 13      // Kost golema
#define RARE_ICE 14       // Dračí šupina
#define RARE_FIRE 17      // Ohnivá šupina
#define RARE_DEEP 21      // Srdce hlubin - the heart of a stone guardian, stands in for Kost golema

int material_count(int item);
int material_of_item(int item);

/* ------------------------------------------------------------------------ */

int item_upgrade_level(int item) {
    const TITEM *t;
    if (item <= 0 || item > item_count) return 0;
    t = glob_items + item - 1;
    if (t->rezerva[10] != UPGRADE_MAGIC) return 0;
    return t->rezerva[8];
}

// the original item of an upgraded copy (other items: the item itself)
int item_base_id(int item) {
    const TITEM *t;
    if (item <= 0 || item > item_count) return item;
    t = glob_items + item - 1;
    if (t->rezerva[10] != UPGRADE_MAGIC) return item;
    if (t->rezerva[7] <= 0 || t->rezerva[7] > it_count_orgn) return item;
    return t->rezerva[7];
}

static int32_t item_price(const TITEM *t) {
    return (int32_t)t->cena | ((int32_t)t->cena_high << 16);
}

static int item_upgradable(int item) {
    const TITEM *t;
    if (item <= 0 || item > item_count) return 0;
    if (material_of_item(item) >= 0) return 0;
    t = glob_items + item - 1;
    if (t->flags & ITF_FREE) return 0;
    if (t->umisteni == PL_NIKAM || t->umisteni == PL_SIP || t->umisteni == PL_BATOH) return 0;
    switch (t->druh) {
        case TYP_UTOC: case TYP_VRHACI: case TYP_STRELNA: case TYP_ZBROJ: return 1;
        case TYP_SPECIALNI: return t->umisteni == PL_PRSTEN || t->umisteni == PL_KRK;
        default: return 0;
    }
}

static int item_class(const TITEM *base) {
    int32_t p = item_price(base);
    if (p <= 0 || p > 1000000)
        p = (base->zmeny[VLS_UTOK_H] + base->zmeny[VLS_MGSIL_H] + 2 * base->zmeny[VLS_OBRAN_H]) * 60;
    if (p < 120) return 0;
    if (p < 400) return 1;
    if (p < 1300) return 2;
    if (p < 4000) return 3;
    return 4;
}

// the main value (attack of weapons, defence of armour, magic power): every
// level adds to the value it has now 15 %, the next 17 %, 19 %... (at least 1)
static short scale_pair(short v, int lvl) {
    int cur = v, n;
    if (v <= 0) return v;
    for (n = 1; n <= lvl; n++) {
        int pct = 15 + 2 * (n - 1);
        int next = (cur * (100 + pct) + 50) / 100;
        cur = next > cur ? next : cur + 1;
    }
    return (short)(cur > 30000 ? 30000 : cur);
}

static short scale_special(short v, int lvl) {
    int add;
    if (v <= 0) return v;
    add = (int)lroundf(v * 0.08f * lvl);
    if (add < lvl / 3) add = lvl / 3;
    return (short)(v + add);
}


// the description of an upgraded item: the numbers of the original text
// ("útok 7-9, mysl 8-12, obrana +2") replaced by the upgraded values
static int read_num(const char *s, int *i) {
    int v = 0;
    while (s[*i] >= '0' && s[*i] <= '9') { v = v * 10 + (s[*i] - '0'); (*i)++; }
    return v;
}

static void upgrade_text(const TITEM *base, const TITEM *up, char *out, int outsz) {
    static const int pairs[3][2] = {{VLS_UTOK_L, VLS_UTOK_H}, {VLS_OBRAN_L, VLS_OBRAN_H}, {VLS_MGSIL_L, VLS_MGSIL_H}};
    static const int singles[] = {VLS_SILA, VLS_SMAGIE, VLS_POHYB, VLS_OBRAT, VLS_MAXHIT, VLS_KONDIC, VLS_MAXMANA,
                                  VLS_OHEN, VLS_VODA, VLS_ZEME, VLS_VZDUCH, VLS_MYSL, VLS_HPREG, VLS_MPREG, VLS_VPREG};
    char buf[128];
    const char *src = base->popis;
    int i = 0, n = 0, k, len = (int)strnlen(src, sizeof(base->popis));
    char tmp[sizeof(base->popis) + 1];
    memcpy(tmp, src, len); tmp[len] = 0;
    src = tmp;
    while (src[i] && n < (int)sizeof(buf) - 16) {
        if (src[i] >= '0' && src[i] <= '9') {
            int start = i, a = read_num(src, &i), done = 0;
            if (src[i] == '-' && src[i + 1] >= '0' && src[i + 1] <= '9') {
                int j = i + 1, b = read_num(src, &j);
                for (k = 0; k < 3 && !done; k++)
                    if (base->zmeny[pairs[k][0]] == a && base->zmeny[pairs[k][1]] == b) {
                        n += sprintf(buf + n, "%d-%d", up->zmeny[pairs[k][0]], up->zmeny[pairs[k][1]]);
                        i = j; done = 1;
                    }
                if (!done) { memcpy(buf + n, src + start, j - start); n += j - start; i = j; }
                continue;
            }
            if ((start > 0 && src[start - 1] == '+') || src[i] == '%') {
                if (base->zmeny[VLS_OBRAN_L] == a && base->zmeny[VLS_OBRAN_H] == a) {
                    n += sprintf(buf + n, "%d", up->zmeny[VLS_OBRAN_L]); done = 1;
                }
                for (k = 0; k < (int)(sizeof(singles) / sizeof(singles[0])) && !done; k++)
                    if (base->zmeny[singles[k]] == a) { n += sprintf(buf + n, "%d", up->zmeny[singles[k]]); done = 1; }
            }
            if (!done) { memcpy(buf + n, src + start, i - start); n += i - start; }
            continue;
        }
        buf[n++] = src[i++];
    }
    buf[n] = 0;
    strcopy_n(out, buf, outsz);
}

// stats of the original item raised to the level
static void upgraded_item(const TITEM *base, int base_id, int lvl, TITEM *out) {
    int i;
    char name[64];
    int armour;
    *out = *base;
    // the main value grows at least by 1 per level: attack of weapons,
    // defence of armour; the rest only by percent
    armour = base->druh == TYP_ZBROJ;
    for (i = 0; i <= VLS_VPREG; i++) {
        int attack = i == VLS_UTOK_L || i == VLS_UTOK_H;
        int defence = i == VLS_OBRAN_L || i == VLS_OBRAN_H;
        if ((attack && !armour) || (defence && armour))
            out->zmeny[i] = scale_pair(base->zmeny[i], lvl);
        else
            out->zmeny[i] = scale_special(base->zmeny[i], lvl);
    }
    out->zmeny[VLS_MGSIL_L] = scale_pair(base->zmeny[VLS_MGSIL_L], lvl);
    out->zmeny[VLS_MGSIL_H] = scale_pair(base->zmeny[VLS_MGSIL_H], lvl);
    // armour without any defence gets a little of it
    if (base->druh == TYP_ZBROJ && base->zmeny[VLS_OBRAN_L] <= 0 && base->zmeny[VLS_OBRAN_H] <= 0) {
        out->zmeny[VLS_OBRAN_L] = (short)((lvl + 1) / 2);
        out->zmeny[VLS_OBRAN_H] = (short)((lvl + 1) / 2);
    }
    if (out->zmeny[VLS_UTOK_H] < out->zmeny[VLS_UTOK_L]) out->zmeny[VLS_UTOK_H] = out->zmeny[VLS_UTOK_L];
    if (out->zmeny[VLS_OBRAN_H] < out->zmeny[VLS_OBRAN_L]) out->zmeny[VLS_OBRAN_H] = out->zmeny[VLS_OBRAN_L];
    {
        int32_t p = item_price(base);
        if (p > 0 && p < 1000000) {
            p = p + p * 3 * lvl / 10;
            out->cena = (unsigned short)(p & 0xFFFF);
            out->cena_high = (unsigned short)(p >> 16);
        }
    }
    // name: "Jednobřitá sekyra +3"
    {
        char suffix[8];
        int room;
        snprintf(suffix, sizeof(suffix), " +%d", lvl);
        room = (int)sizeof(out->jmeno) - 1 - (int)strlen(suffix);
        snprintf(name, sizeof(name), "%.*s%s", room, base->jmeno, suffix);
        strcopy_n(out->jmeno, name, sizeof(out->jmeno));
    }
    upgrade_text(base, out, out->popis, (int)sizeof(out->popis));
    out->flags &= ~ITF_FREE;
    out->rezerva[7] = (short)base_id;
    out->rezerva[8] = (short)lvl;
    out->rezerva[10] = UPGRADE_MAGIC;
}

typedef struct {
    int mat[3];
    int count[3];
    int n;
    int32_t gold;
} UPGRADE_COST;

static int round_count(float f) {
    int c = (int)lroundf(f);
    return c < 1 ? 1 : c;
}

static int party_material(int k);

static void upgrade_cost(const TITEM *base, int lvl, UPGRADE_COST *c) {
    int cls = item_class(base);
    int pos = class_start[cls] + (int)lroundf((float)(lvl - 1) * (class_end[cls] - class_start[cls]) / (UPGRADE_MAX - 1));
    float avail, n1;
    int32_t price = item_price(base);
    if (pos >= LADDER_SIZE) pos = LADDER_SIZE - 1;
    avail = ladder[pos].avail / 8.0f;
    if (avail < 0.45f) avail = 0.45f;
    if (avail > 1.3f) avail = 1.3f;
    n1 = (2 + lvl) * class_mult[cls] * avail;
    c->n = 0;
    c->mat[c->n] = ladder[pos].mat;
    c->count[c->n++] = round_count(n1);
    // stronger items: a second, more common kind
    if ((cls == 2 && lvl >= 5) || (cls >= 3 && lvl >= 3)) {
        int p2 = pos - 3 < 0 ? 0 : pos - 3;
        float a2 = ladder[p2].avail / 8.0f;
        if (a2 < 0.45f) a2 = 0.45f;
        if (a2 > 1.3f) a2 = 1.3f;
        c->mat[c->n] = ladder[p2].mat;
        c->count[c->n++] = round_count((2 + lvl) * class_mult[cls] * a2 * 0.6f);
    }
    // the strongest: a rare piece too
    if ((cls == 4 && lvl >= 5) || (cls == 3 && lvl >= 7)) {
        c->mat[c->n] = lvl >= 9 ? RARE_FIRE : lvl >= 7 ? RARE_ICE : RARE_BONE;
        if (c->mat[c->n] == RARE_BONE && party_material(RARE_BONE) < 1 && party_material(RARE_DEEP) >= 1)
            c->mat[c->n] = RARE_DEEP;
        c->count[c->n++] = 1;
    }
    if (price <= 0 || price > 1000000) price = 25;
    if (price < 25) price = 25;
    c->gold = (int32_t)lroundf(price * 0.08f * lvl * (1.0f + lvl * 0.25f));
    if (c->gold < 10 * lvl) c->gold = 10 * lvl;
}

/* ------------------------------------------------------------------------
 * party: heroes standing with the party
 * ------------------------------------------------------------------------ */

static int in_party(int i) {
    return postavy[i].used && postavy[i].sektor == viewsector;
}

static int party_material(int k) {
    int i, j, sum = 0;
    for (i = 0; i < POCET_POSTAV; i++) if (in_party(i))
        for (j = 0; j < postavy[i].inv_size; j++)
            if (material_of_item(postavy[i].inv[j]) == k) sum += material_count(postavy[i].inv[j]);
    return sum;
}

void material_take_from_stack(short *slot, int n);

static void party_take_material(int k, int n) {
    int i, j;
    for (i = 0; i < POCET_POSTAV && n > 0; i++) if (in_party(i))
        for (j = 0; j < postavy[i].inv_size && n > 0; j++)
            if (material_of_item(postavy[i].inv[j]) == k) {
                int c = material_count(postavy[i].inv[j]);
                int t = c < n ? c : n;
                material_take_from_stack(&postavy[i].inv[j], t);
                n -= t;
            }
}

static short *item_slot(int h, int w, int s) {
    if (h < 0 || h >= POCET_POSTAV || !in_party(h)) return NULL;
    switch (w) {
        case 0: return s >= 0 && s < postavy[h].inv_size ? &postavy[h].inv[s] : NULL;
        case 1: return s >= 0 && s < HUMAN_PLACES ? &postavy[h].wearing[s] : NULL;
        case 2: return s >= 0 && s < HUMAN_RINGS ? &postavy[h].prsteny[s] : NULL;
    }
    return NULL;
}

int smith_here(void) {
    const char *f = level_fname;
    if (f == NULL) return 0;
    if (viewsector != SMITH_SECTOR || viewdir != SMITH_DIR) return 0;
    return istrcmp(f, SMITH_MAP) == 0;
}

/* ------------------------------------------------------------------------
 * JSON for the page
 * ------------------------------------------------------------------------ */

static char *json = NULL;
static size_t json_len, json_cap;

static void jadd(const char *fmt, ...) {
    va_list ap;
    int n;
    if (json == NULL) { json_cap = 65536; json = (char *)malloc(json_cap); json_len = 0; }
    for (;;) {
        va_start(ap, fmt);
        n = vsnprintf(json + json_len, json_cap - json_len, fmt, ap);
        va_end(ap);
        if (n >= 0 && (size_t)n < json_cap - json_len) { json_len += n; return; }
        json_cap *= 2;
        json = (char *)realloc(json, json_cap);
    }
}

// text of the game (Kamenicky) as a JSON string in windows-1250
static void jstr(const char *s) {
    char buf[256];
    int i;
    kamenik2windows(s, (int)strlen(s) < 255 ? (int)strlen(s) : 255, buf);
    buf[(int)strlen(s) < 255 ? strlen(s) : 255] = 0;
    jadd("\"");
    for (i = 0; buf[i]; i++) {
        unsigned char c = (unsigned char)buf[i];
        if (c == '"' || c == '\\') jadd("\\%c", c);
        else if (c < 32) jadd(" ");
        else jadd("%c", c);
    }
    jadd("\"");
}

static void jstats(const TITEM *t) {
    int i;
    jadd("[");
    for (i = 0; i < VLS_MGZIVEL; i++) jadd("%s%d", i ? "," : "", t->zmeny[i]);
    jadd("]");
}

// icons are copied for the page: offset into icon_buf for every icon number
static unsigned char *icon_buf = NULL;
static int icon_count = 0, icon_cap = 0;
static int *icon_nums = NULL;

static int icon_index(int ikona) {
    int i;
    for (i = 0; i < icon_count; i++) if (icon_nums[i] == ikona) return i;
    if (icon_count == icon_cap) {
        icon_cap = icon_cap ? icon_cap * 2 : 64;
        icon_buf = (unsigned char *)realloc(icon_buf, (size_t)icon_cap * 2993);
        icon_nums = (int *)realloc(icon_nums, sizeof(int) * icon_cap);
    }
    memcpy(icon_buf + (size_t)icon_count * 2993, ico_extract(ikona), 2993);
    icon_nums[icon_count] = ikona;
    return icon_count++;
}

static void smith_item_json(int h, int w, int s) {
    short *slot = item_slot(h, w, s);
    int item, base_id, lvl;
    const TITEM *t, *base;
    if (slot == NULL || !item_upgradable(*slot)) return;
    item = *slot;
    t = glob_items + item - 1;
    base_id = item_base_id(item);
    base = glob_items + base_id - 1;
    lvl = item_upgrade_level(item);
    jadd("{\"h\":%d,\"w\":%d,\"s\":%d,\"lvl\":%d,\"icon\":%d,\"type\":%d,\"name\":", h, w, s, lvl, icon_index(t->ikona), t->druh);
    jstr(t->jmeno);
    jadd(",\"st\":");
    jstats(t);
    if (lvl < UPGRADE_MAX) {
        TITEM next;
        UPGRADE_COST c;
        int i;
        upgraded_item(base, base_id, lvl + 1, &next);
        upgrade_cost(base, lvl + 1, &c);
        jadd(",\"next\":");
        jstats(&next);
        jadd(",\"gold\":%d,\"cost\":[", (int)c.gold);
        for (i = 0; i < c.n; i++)
            jadd("%s[%d,%d,%d]", i ? "," : "", c.mat[i], c.count[i], party_material(c.mat[i]));
        jadd("]");
    }
    jadd("},");
}

int materials_icon_base(void);
const char *material_name(int k);

static int material_worth(int k);

static void smith_build_json(const char *result) {
    int i, j, k;
    json_len = 0;
    icon_count = 0;
    jadd("{\"here\":%d,\"money\":%d,\"result\":\"%s\",\"heroes\":[", smith_here(), (int)money, result ? result : "");
    for (i = 0; i < POCET_POSTAV; i++) if (in_party(i)) {
        jadd("[%d,", i);
        jstr(postavy[i].jmeno);
        jadd("],");
    }
    if (json[json_len - 1] == ',') json_len--;
    jadd("],\"mats\":[");
    for (k = 0; k < material_total(); k++) {
        int ib = materials_icon_base();
        jadd("%s[%d,", k ? "," : "", party_material(k));
        jstr(material_name(k));
        jadd(",%d,%d]", ib >= 0 ? icon_index(ib + k) : -1, material_worth(k));
    }
    jadd("],\"items\":[");
    for (i = 0; i < POCET_POSTAV; i++) if (in_party(i)) {
        for (j = 0; j < HUMAN_PLACES; j++) smith_item_json(i, 1, j);
        for (j = 0; j < HUMAN_RINGS; j++) smith_item_json(i, 2, j);
        for (j = 0; j < postavy[i].inv_size; j++) smith_item_json(i, 0, j);
    }
    if (json[json_len - 1] == ',') json_len--;
    jadd("],\"icons\":%d}", icon_count);
    json[json_len] = 0;
}

static const char *smith_do_upgrade(int h, int w, int s) {
    short *slot = item_slot(h, w, s);
    int item, base_id, lvl, i;
    UPGRADE_COST c;
    TITEM next;
    if (!smith_here()) return "away";
    if (slot == NULL || !item_upgradable(*slot)) return "noitem";
    item = *slot;
    base_id = item_base_id(item);
    lvl = item_upgrade_level(item);
    if (lvl >= UPGRADE_MAX) return "max";
    upgrade_cost(glob_items + base_id - 1, lvl + 1, &c);
    if (money < c.gold) return "gold";
    for (i = 0; i < c.n; i++) if (party_material(c.mat[i]) < c.count[i]) return "mats";
    upgraded_item(glob_items + base_id - 1, base_id, lvl + 1, &next);
    if (lvl > 0) {
        glob_items[item - 1] = next;          // upgraded copy: in place
    } else {
        short it = create_unique_item(&next);
        if (!it) return "full";
        slot = item_slot(h, w, s);            // the item list may have moved
        *slot = it;
    }
    money -= c.gold;
    for (i = 0; i < c.n; i++) party_take_material(c.mat[i], c.count[i]);
    prepocitat_postavu(postavy + h);
    SEND_LOG("(SMITH) Upgraded item %d to +%d", base_id, lvl + 1);
    return "ok";
}

/* ------------------------------------------------------------------------
 * exchange of materials: the smith trades them by worth - groups of four
 * from the most common (worth 1) to the rarest (worth 5). Materials of the
 * great bosses (golem, dragons, the guardian of the mine) are not traded.
 * ------------------------------------------------------------------------ */

static const signed char mat_worth[] = {
    1, 1, 2, 3, 3, 1, 3, 3, 4, 4, 5, 4, 4, 0, 0, 5, 1, 0,     // 0..17
    2, 2, 2, 0,                                               // 18..21 Zapomenuté doly
};

static int material_worth(int k) {
    return k >= 0 && k < (int)sizeof(mat_worth) && k < material_total() ? mat_worth[k] : 0;
}

static int gcd(int a, int b) { while (b) { int t = a % b; a = b; b = t; } return a; }

void material_set_count(int item, int count);
static int give_place = 0;

static void smith_give_material(int k, int n) {
    while (n > 0) {
        short it = material_create(k), list[2];
        int c = n > 50 ? 50 : n, i, j, done = 0;
        if (!it) return;
        if (c > 1) material_set_count(it, c);
        n -= c;
        for (i = 0; i < POCET_POSTAV && !done; i++) if (in_party(i) && postavy[i].lives)
            done = material_merge_into_inv(postavy[i].inv, postavy[i].inv_size, it);
        for (i = 0; i < POCET_POSTAV && !done; i++) if (in_party(i) && postavy[i].lives)
            for (j = 0; j < postavy[i].inv_size && !done; j++)
                if (!postavy[i].inv[j]) { postavy[i].inv[j] = it; done = 1; }
        if (!done) {                       // full backpacks: on the floor at the party's feet
            list[0] = it; list[1] = 0;
            push_item(viewsector, (give_place++) & 3, list);
        }
    }
}

// gives pay*times of material "give" for get*times of material "want"
static const char *smith_do_exchange(int give, int want, int times) {
    int wg = material_worth(give), ww = material_worth(want), g, pay, get;
    if (!smith_here()) return "away";
    if (!wg || !ww || give == want || times < 1 || times > 999) return "xbad";
    g = gcd(wg, ww);
    pay = ww / g * times;
    get = wg / g * times;
    if (party_material(give) < pay) return "xmats";
    party_take_material(give, pay);
    smith_give_material(want, get);
    SEND_LOG("(SMITH) Exchange: %d of %d for %d of %d", pay, give, get, want);
    return "xok";
}

/* ------------------------------------------------------------------------
 * selling upgraded items: shops pay for the original item, plus the gold
 * of all its upgrades and the materials at their worth
 * ------------------------------------------------------------------------ */

static int32_t material_gold(int k) {
    static const int32_t by_worth[] = {500, 50, 150, 250, 350, 500};   // 0: materials of the great bosses
    int w = material_worth(k);
    return by_worth[w >= 0 && w <= 5 ? w : 0];
}

int32_t smith_upgrade_value(int item) {
    int lvl = item_upgrade_level(item), base = item_base_id(item), l, i;
    int32_t sum = 0;
    if (lvl <= 0 || base == item) return 0;
    for (l = 1; l <= lvl; l++) {
        UPGRADE_COST c;
        upgrade_cost(glob_items + base - 1, l, &c);
        sum += c.gold;
        for (i = 0; i < c.n; i++) sum += c.count[i] * material_gold(c.mat[i]);
    }
    return sum;
}

/* ------------------------------------------------------------------------
 * requests from the page (main thread) -> game thread
 * ------------------------------------------------------------------------ */

static volatile int req_pending = 0, req_cmd = 0, req_h, req_w, req_s;
static volatile int answer_seq = 0;

void web_smith_request(int cmd, int h, int w, int s) {
    if (req_pending) return;
    req_cmd = cmd; req_h = h; req_w = w; req_s = s;
    req_pending = 1;
}

void smith_poll(void) {
    const char *res = "";
    if (!req_pending) return;
    if (req_cmd == 1) res = smith_do_upgrade(req_h, req_w, req_s);
    else if (req_cmd == 2) res = smith_do_exchange(req_h, req_w, req_s);
    smith_build_json(res);
    req_pending = 0;
    answer_seq = answer_seq + 1;
}

int web_smith_answer_seq(void) { return answer_seq; }
const char *web_smith_json(void) { return json ? json : "{}"; }
const unsigned char *web_smith_icons(void) { return icon_buf; }

// the party walked into the blacksmith's door: the page opens his screen
static volatile int door_bumps = 0;
void smith_door_bump(void) { door_bumps = door_bumps + 1; }
int web_smith_door_bumps(void) { return door_bumps; }

/* ------------------------------------------------------------------------
 * Houses of the web version in Caredbar: the wall with the door of the
 * blacksmith and of Elfir gets its own texture (front xxxA.PCX 500x750,
 * side xxxB.PCX 150x750). The names are added at the end of the texture
 * lists of the map and the sides are pointed to them after the map (and
 * its saved state) is loaded.
 * ------------------------------------------------------------------------ */

static struct {
    const char *map;
    int sector, dir;
    const char *front, *side;
    int index;                         // 1-based number of the texture, 0 = none
} houses[] = {
    {SMITH_MAP, SMITH_SECTOR, SMITH_DIR, "KOVACA.PCX", "KOVACB.PCX", 0},
    {SMITH_MAP, 697, 2, "ELFIRA.PCX", "ELFIRB.PCX", 0},
    {"PLANE.MAP", 596, 1, "DOLYVA.PCX", "DOLYVB.PCX", 0},     // the way into Zapomenuté doly
};
#define HOUSE_COUNT ((int)(sizeof(houses)/sizeof(houses[0])))

// side: 0 = list of front textures, 1 = lists of side textures
void *smith_extend_textures(const char *map, void *names, int32_t *size, int side) {
    char *n = (char *)names;
    int i;
    if (map == NULL) return names;
    for (i = 0; i < HOUSE_COUNT; i++) {
        const char *name = side ? houses[i].side : houses[i].front;
        size_t len = strlen(name) + 1;
        char *end, *p, *m;
        int count = 0;
        if (istrcmp(map, houses[i].map) != 0) continue;
        if (!test_file_exist(SR_GRAFIKA, (char *)houses[i].front) ||
            !test_file_exist(SR_GRAFIKA, (char *)houses[i].side)) { houses[i].index = 0; continue; }
        m = (char *)realloc(n, *size + len);
        if (m == NULL) { houses[i].index = 0; continue; }
        n = m;
        memcpy(n + *size, name, len);
        *size += (int32_t)len;
        for (p = n, end = n + *size; p < end; p = strchr(p, 0) + 1) count++;
        houses[i].index = count;       // the same position in all three lists
    }
    return n;
}

void smith_patch_wall(void) {
    int i;
    if (level_fname == NULL) return;
    for (i = 0; i < HOUSE_COUNT; i++) {
        TSTENA *w;
        if (istrcmp(level_fname, houses[i].map) != 0) continue;
        if (!houses[i].index || houses[i].sector >= mapsize) continue;
        w = map_sides + houses[i].sector * 4 + houses[i].dir;
        w->prim = (uint8_t)houses[i].index;
        w->sec = 0;                    // the facade has its own door
        w->prim_anim = 0;
        w->sec_anim = 0;
    }
}

/* ------------------------------------------------------------------------
 * for the quest giver (elfir.c)
 * ------------------------------------------------------------------------ */

// a new copy of the original item raised to the level (0 = the original)
short smith_create_item(int base_id, int lvl) {
    TITEM it;
    if (base_id <= 0 || base_id > it_count_orgn) return 0;
    if (lvl <= 0 || !item_upgradable(base_id)) return (short)base_id;
    if (lvl > UPGRADE_MAX) lvl = UPGRADE_MAX;
    upgraded_item(glob_items + base_id - 1, base_id, lvl, &it);
    return create_unique_item(&it);
}

// a random original item that can be upgraded, price lo..hi (0 = none)
int smith_pick_item(int32_t lo, int32_t hi, unsigned seed) {
    int cand[512], n = 0, i;
    for (i = 1; i <= it_count_orgn && n < 512; i++) {
        const TITEM *t = glob_items + i - 1;
        int32_t p;
        if (!item_upgradable(i)) continue;
        if (t->flags & (ITF_NOREMOVE | ITF_DESTROY)) continue;
        if (!t->jmeno[0] || t->ikona < 0) continue;
        p = item_price(t);
        if (p >= lo && p <= hi) cand[n++] = i;
    }
    if (!n) return 0;
    return cand[seed % (unsigned)n];
}

// highest upgrade of an item the party carries (kind: 0 any, 1 weapon, 2 armour)
// upgraded items of an older save: their description follows their stats
int smith_items_changed = 0;

// upgraded items of a loaded game get the values of the current rules
void smith_fix_descriptions(void) {
    int i;
    smith_items_changed = 0;
    for (i = it_count_orgn; i < item_count; i++) {
        TITEM *t = glob_items + i, now;
        int b = t->rezerva[7], lvl = t->rezerva[8];
        if (t->rezerva[10] != UPGRADE_MAGIC || (t->flags & ITF_FREE)) continue;
        if (b <= 0 || b > it_count_orgn || lvl <= 0) continue;
        upgraded_item(glob_items + b - 1, b, lvl, &now);
        if (memcmp(t->zmeny, now.zmeny, sizeof(now.zmeny)) != 0) smith_items_changed++;
        memcpy(t->zmeny, now.zmeny, sizeof(now.zmeny));
        t->cena = now.cena;
        t->cena_high = now.cena_high;
        memcpy(t->popis, now.popis, sizeof(now.popis));
    }
}

int smith_party_max_upgrade(int kind) {
    int i, j, best = 0;
    for (i = 0; i < POCET_POSTAV; i++) if (postavy[i].used && postavy[i].lives) {
        short *lists[3] = {postavy[i].inv, postavy[i].wearing, postavy[i].prsteny};
        int sizes[3] = {postavy[i].inv_size, HUMAN_PLACES, HUMAN_RINGS};
        int l;
        for (l = 0; l < 3; l++) for (j = 0; j < sizes[l]; j++) {
            int it = lists[l][j], lv;
            if (it <= 0 || it > item_count) continue;
            lv = item_upgrade_level(it);
            if (kind == 1 && glob_items[it - 1].druh == TYP_ZBROJ) continue;
            if (kind == 2 && glob_items[it - 1].druh != TYP_ZBROJ) continue;
            if (lv > best) best = lv;
        }
    }
    return best;
}
