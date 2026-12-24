// Finds the seams off the main thread, so the page stays smooth meanwhile.
importScripts("seam-carver.js");

onmessage = async ({ data: { width, height, rgb, min } }) => {
  try {
    const seam = await createSeam({ onProgress: (done, total) => postMessage({ done, total }) });
    seam.HEAPU8.set(rgb, seam._seam_image(width, height));
    const at = seam._seam_order(min) >> 2;
    const order = seam.HEAP32.slice(at, at + width * height);
    postMessage({ order }, [order.buffer]);
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
