// file helpers of the web version
#include <filesystem>
#include <system_error>

extern "C" int web_copy_file(const char *src, const char *dst_dir, const char *dst_name) {
    std::error_code ec;
    std::filesystem::path dir(dst_dir);
    std::filesystem::create_directories(dir, ec);
    std::filesystem::copy_file(src, dir / dst_name, std::filesystem::copy_options::overwrite_existing, ec);
    return ec ? 0 : 1;
}
