/* ------------------------------------------------------------------------
 * Things standing in the sectors of a map of the mod (carts, barrels, a
 * lamp hanging from the ceiling...): pictures drawn in perspective like
 * monsters, from every side the same. The list is the text file
 * "<MAP>.DEC" next to the map:
 *     sector x y z mirror PICTURE.PCX
 * x, y: position in the sector, -64..63 (x to the east, y to the south),
 * z: height of the bottom, 0 = floor, 128 = ceiling. The map itself makes
 * the sectors with big things impassable (tools/mkdoly.py).
 * ------------------------------------------------------------------------ */
#include <platform/platform.h>
#include <libs/event.h>
#include <libs/memman.h>
#include <libs/pcx.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include "globals.h"
#include "engine1.h"

#define DECO_MAX 256
#define DECO_PICS 32

typedef struct { word sector; signed char x, y, z, mirror; int pic; } DECO;

static DECO deco[DECO_MAX];
static int deco_count = 0;
static char deco_names[DECO_PICS][16];
static int deco_handles[DECO_PICS];
static int deco_pic_count = 0;

static int deco_picture(const char *name) {
    int i;
    for (i = 0; i < deco_pic_count; i++) if (istrcmp(deco_names[i], name) == 0) return i;
    if (deco_pic_count == DECO_PICS) return -1;
    strncpy(deco_names[i], name, sizeof(deco_names[i]) - 1);
    deco_names[i][sizeof(deco_names[i]) - 1] = 0;
    deco_handles[i] = end_ptr;
    def_handle(end_ptr++, deco_names[i], pcx_fade_decomp, SR_ENEMIES);
    deco_pic_count++;
    return i;
}

static int cmp_deco(const void *a, const void *b) {
    return (int)((const DECO *)a)->sector - (int)((const DECO *)b)->sector;
}

// after a map is loaded (the handles of the pictures live until the map is left)
void deco_load(const char *map) {
    char file[64], line[128], pic[32];
    const char *dot;
    FILE *f;
    size_t n;
    deco_count = 0;
    deco_pic_count = 0;
    if (map == NULL) return;
    dot = strrchr(map, '.');
    n = dot ? (size_t)(dot - map) : strlen(map);
    if (n > sizeof(file) - 5) return;
    memcpy(file, map, n);
    strcpy(file + n, ".DEC");
    f = fopen_icase(build_pathname(2, gpathtable[SR_MAP], file), "r");
    if (f == NULL) return;
    while (fgets(line, sizeof(line), f) && deco_count < DECO_MAX) {
        int s, x, y, z, m, k;
        if (line[0] == '#') continue;
        if (sscanf(line, "%d %d %d %d %d %31s", &s, &x, &y, &z, &m, pic) != 6) continue;
        if (s <= 0 || s >= mapsize) continue;
        k = deco_picture(pic);
        if (k < 0) continue;
        deco[deco_count].sector = (word)s;
        deco[deco_count].x = (signed char)(x < -64 ? -64 : x > 63 ? 63 : x);
        deco[deco_count].y = (signed char)(y < -64 ? -64 : y > 63 ? 63 : y);
        deco[deco_count].z = (signed char)(z < 0 ? 0 : z > 127 ? 127 : z);
        deco[deco_count].mirror = (signed char)(m != 0);
        deco[deco_count].pic = k;
        deco_count++;
    }
    fclose(f);
    qsort(deco, deco_count, sizeof(DECO), cmp_deco);
    SEND_LOG("(DECO) %s: %d things, %d pictures", file, deco_count, deco_pic_count);
}

void get_pos(int x, int y, int *xpos, int *ypos, int dir);

// things of one sector, farther ones first (called by the renderer)
void deco_draw(int sector, int dir, int celx, int cely) {
    int lo = 0, hi = deco_count, i, n = 0;
    int order[8], posx[8], posy[8];
    if (!deco_count) return;
    while (lo < hi) {           // first entry of the sector
        int mid = (lo + hi) / 2;
        if (deco[mid].sector < sector) lo = mid + 1; else hi = mid;
    }
    for (i = lo; i < deco_count && deco[i].sector == sector && n < 8; i++) {
        int px, py, j;
        get_pos(deco[i].x, deco[i].y, &px, &py, dir);
        px += 64; py += 64;
        for (j = n; j > 0 && posy[j - 1] < py; j--) {
            order[j] = order[j - 1]; posx[j] = posx[j - 1]; posy[j] = posy[j - 1];
        }
        order[j] = i; posx[j] = px; posy[j] = py;
        n++;
    }
    if (!n) return;
    {
        int ss = sector << 2;
        set_lclip_rclip(celx, cely, map_sides[ss + ((dir + 3) & 3)].lclip, map_sides[ss + ((dir + 1) & 3)].lclip);
    }
    for (i = 0; i < n; i++) {
        const DECO *d = &deco[order[i]];
        int h = deco_handles[d->pic];
        draw_deco((const short *)ablock(h), celx, cely, posx[i], posy[i], d->z, (char)(d->mirror ^ (dir & 1)));
    }
}
