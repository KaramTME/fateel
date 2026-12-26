// Shared maths for the offline world renderer. World units = art pixels. X right, Y away from the camera, Z up.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
typedef struct { float x, y, z; } V;
static inline V v3(float x, float y, float z) { V r = {x, y, z}; return r; }
static inline V add(V a, V b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, float s) { return v3(a.x * s, a.y * s, a.z * s); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float len(V a) { return sqrtf(dot(a, a)); }
static inline V norm(V a) { float l = len(a); return l > 1e-9f ? mul(a, 1 / l) : v3(0, 0, 1); }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline float sstep(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float smin(float a, float b, float k) { float h = fmaxf(k - fabsf(a - b), 0) / k; return fminf(a, b) - h * h * k * .25f; }
static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
static inline uint32_t hu(uint32_t x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
static inline float h2(int x, int y, int s) { return hu((uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u ^ (uint32_t)s * 83492791u) / 4294967296.0f; }
static inline float h3(int x, int y, int z, int s) { return hu(hu((uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u) ^ (uint32_t)z * 83492791u ^ (uint32_t)s * 2654435761u) / 4294967296.0f; }
static float n2(float x, float y, int s) {
  int i = floorf(x), j = floorf(y); float u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return mixf(mixf(h2(i, j, s), h2(i + 1, j, s), u), mixf(h2(i, j + 1, s), h2(i + 1, j + 1, s), u), v) * 2 - 1;
}
static float n3(V p, int s) {
  int i = floorf(p.x), j = floorf(p.y), k = floorf(p.z); float u = p.x - i, v = p.y - j, w = p.z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  float a = mixf(mixf(h3(i, j, k, s), h3(i + 1, j, k, s), u), mixf(h3(i, j + 1, k, s), h3(i + 1, j + 1, k, s), u), v);
  float b = mixf(mixf(h3(i, j, k + 1, s), h3(i + 1, j, k + 1, s), u), mixf(h3(i, j + 1, k + 1, s), h3(i + 1, j + 1, k + 1, s), u), v);
  return mixf(a, b, w) * 2 - 1;
}
static float fbm2(float x, float y, int o, int s) { float a = .5f, r = 0; while (o--) { r += a * n2(x, y, s++); float t = x * 1.6f - y * 1.2f; y = x * 1.2f + y * 1.6f; x = t; a *= .5f; } return r; }
static float fbm3(V p, int o, int s) { float a = .5f, r = 0; while (o--) { r += a * n3(p, s++); p = mul(v3(p.y + p.z * .3f, p.z - p.x * .3f, p.x + p.y * .3f), 1.9f); a *= .5f; } return r; }
// jittered hex Voronoi: distance to nearest edge, cell id + centre
static float hexv(float x, float y, float size, float jit, int seed, int *id, float *cx, float *cy) {
  float bx = 0, by = 0, best = 1e9; int bi = 0; float gx = x / size, gy = y / (size * .866f); int gj = floorf(gy + .5f);
  float px[25], py[25]; int c = 0;
  for (int j = gj - 2; j <= gj + 2; j++) { float off = (j & 1) ? .5f : 0; int gi = floorf(gx - off + .5f);
    for (int i = gi - 2; i <= gi + 2; i++) {
      float qx = (i + off + (h2(i, j, seed) - .5f) * jit) * size, qy = (j + (h2(i, j, seed + 7) - .5f) * jit) * size * .866f;
      px[c] = qx; py[c] = qy; c++; float d = (qx - x) * (qx - x) + (qy - y) * (qy - y); if (d < best) { best = d; bx = qx; by = qy; bi = (int)hu(i * 7919 + j * 104729 + seed) & 0x7fffffff; }
    } }
  float e = 1e9; for (int k = 0; k < c; k++) { float dx = px[k] - bx, dy = py[k] - by, l = sqrtf(dx * dx + dy * dy); if (l < 1e-3f) continue; float d = ((px[k] + bx) * .5f - x) * dx / l + ((py[k] + by) * .5f - y) * dy / l; if (d < e) e = d; }
  if (id) *id = bi; if (cx) { *cx = bx; *cy = by; } return e;
}
static const V KEY = {-.42f, .16f, .893f}; // cool key light: high, from the left and a little behind, so tops glow and fronts fall into shadow
