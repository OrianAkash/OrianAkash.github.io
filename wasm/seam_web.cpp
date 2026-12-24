// seam_web.cpp
// Thin browser wrapper around the seam carving library.
// The library (include/seam and src/) is compiled unmodified from
// https://github.com/PotatoElijahhh/Algo-Assignment2.
//
// It does what the project's slider window (seamgui) does when it opens an
// image: carve once in the background and remember, for every pixel, the step at
// which it was removed. After that any width is only a lookup.

#include <emscripten/emscripten.h>

#include <cstdint>
#include <vector>

#include "seam/image.hpp"
#include "seam/seam_order.hpp"

namespace {

seam::Image g_image;
seam::SeamOrder g_order;
seam::Image g_result;

} // namespace

EM_JS(void, report_progress, (int done, int total), { Module.onProgress(done, total); });

extern "C" {

// Room for the page to copy width * height RGB pixels into.
EMSCRIPTEN_KEEPALIVE std::uint8_t* seam_image(int width, int height)
{
    g_image = seam::Image(width, height);
    return g_image.data.data();
}

// Finds every vertical seam down to minWidth with the dynamic programming
// method. Returns the step map: width * height ints, 0 = never removed.
EMSCRIPTEN_KEEPALIVE const int* seam_order(int minWidth)
{
    g_order = seam::computeVerticalSeamOrder(
        g_image, minWidth, seam::Method::DynamicProgramming, 1,
        [](int done, int total) {
            if (done % 4 == 0 || done == total)
                report_progress(done, total);
        });
    return g_order.step.data();
}

// The image at one width, made by the library itself. The page uses the step
// map directly while the slider moves; this is here to check both agree.
EMSCRIPTEN_KEEPALIVE const std::uint8_t* seam_apply(int width)
{
    g_result = seam::applyVerticalOrder(g_image, g_order, width);
    return g_result.data.data();
}

} // extern "C"
