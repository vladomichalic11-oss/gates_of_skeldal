// file helpers of the web version
#include <filesystem>
#include <system_error>
#include <string>
#include <cctype>

namespace fs = std::filesystem;

static bool same_icase(const std::string &a, const std::string &b) {
    if (a.size() != b.size()) return false;
    for (size_t i = 0; i < a.size(); i++)
        if (std::tolower((unsigned char)a[i]) != std::tolower((unsigned char)b[i])) return false;
    return true;
}

// the existing directory whose name differs only in case (the game data
// may have "MAPS" where the game asks for "maps"); a new one only if none
static fs::path resolve_dir(const fs::path &dir) {
    std::error_code ec;
    fs::path cur;
    for (const auto &part : dir) {
        fs::path next = cur / part;
        if (part == "/" || part == "." || part == ".." || fs::exists(next, ec)) { cur = next; continue; }
        fs::path found;
        for (fs::directory_iterator it(cur.empty() ? fs::path(".") : cur, ec), end; !ec && it != end; it.increment(ec))
            if (same_icase(it->path().filename().string(), part.string())) { found = it->path(); break; }
        cur = found.empty() ? next : (cur.empty() ? found.filename() : cur / found.filename());
    }
    return cur;
}

extern "C" int web_copy_file(const char *src, const char *dst_dir, const char *dst_name) {
    std::error_code ec;
    fs::path dir = resolve_dir(fs::path(dst_dir));
    fs::create_directories(dir, ec);
    fs::copy_file(src, dir / dst_name, fs::copy_options::overwrite_existing, ec);
    return ec ? 0 : 1;
}

// copies all files of a folder (not its subfolders); returns how many
extern "C" int web_copy_dir(const char *src_dir, const char *dst_dir) {
    std::error_code ec;
    fs::path dir = resolve_dir(fs::path(dst_dir));
    int n = 0;
    fs::create_directories(dir, ec);
    for (fs::directory_iterator it(src_dir, ec), end; !ec && it != end; it.increment(ec)) {
        std::error_code e2;
        if (!it->is_regular_file(e2)) continue;
        fs::copy_file(it->path(), dir / it->path().filename(), fs::copy_options::overwrite_existing, e2);
        if (!e2) n++;
    }
    return n;
}
