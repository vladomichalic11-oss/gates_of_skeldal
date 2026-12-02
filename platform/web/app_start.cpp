// Entry point of the web (Emscripten) build.
//
// The browser main thread must never block, so main() only starts a worker
// thread with the real game and returns. SDL itself is driven from the
// browser main thread (see SDLContext::init_window / web_frame).

#include "../../game/skeldal.h"
#include "../platform.h"
#include "../error.h"
#include "../sdl/global_context.h"
#include <emscripten.h>
#include <iostream>
#include <string>
#include <thread>
#include <vector>

// game state for the touch controls (battle layout)
extern "C" {
extern char battle;
int web_stat_points(void);
int web_gesture_mode(void);
extern int web_difficulty;
extern int web_hunger_mode;

const char *web_bestiary_json(void);
const char *web_kills_json(uint32_t from);
void web_grant_reward(int32_t exp, int32_t gold);
int web_party_level(void);
extern int32_t web_respawn_report[5];
void web_console_queue(const char *line);
const char *web_materials_debug(void);
void web_smith_request(int cmd, int h, int w, int s);
int web_smith_answer_seq(void);
const char *web_smith_json(void);
const unsigned char *web_smith_icons(void);
int smith_here(void);
int web_smith_door_bumps(void);
extern char web_respawn_names[512];
int elfir_here(void);
int web_elfir_door_bumps(void);
int web_elfir_request(const char *cmd);
int web_elfir_answer_seq(void);
const char *web_elfir_answer(void);
void web_elfir_put(const char *text, int epoch);
const char *web_elfir_blob(void);
int web_elfir_epoch(void);
const char *web_elfir_where(void);

// bestiary page: JSON, names in windows-1250
EMSCRIPTEN_KEEPALIVE const char *web_get_bestiary(void) {
    return web_bestiary_json();
}

// daily hunter challenges
EMSCRIPTEN_KEEPALIVE const char *web_get_kills(uint32_t from) {
    return web_kills_json(from);
}
EMSCRIPTEN_KEEPALIVE void web_give_reward(int exp, int gold) {
    if (exp >= 0 && gold >= 0) web_grant_reward(exp, gold);
}
EMSCRIPTEN_KEEPALIVE int32_t *web_get_respawn_report(void) {
    return web_respawn_report;
}
EMSCRIPTEN_KEEPALIVE const char *web_get_respawn_names(void) {
    return web_respawn_names;
}
// a console command of the game (for testing), e.g. "summon x3"
EMSCRIPTEN_KEEPALIVE void web_console(const char *line) {
    web_console_queue(line);
}
EMSCRIPTEN_KEEPALIVE const char *web_get_materials_debug(void) {
    return web_materials_debug();
}
// blacksmith: cmd 0 = state, 1 = upgrade item (hero, 0 backpack/1 worn/2 ring, slot)
EMSCRIPTEN_KEEPALIVE void web_smith(int cmd, int h, int w, int s) { web_smith_request(cmd, h, w, s); }
EMSCRIPTEN_KEEPALIVE int web_smith_seq(void) { return web_smith_answer_seq(); }
EMSCRIPTEN_KEEPALIVE const char *web_smith_text(void) { return web_smith_json(); }
EMSCRIPTEN_KEEPALIVE const unsigned char *web_smith_icon_data(void) { return web_smith_icons(); }
EMSCRIPTEN_KEEPALIVE int web_smith_here(void) { return smith_here(); }
EMSCRIPTEN_KEEPALIVE int web_smith_bumps(void) { return web_smith_door_bumps(); }
// Elfir, the quest giver: commands as text, quest state kept in the save
EMSCRIPTEN_KEEPALIVE int web_elfir(const char *cmd) { return web_elfir_request(cmd); }
EMSCRIPTEN_KEEPALIVE int web_elfir_seq(void) { return web_elfir_answer_seq(); }
EMSCRIPTEN_KEEPALIVE const char *web_elfir_text(void) { return web_elfir_answer(); }
EMSCRIPTEN_KEEPALIVE void web_elfir_save(const char *text, int epoch) { web_elfir_put(text, epoch); }
EMSCRIPTEN_KEEPALIVE const char *web_elfir_state(void) { return web_elfir_blob(); }
EMSCRIPTEN_KEEPALIVE int web_elfir_state_epoch(void) { return web_elfir_epoch(); }
EMSCRIPTEN_KEEPALIVE const char *web_elfir_pos(void) { return web_elfir_where(); }
EMSCRIPTEN_KEEPALIVE int web_elfir_at_door(void) { return elfir_here(); }
EMSCRIPTEN_KEEPALIVE int web_elfir_bumps(void) { return web_elfir_door_bumps(); }
EMSCRIPTEN_KEEPALIVE int web_get_party_level(void) {
    return web_party_level();
}

// options of the web version (set before and during the game)
extern int web_always_lives;
EMSCRIPTEN_KEEPALIVE void web_set_options(int difficulty, int hunger, int lives) {
    if (difficulty >= 0 && difficulty < 4) web_difficulty = difficulty;
    if (hunger >= 0 && hunger < 3) web_hunger_mode = hunger;
    if (lives >= 0 && lives < 2) web_always_lives = lives;
}
void web_stat_plus_pos(int id, int *x, int *y);

EMSCRIPTEN_KEEPALIVE int web_in_battle(void) {
    return battle ? 1 : 0;
}

// swipe gestures allowed? 0 no, 1 exploring, 2 battle
EMSCRIPTEN_KEEPALIVE int web_get_gesture_mode(void) {
    return web_gesture_mode();
}

// tap on the game screen (640x480 coordinates), button 1 = left, 3 = right
EMSCRIPTEN_KEEPALIVE void web_tap(int x, int y, int button) {
    get_sdl_global_context().web_inject_click(x, y, button);
}

// stats sheet: points left to distribute (0 = sheet not shown)
EMSCRIPTEN_KEEPALIVE int web_get_stat_points(void) {
    return web_stat_points();
}

// stats sheet: press the "+" of stat 0-3 (strength, magic, mobility, dexterity)
EMSCRIPTEN_KEEPALIVE void web_click_stat(int id) {
    int x, y;
    web_stat_plus_pos(id, &x, &y);
    get_sdl_global_context().web_inject_click(x, y);
}
}

static void show_error(const char *txt) {
    std::cerr << "ERROR: " << txt << std::endl;
    MAIN_THREAD_EM_ASM({
        if (Module.onGameError) Module.onGameError(UTF8ToString($0));
    }, txt);
}

static void show_help_short() {
}

static int run_game(std::vector<std::string> args) {
    std::string config_name = SKELDALINI;
    std::string adv_config_file;
    std::string lang;
    for (std::size_t i = 1; i + 1 < args.size(); i += 2) {
        if (args[i] == "-f") config_name = args[i + 1];
        else if (args[i] == "-a") adv_config_file = args[i + 1];
        else if (args[i] == "-l") lang = args[i + 1];
    }

    SKELDAL_CONFIG cfg;
    cfg.short_help = show_help_short;
    cfg.show_error = show_error;
    cfg.adventure_path = adv_config_file.empty()?NULL:adv_config_file.c_str();
    cfg.config_path = config_name.c_str();
    cfg.lang_path = lang.empty()?NULL:lang.c_str();
    try {
        return skeldal_entry_point(&cfg);
    } catch (const std::exception &e) {
        show_error(exception_to_string(e).c_str());
        return 1;
    } catch (...) {
        show_error("Unknown error or crash");
        return 1;
    }
}

int main(int argc, char **argv) {
    std::vector<std::string> args(argv, argv + argc);
    std::thread([args = std::move(args)]() mutable {
        int r = run_game(std::move(args));
        MAIN_THREAD_EM_ASM({
            if (Module.onGameExit) Module.onGameExit($0);
        }, r);
    }).detach();
    return 0;
}
