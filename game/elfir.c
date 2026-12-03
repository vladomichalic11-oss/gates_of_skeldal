/*
 * Elfir, the quest giver of the web version (Caredbar, sector 697, south)
 *
 * The quests themselves are made and followed by the page (elfir.js). The
 * engine keeps their state in the saved game (temp storage "elfir.dat", a
 * JSON text written by the page), and does what must happen on the game
 * thread: it tells where the party is, which maps it has seen, takes the
 * materials it brings and gives the rewards (gold, experience, materials,
 * items, treasure on the floor).
 *
 * The page sends text commands (web_elfir_request), they are done in
 * elfir_poll() on the game thread, the answer is a JSON text in
 * windows-1250.
 */
#include <platform/platform.h>
#include <libs/event.h>
#include <libs/memman.h>
#include <libs/cztable.h>
#include "globals.h"
#include "temp_storage.h"
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdarg.h>

#define ELFIR_MAP "CAREDBAR.MAP"
#define ELFIR_SECTOR 697
#define ELFIR_DIR 2
#define ELFIR_KEY "elfir.dat"
#define BLOB_MAX 49152

void web_grant_reward(int32_t exp, int32_t gold);
int material_count(int item);
void material_set_count(int item, int count);

#ifdef __GNUC__
#define LOCK(l) while (__sync_lock_test_and_set(&(l), 1)) {}
#define UNLOCK(l) __sync_lock_release(&(l))
#define BARRIER() __sync_synchronize()
#else
#define LOCK(l)
#define UNLOCK(l)
#define BARRIER()
#endif

int elfir_here(void) {
    const char *f = level_fname;
    if (f == NULL) return 0;
    if (viewsector != ELFIR_SECTOR || viewdir != ELFIR_DIR) return 0;
    return istrcmp(f, ELFIR_MAP) == 0;
}

static volatile int door_bumps = 0;
void elfir_door_bump(void) { door_bumps = door_bumps + 1; }
int web_elfir_door_bumps(void) { return door_bumps; }

static int in_party(int i) {
    return postavy[i].used && postavy[i].sektor == viewsector;
}

/* ------------------------------------------------------------------------
 * state of the quests: kept in the saved game
 * ------------------------------------------------------------------------ */

static char blob[BLOB_MAX];              // what the page reads
static volatile int blob_epoch = 0;      // changes when another game is loaded
static char put_buf[BLOB_MAX];
static volatile int put_pending = 0, put_epoch = 0, put_lock = 0;

// a game was loaded or the map changed: take the state of that game
void elfir_sync(void) {
    int32_t sz = temp_storage_find(ELFIR_KEY);
    static char tmp[BLOB_MAX];
    if (sz < 0 || sz >= BLOB_MAX) sz = 0;
    if (sz > 0) temp_storage_retrieve(ELFIR_KEY, tmp, sz);
    tmp[sz] = 0;
    if (strcmp(tmp, blob) != 0) {
        memcpy(blob, tmp, sz + 1);
        BARRIER();
        blob_epoch = blob_epoch + 1;
    }
}

// page -> engine: the new state, made from the state of the given epoch
void web_elfir_put(const char *text, int epoch) {
    size_t n = strlen(text);
    if (n >= BLOB_MAX) return;
    LOCK(put_lock);
    memcpy(put_buf, text, n + 1);
    put_epoch = epoch;
    put_pending = 1;
    UNLOCK(put_lock);
}

const char *web_elfir_blob(void) { return blob; }
int web_elfir_epoch(void) { return blob_epoch; }

static void store_pending(void) {
    if (!put_pending) return;
    LOCK(put_lock);
    if (put_epoch == blob_epoch) {
        size_t n = strlen(put_buf);
        temp_storage_store(ELFIR_KEY, put_buf, (int32_t)n);
        memcpy(blob, put_buf, n + 1);
    }
    put_pending = 0;
    UNLOCK(put_lock);
}

/* ------------------------------------------------------------------------
 * where the party is: "MAP.MAP sector dir level", read by the page often
 * ------------------------------------------------------------------------ */

static char where[64] = "";
const char *web_elfir_where(void) { return where; }

static void update_where(void) {
    char tmp[64];
    int i, lv = 0;
    for (i = 0; i < POCET_POSTAV; i++) if (postavy[i].used && postavy[i].level > lv) lv = postavy[i].level;
    snprintf(tmp, sizeof(tmp), "%s %d %d %d %d", level_fname ? level_fname : "-", (int)viewsector,
             (int)viewdir, lv, battle ? 1 : 0);
    if (strcmp(tmp, where) != 0) strcpy(where, tmp);
}

/* ------------------------------------------------------------------------
 * JSON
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

static void jcomma(void) {
    if (json_len && json[json_len - 1] == ',') json_len--;
}

// text of the game (Kamenicky) as a JSON string in windows-1250
static void jstr(const char *s) {
    char buf[256];
    int i, n = (int)strlen(s);
    if (n > 255) n = 255;
    kamenik2windows(s, n, buf);
    buf[n] = 0;
    jadd("\"");
    for (i = 0; buf[i]; i++) {
        unsigned char c = (unsigned char)buf[i];
        if (c == '"' || c == '\\') jadd("\\%c", c);
        else if (c < 32) jadd(" ");
        else jadd("%c", c);
    }
    jadd("\"");
}

/* ------------------------------------------------------------------------
 * maps: the original map file and what the party has mapped of it
 * ------------------------------------------------------------------------ */

typedef struct {
    TSTENA *sides;
    TSECTOR *sectors;
    TMAP_EDIT_INFO *coords;
    int size;
    char name[32];
    unsigned char *seen;                 // automap bits
    unsigned char *reach;                // sectors the party can walk into (see compute_reach)
    unsigned char *ctrl;                 // sides opened by a lever, button or door elsewhere
    int start;                           // start sector of the map
} MAPDATA;

static void map_free(MAPDATA *m) {
    free(m->sides); free(m->sectors); free(m->coords); free(m->seen); free(m->reach); free(m->ctrl);
    memset(m, 0, sizeof(*m));
}

static int valid_map_name(const char *f) {
    size_t n = strlen(f);
    int i;
    if (n < 5 || n > 12) return 0;
    if (istrcmp(f + n - 4, ".MAP") != 0) return 0;
    for (i = 0; f[i]; i++) if (f[i] == '/' || f[i] == '\\') return 0;
    return 1;
}

static int map_load(const char *file, MAPDATA *m) {
    FILE *f;
    void *temp;
    int sect;
    int32_t size, r;
    int end = 0;
    memset(m, 0, sizeof(*m));
    if (!valid_map_name(file)) return -1;
    f = fopen_icase(build_pathname(2, gpathtable[SR_MAP], file), "rb");
    if (f == NULL) return -1;
    while (!end) {
        r = load_section(f, &temp, &sect, &size);
        if (r != size) { free(temp); fclose(f); map_free(m); return -1; }
        switch (sect) {
            case A_SIDEMAP: m->sides = (TSTENA *)temp; break;
            case A_SECTMAP: m->sectors = (TSECTOR *)temp; m->size = size / (int)sizeof(TSECTOR); break;
            case A_MAPINFO: m->coords = (TMAP_EDIT_INFO *)temp; break;
            case A_MAPGLOB: {
                MAPGLOBAL g;
                memset(&g, 0, sizeof(g));
                memcpy(&g, temp, size < (int32_t)sizeof(g) ? size : (int32_t)sizeof(g));
                g.mapname[sizeof(g.mapname) - 1] = 0;
                strcopy_n(m->name, g.mapname, sizeof(m->name));
                m->start = g.start_sector;
                free(temp);
                break;
            }
            case A_MAPEND: end = 1; free(temp); break;
            default: free(temp);
        }
    }
    fclose(f);
    if (!m->sides || !m->sectors || !m->coords) { map_free(m); return -1; }
    m->seen = (unsigned char *)calloc((m->size + 7) / 8 + 1, 1);
    if (level_fname && istrcmp(file, level_fname) == 0 && m->size == mapsize) {
        int i;
        for (i = 0; i < mapsize; i++)
            if (map_coord[i].flags & MC_AUTOMAP) m->seen[i >> 3] |= 1 << (i & 7);
    } else {
        // saved state of the map: version, mapsize, size of bits, automap bits
        int32_t sz = temp_storage_find(file);
        if (sz > 9) {
            unsigned char *b = (unsigned char *)malloc(sz);
            int32_t bits;
            temp_storage_retrieve(file, b, sz);
            memcpy(&bits, b + 5, 4);
            if (bits > 0 && 9 + bits <= sz && bits <= (m->size + 7) / 8 + 1) memcpy(m->seen, b + 9, bits);
            free(b);
        }
    }
    return 0;
}

static int map_seen(const MAPDATA *m, int s) {
    return s > 0 && s < m->size && (m->seen[s >> 3] & (1 << (s & 7)));
}

// a place the party can stand on: plain floor, mapped, not a dead end
/* sectors the party can get into: walking from the start of the map and
 * from its leaving places through sides that let it pass - doors, levers
 * and secret walls count as passable, stairs and teleports lead to their
 * target. Seen sectors inside rocks, buildings or behind bars that nobody
 * can enter are left out. */
static int side_passable(const MAPDATA *m, int s, int d) {
    const TSTENA *w = &m->sides[s * 4 + d];
    return !(w->flags & SD_PLAY_IMPS) || w->action != 0 || (w->flags & SD_SECRET) || w->prim_anim != 0
        || (m->ctrl && m->ctrl[s * 4 + d]);
}

static int enterable(const MAPDATA *m, int s) {
    int d;
    for (d = 0; d < 4; d++) {
        int n = m->sectors[s].step_next[d];
        if (n > 0 && n < m->size && m->sectors[n].step_next[(d + 2) & 3] == s && side_passable(m, n, (d + 2) & 3))
            return 1;
    }
    return 0;
}

static void compute_reach(MAPDATA *m) {
    int *queue, head = 0, tail = 0, s, d, seen_cnt = 0, reach_cnt = 0;
    if (m->reach) return;
    m->ctrl = (unsigned char *)calloc(m->size * 4 + 4, 1);
    if (m->ctrl)
        for (s = 0; s < m->size * 4; s++) {
            const TSTENA *w = &m->sides[s];
            if (w->action && w->sector_tag < m->size) m->ctrl[w->sector_tag * 4 + (w->side_tag & 3)] = 1;
        }
    m->reach = (unsigned char *)calloc(m->size + 1, 1);
    queue = (int *)malloc(sizeof(int) * (m->size + 1));
    if (!m->reach || !queue) { free(queue); return; }
    for (s = 1; s < m->size; s++)
        if (s == m->start || m->sectors[s].sector_type == S_LEAVE) { m->reach[s] = 1; queue[tail++] = s; }
    while (head < tail) {
        int a = queue[head++], t = m->sectors[a].sector_type, nb[5], k, cnt = 0;
        for (d = 0; d < 4; d++) {
            int n = m->sectors[a].step_next[d];
            if (n > 0 && n < m->size && side_passable(m, a, d)) nb[cnt++] = n;
        }
        if (t == S_SCHODY || t == S_TELEPORT || t == S_DIRA || (t >= S_USERTELEPORT && t <= S_USERTELEPORT_END))
            nb[cnt++] = m->sectors[a].sector_tag;
        for (k = 0; k < cnt; k++)
            if (nb[k] > 0 && nb[k] < m->size && !m->reach[nb[k]]) { m->reach[nb[k]] = 1; queue[tail++] = nb[k]; }
    }
    free(queue);
    // a map entered only from another map (stairs of another file): the walk does not
    // know where the party comes in - then only "can be entered from a neighbour"
    for (s = 1; s < m->size; s++) if (map_seen(m, s) && m->sectors[s].sector_type == S_NORMAL) {
        seen_cnt++;
        if (m->reach[s]) reach_cnt++;
    }
    if (seen_cnt && reach_cnt * 4 < seen_cnt)
        for (s = 1; s < m->size; s++) m->reach[s] = 1;
}

static int good_place(MAPDATA *m, int s) {
    int d, open = 0;
    if (!map_seen(m, s)) return 0;
    if (m->sectors[s].sector_type != S_NORMAL) return 0;
    compute_reach(m);
    if (m->reach && !m->reach[s]) return 0;
    if (!enterable(m, s)) return 0;
    for (d = 0; d < 4; d++) {
        int nx = m->sectors[s].step_next[d];
        if (nx > 0 && nx < m->size && !(m->sides[s * 4 + d].flags & SD_PLAY_IMPS)) open++;
    }
    return open > 0;
}

// walls around the place for the drawing: bit d = wall on side d
static int wall_bits(const MAPDATA *m, int s) {
    int d, b = 0;
    for (d = 0; d < 4; d++) {
        uint32_t fl = m->sides[s * 4 + d].flags;
        if (fl & SD_INVIS) continue;
        if (!(fl & SD_TRANSPARENT) || (fl & SD_SECRET) || (fl & SD_PLAY_IMPS)) b |= 1 << d;
    }
    return b;
}

/* ------------------------------------------------------------------------
 * commands
 * ------------------------------------------------------------------------ */

typedef struct { char names[64][13]; int n; } MAPLIST;

static void list_cb(const char *name, void *ctx) {
    MAPLIST *l = (MAPLIST *)ctx;
    int i;
    if (!valid_map_name(name) || l->n >= 64) return;
    for (i = 0; i < l->n; i++) if (istrcmp(l->names[i], name) == 0) return;
    strcopy_n(l->names[l->n++], name, 13);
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

static void cmd_info(void) {
    MAPLIST l;
    int i, k;
    uint32_t known = bestiary_material_mask();
    memset(&l, 0, sizeof(l));
    temp_storage_list(list_cb, &l);
    if (level_fname) list_cb(level_fname, &l);
    jadd("{\"here\":%d,\"map\":\"%s\",\"sector\":%d,\"money\":%d,\"mats\":[",
         elfir_here(), level_fname ? level_fname : "", (int)viewsector, (int)money);
    for (k = 0; k < material_total(); k++) jadd("%s%d", k ? "," : "", party_material(k));
    jadd("],\"known\":%u,\"up\":[%d,%d,%d],\"maps\":[", (unsigned)known,
         smith_party_max_upgrade(0), smith_party_max_upgrade(1), smith_party_max_upgrade(2));
    for (i = 0; i < l.n; i++) {
        MAPDATA m;
        int s, places = 0, seen = 0;
        if (map_load(l.names[i], &m)) continue;
        for (s = 1; s < m.size; s++) {
            if (map_seen(&m, s)) seen++;
            if (good_place(&m, s)) places++;
        }
        jadd("[\"%s\",", l.names[i]);
        jstr(m.name);
        jadd(",%d,%d],", seen, places);
        map_free(&m);
    }
    jcomma();
    jadd("]}");
}

// places for the quests on a map: [[sector,x,y,layer],...]
static void cmd_places(const char *file) {
    MAPDATA m;
    int s, first = 1;
    if (map_load(file, &m)) { jadd("{\"err\":\"map\"}"); return; }
    jadd("{\"name\":");
    jstr(m.name);
    jadd(",\"p\":[");
    for (s = 1; s < m.size; s++) if (good_place(&m, s)) {
        jadd("%s[%d,%d,%d,%d]", first ? "" : ",", s, m.coords[s].x, m.coords[s].y, m.coords[s].layer);
        first = 0;
    }
    jadd("]}");
    map_free(&m);
}

// drawing of the mapped surroundings of places: for every place
// [[dx,dy,walls],...] of mapped sectors on its layer within r
static void cmd_sketch(const char *file, int r, const int *targets, int nt) {
    MAPDATA m;
    int t, s;
    if (map_load(file, &m)) { jadd("{\"err\":\"map\"}"); return; }
    jadd("{\"s\":[");
    for (t = 0; t < nt; t++) {
        int c = targets[t];
        int first = 1;
        jadd("%s[", t ? "," : "");
        if (c > 0 && c < m.size) {
            int cx = m.coords[c].x, cy = m.coords[c].y, cl = m.coords[c].layer;
            for (s = 1; s < m.size; s++) {
                int dx = m.coords[s].x - cx, dy = m.coords[s].y - cy;
                if (m.coords[s].layer != cl || dx < -r || dx > r || dy < -r || dy > r) continue;
                if (!map_seen(&m, s) || !m.sectors[s].sector_type) continue;
                jadd("%s[%d,%d,%d]", first ? "" : ",", dx, dy, wall_bits(&m, s));
                first = 0;
            }
        }
        jadd("]");
    }
    jadd("]}");
    map_free(&m);
}

// takes materials: pairs "k n"; all or nothing
static const char *cmd_take(const int *v, int nv) {
    int i;
    if (!elfir_here()) return "away";
    for (i = 0; i + 1 < nv; i += 2)
        if (v[i] < 0 || v[i] >= material_total() || party_material(v[i]) < v[i + 1]) return "mats";
    for (i = 0; i + 1 < nv; i += 2) party_take_material(v[i], v[i + 1]);
    return "ok";
}

static int drop_place = 0;

static void give_item(short it, int floor) {
    int i, j;
    short list[2];
    if (!it) return;
    if (!floor) {
        for (i = 0; i < POCET_POSTAV; i++) if (in_party(i) && postavy[i].lives)
            if (material_merge_into_inv(postavy[i].inv, postavy[i].inv_size, it)) return;
        for (i = 0; i < POCET_POSTAV; i++) if (in_party(i) && postavy[i].lives)
            for (j = 0; j < postavy[i].inv_size; j++)
                if (!postavy[i].inv[j]) { postavy[i].inv[j] = it; return; }
    }
    list[0] = it; list[1] = 0;
    push_item(viewsector, (drop_place++) & 3, list);
}

// gift: floor gold exp nmat (k n)... item lvl
static const char *cmd_give(const char *map, int sector, const int *v, int nv) {
    int floor, gold, exp, nmat, i, p;
    if (nv < 4) return "bad";
    floor = v[0]; gold = v[1]; exp = v[2]; nmat = v[3];
    p = 4 + 2 * nmat;
    if (nmat < 0 || nmat > 8 || nv < p) return "bad";
    if (sector >= 0) {                   // treasure: only at its place
        if (!level_fname || istrcmp(level_fname, map) != 0 || viewsector != sector) return "away";
    } else if (!elfir_here()) return "away";
    if (gold > 0) money += gold;
    if (exp > 0) web_grant_exp_points(exp);   // points for the party, split evenly
    for (i = 0; i < nmat; i++) {
        int k = v[4 + 2 * i], n = v[5 + 2 * i];
        while (n > 0) {
            short it = material_create(k);
            int c = n > 50 ? 50 : n;
            if (!it) break;
            if (c > 1) material_set_count(it, c);   // a stack of c pieces
            give_item(it, floor);
            n -= c;
        }
    }
    if (nv >= p + 2 && v[p] > 0) give_item(smith_create_item(v[p], v[p + 1]), floor);
    SEND_LOG("(ELFIR) Reward: %d gold, %d %% exp, %d kinds of material", gold, exp, nmat);
    return "ok";
}

static void cmd_pick(int lo, int hi, unsigned seed, int lvl) {
    int id = smith_pick_item(lo, hi, seed);
    if (!id) { jadd("{\"id\":0}"); return; }
    jadd("{\"id\":%d,\"icon\":%d,\"name\":", id, glob_items[id - 1].ikona);
    jstr(glob_items[id - 1].jmeno);
    if (lvl > 0) jadd(",\"lvl\":%d", lvl);
    jadd("}");
}

/* ------------------------------------------------------------------------
 * requests from the page (main thread) -> game thread
 * ------------------------------------------------------------------------ */

static char req_buf[512];
static volatile int req_pending = 0, req_lock = 0;
static volatile int answer_seq = 0;

int web_elfir_request(const char *cmd) {
    if (req_pending || strlen(cmd) >= sizeof(req_buf)) return 0;
    LOCK(req_lock);
    strcpy(req_buf, cmd);
    req_pending = 1;
    UNLOCK(req_lock);
    return 1;
}

int web_elfir_answer_seq(void) { return answer_seq; }
const char *web_elfir_answer(void) { return json ? json : "{}"; }

static void do_request(const char *cmd) {
    char verb[16] = "", file[16] = "";
    int v[40], nv = 0, sector = -1;
    const char *p = cmd;
    int n;
    json_len = 0;
    if (sscanf(p, "%15s%n", verb, &n) != 1) { jadd("{}"); return; }
    p += n;
    if (strcmp(verb, "places") == 0 || strcmp(verb, "sketch") == 0 || strcmp(verb, "treasure") == 0) {
        if (sscanf(p, "%15s%n", file, &n) != 1) { jadd("{\"err\":\"bad\"}"); return; }
        p += n;
    }
    while (nv < 40 && sscanf(p, "%d%n", &v[nv], &n) == 1) { p += n; nv++; }
    if (strcmp(verb, "info") == 0) cmd_info();
    else if (strcmp(verb, "places") == 0) cmd_places(file);
    else if (strcmp(verb, "sketch") == 0) cmd_sketch(file, nv ? v[0] : 5, v + 1, nv > 1 ? nv - 1 : 0);
    else if (strcmp(verb, "take") == 0) jadd("{\"result\":\"%s\"}", cmd_take(v, nv));
    else if (strcmp(verb, "give") == 0) jadd("{\"result\":\"%s\"}", cmd_give(NULL, -1, v, nv));
    else if (strcmp(verb, "treasure") == 0) {
        if (nv < 1) jadd("{\"result\":\"bad\"}");
        else { sector = v[0]; jadd("{\"result\":\"%s\"}", cmd_give(file, sector, v + 1, nv - 1)); }
    }
    else if (strcmp(verb, "pick") == 0 && nv >= 3) cmd_pick(v[0], v[1], (unsigned)v[2], nv > 3 ? v[3] : 0);
    else jadd("{\"err\":\"cmd\"}");
}

void elfir_poll(void) {
    store_pending();
    update_where();
    if (req_pending) {
        char cmd[sizeof(req_buf)];
        LOCK(req_lock);
        strcpy(cmd, req_buf);
        UNLOCK(req_lock);
        do_request(cmd);
        json[json_len] = 0;
        BARRIER();
        req_pending = 0;
        answer_seq = answer_seq + 1;
    }
}
