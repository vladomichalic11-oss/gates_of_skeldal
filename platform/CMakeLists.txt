
add_library(skeldal_platform STATIC)

target_sources(skeldal_platform PRIVATE
    legacy_coroutines.cpp
    platform.cpp
    int2ascii.c
    istr.c
    file_access.cpp
    config.cpp
    error.cpp
    timer.cpp
    getopt.c
)

# exactly one achievements backend (selected in the top-level CMakeLists.txt)
if(EMSCRIPTEN)
    target_sources(skeldal_platform PRIVATE web/achievements_web.cpp)
elseif(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "steam")
    target_sources(skeldal_platform PRIVATE achievements_steam.cpp)
elseif(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "galaxy")
    target_sources(skeldal_platform PRIVATE achievements_galaxy.cpp)
else()
    target_sources(skeldal_platform PRIVATE achievements_none.cpp)
endif()

set(all_libs 
    skeldal_main 
    skeldal_libs 
    skeldal_platform
    skeldal_sdl
    skeldal_libs
     ${SDL2_LIBRARIES}
     ${STANDARD_LIBRARIES})

# import library + runtime shared library of the achievements backend
set(SERVICES_LIB "")
set(SERVICES_DLL "")
     
if(EMSCRIPTEN)
    # Web build (WebAssembly), see web/README.md
    target_sources(skeldal_platform PRIVATE
        web/save_folder.cpp
        linux/map_file.cpp
    )
    add_executable(skeldal web/app_start.cpp web/web_files.cpp)
    set_target_properties(skeldal PROPERTIES SUFFIX ".js")
    target_compile_definitions(skeldal PRIVATE PLATFORM_WEB)
    set_property(TARGET skeldal PROPERTY CXX_STANDARD 20)
    target_link_libraries(skeldal ${all_libs})
    target_link_options(skeldal PRIVATE
        -sUSE_SDL=2
        -pthread
        -fexceptions
        --profiling-funcs
        --pre-js ${CMAKE_CURRENT_LIST_DIR}/web/pre.js
        "SHELL:--embed-file ${CMAKE_SOURCE_DIR}/assets/materials@/webassets/materials"
        "SHELL:--embed-file ${CMAKE_SOURCE_DIR}/assets/smith@/webassets/smith"
        "SHELL:--embed-file ${CMAKE_SOURCE_DIR}/assets/doly@/webassets/doly"
        "SHELL:--embed-file ${CMAKE_SOURCE_DIR}/assets/globmap@/webassets/globmap"
        --exclude-file *.png
        -sPTHREAD_POOL_SIZE=16
        -sDEFAULT_PTHREAD_STACK_SIZE=4MB
        -sSTACK_SIZE=4MB
        -sINITIAL_MEMORY=256MB
        -sALLOW_MEMORY_GROWTH=1
        -sMAXIMUM_MEMORY=1GB
        -sINVOKE_RUN=0
        -sEXIT_RUNTIME=0
        -sFORCE_FILESYSTEM=1
        -sENVIRONMENT=web,worker
        -lidbfs.js
        "-sEXPORTED_FUNCTIONS=['_main','_web_set_rclick_mode','_web_get_rclick_mode','_web_push_key','_web_set_canvas_size','_web_set_display_mode','_web_in_battle','_web_set_ctrl_mode','_web_get_stat_points','_web_click_stat','_web_get_gesture_mode','_web_tap','_web_set_options','_web_get_bestiary','_web_get_kills','_web_give_reward','_web_get_party_level','_web_get_respawn_report','_web_get_respawn_names','_web_console','_web_get_materials_debug','_web_smith','_web_smith_seq','_web_smith_text','_web_smith_icon_data','_web_smith_here','_web_smith_bumps','_web_elfir','_web_elfir_seq','_web_elfir_text','_web_elfir_save','_web_elfir_state','_web_elfir_state_epoch','_web_elfir_pos','_web_elfir_at_door','_web_elfir_bumps']"
        "-sEXPORTED_RUNTIME_METHODS=['FS','callMain','UTF8ToString','HEAPU8','ccall']"
    )
    message(STATUS "Building for Web (Emscripten)")
elseif(WIN32)
    target_sources(skeldal_platform PRIVATE
        windows/save_folder.cpp
        windows/map_file.cpp
    )
    add_executable(skeldal WIN32)
    target_sources(skeldal PRIVATE
        windows/app_start.cpp
        windows/skeldal.manifest
        windows/skeldal.rc
    )
    target_compile_definitions(skeldal_platform PRIVATE PLATFORM_WINDOWS)
    if(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "steam")
        if(CMAKE_SIZEOF_VOID_P EQUAL 8)
            # 64-bit
            set(SERVICES_LIB ${STEAMWORKS_DIR}/redistributable_bin/win64/steam_api64.lib)
            set(SERVICES_DLL ${STEAMWORKS_DIR}/redistributable_bin/win64/steam_api64.dll)
        else()
            # 32-bit
            set(SERVICES_LIB ${STEAMWORKS_DIR}/redistributable_bin/steam_api.lib)
            set(SERVICES_DLL ${STEAMWORKS_DIR}/redistributable_bin/steam_api.dll)
        endif()
    elseif(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "galaxy")
        if(CMAKE_SIZEOF_VOID_P EQUAL 8)
            # 64-bit package "Windows MSVC 19 (64 bit)"
            set(SERVICES_LIB ${GALAXY_DIR}/Libraries/Galaxy64.lib)
            set(SERVICES_DLL ${GALAXY_DIR}/Libraries/Galaxy64.dll)
        else()
            # 32-bit package "Windows MSVC 19 (32 bit)"
            set(SERVICES_LIB ${GALAXY_DIR}/Libraries/Galaxy.lib)
            set(SERVICES_DLL ${GALAXY_DIR}/Libraries/Galaxy.dll)
        endif()
    endif()
    
    target_link_libraries(skeldal ${all_libs} ${SERVICES_LIB})

    if(SERVICES_DLL)
        add_custom_command(TARGET skeldal POST_BUILD COMMAND ${CMAKE_COMMAND} -E copy_if_different
                    ${SERVICES_DLL} $<TARGET_FILE_DIR:skeldal>)
    endif()

    message(STATUS "Building for Windows")

elseif(UNIX AND NOT APPLE)
    target_sources(skeldal_platform PRIVATE
        linux/save_folder.cpp
        linux/map_file.cpp
    )
    add_executable(skeldal_bin)
    target_sources(skeldal_bin PRIVATE
        linux/app_start.cpp
    )
    target_compile_definitions(skeldal_bin PRIVATE PLATFORM_LINUX)
    if(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "steam")
        if(CMAKE_SIZEOF_VOID_P EQUAL 8)
            # 64-bit
            set(SERVICES_LIB ${STEAMWORKS_DIR}/redistributable_bin/linux64/libsteam_api.so)
        else()
            # 32-bit
            set(SERVICES_LIB ${STEAMWORKS_DIR}/redistributable_bin/linux32/libsteam_api.so)
        endif()
    elseif(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "galaxy")
        # GOG Galaxy has no Linux client; the GOG Linux build ships without achievements
        message(FATAL_ERROR "GOG Galaxy backend is supported on Windows only. Use -DACHIEVEMENTS_BACKEND=none for the Linux GOG build")
    endif()
    add_custom_command(
        TARGET skeldal_bin POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E copy
                ${CMAKE_CURRENT_LIST_DIR}/linux/skeldal.sh
                ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/skeldal.sh)
    target_link_libraries(skeldal_bin ${all_libs} ${SERVICES_LIB})    
    message(STATUS "Building for Linux")

elseif(APPLE)   
    target_sources(skeldal_platform PRIVATE
        mac_os/save_folder.cpp
    )
    add_executable(skeldal)
    target_sources(skeldal PRIVATE
        linux/app_start.cpp
    )
    if(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "steam")
        set(SERVICES_LIB ${STEAMWORKS_DIR}/redistributable_bin/osx/libsteam_api.dylib)
    elseif(ACHIEVEMENTS_BACKEND_RESOLVED STREQUAL "galaxy")
        message(FATAL_ERROR "GOG Galaxy backend is not set up for macOS in this build. Use -DACHIEVEMENTS_BACKEND=none")
    endif()
    set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -Wno-deprecated-declarations")  
    message(STATUS "Building for macOS")
    target_link_libraries(skeldal ${all_libs} ${SERVICES_LIB})
else() 
    error("Platform not detected, please add new platform here")
endif()
set_property(TARGET skeldal_platform PROPERTY CXX_STANDARD 20)

 add_subdirectory(sdl)
