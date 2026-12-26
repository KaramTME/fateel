// Seabed plane in perspective: half-buried hexagonal basalt pavement, rippled silt, pebbles, shells, ember joints.
// Output: W*H records of 8 floats: shade, material, nx, ny, nz (view space), emissive, height, tone
#include "common.h"
enum { SILT, STONE, PEBBLE, SHELL, MOSS, GRAVEL };
static const float TAU = 70, A = .8f, B = .75f, K = .707f;
static float Yv(float v) { float e = expf(-v / TAU), e0 = 1;
  #define F(e) (logf(e) - A / (A - B) * logf(1 - A * (e)) + B / (A - B) * logf(1 - B * (e)))
  return -TAU / K * (F(e) - F(e0)); }
static float Sv(float v) { return 1 - A * expf(-v / TAU); }
static float Pv(float v) { return K * (1 - B * expf(-v / TAU)); }
static float Yref; // world Y of row 230: "centre" of the play area
typedef struct { float h, em, tone; int m; } S;
static float stoneMask(float x, float y) { // where the pavement surfaces: patches to the sides, calm silt in the middle
  float c = sqrtf(x * x * .62f + (y - Yref) * (y - Yref) * .55f);
  return fbm2(x * .0066f + 3.1f, y * .0066f, 3, 11) * 1.55f + sstep(110, 360, c) * .74f - .68f - sstep(420, 900, y - Yref) * .3f;
}
static S surf(float x, float y) {
  S s; s.m = SILT; s.em = 0; s.tone = 0;
  float dune = fbm2(x * .011f, y * .013f, 3, 1) * 7;
  float msk = stoneMask(x, y);
  // ripples: warped, forking crests with sharp lee sides
  float wx = fbm2(x * .017f, y * .02f, 3, 21), wy = fbm2(x * .05f, y * .06f, 2, 31);
  float ph = (y * .97f + x * .22f) * .071f + wx * 2.6f + wy * .5f; float f = ph - floorf(ph);
  float rip = f < .68f ? f / .68f : (1 - f) / .32f; rip = rip * rip * (3 - 2 * rip);
  float ph2 = (y * .8f - x * .5f) * .21f + wx * 4 + wy; float r2 = .5f + .5f * sinf(ph2 * 6.283f);
  float ramp = .55f + .75f * n2(x * .012f + 9, y * .014f, 41); ramp = clampf(ramp, .3f, 1.15f);
  float silt = dune + rip * 3.5f * ramp + r2 * .5f * (1.2f - ramp) + fbm2(x * .22f, y * .25f, 2, 51) * .5f;
  s.tone = fbm2(x * .021f, y * .024f, 3, 71) * .16f + (h2((int)floorf(x * .9f), (int)floorf(y * .9f), 5) - .5f) * .05f;
  s.h = silt;
  if (msk > -.35f) {
    int id; float cx, cy; float e = hexv(x + fbm2(x * .07f, y * .07f, 2, 61) * 5, y + fbm2(x * .07f + 40, y * .07f, 2, 62) * 5, 31, .42f, 5, &id, &cx, &cy);
    if (((id >> 9) & 7) < 2) { int id2; float c2, d2; float e2 = hexv(x + fbm2(x * .07f, y * .07f, 2, 61) * 5, y + fbm2(x * .07f + 40, y * .07f, 2, 62) * 5, 15, .5f, 6, &id2, &c2, &d2); if (e2 < e) e = e2; id = id2; cx = c2; cy = d2; }
    float cm = stoneMask(cx, cy), r = (id % 1000) / 1000.f, r1 = (id / 1000 % 1000) / 1000.f, r3 = (id / 77 % 1000) / 1000.f;
    float top = dune + clampf((cm + .16f) * 19, -9, 7.5f) + (r - .5f) * 7.5f + ((x - cx) * (r1 - .5f) + (y - cy) * (r3 - .5f)) * .16f;
    float bev = sstep(.2f, 3.2f, e); float wear = fbm2(x * .13f, y * .13f, 3, 81);
    float st = top - (1 - bev) * 5.5f + wear * 1.7f - (e < .9f ? 7 : 0);
    if (r3 > .72f) { float q = fabsf((x - cx) * cosf(r * 6) + (y - cy) * sinf(r * 6) + wear * 5); st -= (1 - sstep(.25f, 1.1f, q)) * 1.7f; } // hairline fracture
    float lay = silt - clampf(cm * 13, 0, 7) ; // silt thins out over the pavement and pools in the joints
    float h = smax(st, lay, 1.6f);
    if (st > lay - .25f) { s.m = STONE; s.tone = (r - .5f) * .2f + wear * .2f + (r1 > .86f ? .1f : 0);
      if (fbm2(x * .055f + 70, y * .055f, 3, 91) > .27f && e > 1.2f && wear > -.12f) { s.m = MOSS; s.tone = wear * .25f; h += .9f + wear; } }
    else if (e < 2.4f && cm > .12f) { float g = fbm2(cx * .013f + 5, cy * .013f, 2, 99); if (g > .1f) { s.em = sstep(2.4f, .2f, e) * sstep(.1f, .27f, g) * (.75f + .5f * n2(x * .12f, y * .12f, 4)); } }
    s.h = h;
  }
  // pebbles in drifts, bigger and rarer ones alone
  for (int L = 0; L < 3; L++) { float cs = L == 0 ? 7 : L == 1 ? 15 : 46; int gi = floorf(x / cs), gj = floorf(y / cs);
    for (int j = gj - 1; j <= gj + 1; j++) for (int i = gi - 1; i <= gi + 1; i++) {
      float p = h2(i, j, 200 + L), gx = (i + h2(i, j, 210 + L)) * cs, gy = (j + h2(i, j, 220 + L)) * cs;
      float den = L == 2 ? .26f : sstep(-.02f, .4f, fbm2(gx * .016f + 20, gy * .018f, 3, 230)) * (L ? .62f : .8f) + .03f; if (p > den) continue;
      float rad = (L == 0 ? 1.5f : L == 1 ? 2.9f : 6.f) * (.65f + .7f * h2(i, j, 240 + L)), a = h2(i, j, 250 + L) * 3.14f, el = .62f + .38f * h2(i, j, 260 + L);
      float dx = x - gx, dy = y - gy, u = (dx * cosf(a) + dy * sinf(a)) / rad, w = (dy * cosf(a) - dx * sinf(a)) / (rad * el), d = u * u + w * w; if (L == 2) d *= 1 + .5f * n2(x * .3f, y * .3f, 77);
      if (d < 1) { float base = dune + rip * 1.2f * ramp, z = base + sqrtf(1 - d) * rad * .85f - rad * .12f; if (z > s.h) { s.h = z; s.m = PEBBLE; s.em = 0; s.tone = (h2(i, j, 270) - .5f) * .42f + (L == 2 ? fbm2(x * .3f, y * .3f, 2, 9) * .3f : 0); } }
      else if (d < 2.4f && L) s.h -= (2.4f - d) * .35f * L; // scour hollow
    } }
  // shells: ribbed fans and spiral cones, sparse
  { float cs = 62; int gi = floorf(x / cs), gj = floorf(y / cs);
    for (int j = gj - 1; j <= gj + 1; j++) for (int i = gi - 1; i <= gi + 1; i++) { if (h2(i, j, 300) > .3f) continue;
      float gx = (i + h2(i, j, 301)) * cs, gy = (j + h2(i, j, 302)) * cs, a = h2(i, j, 303) * 6.28f, rad = 4.2f + 2.6f * h2(i, j, 304);
      float dx = x - gx, dy = y - gy, u = dx * cosf(a) + dy * sinf(a), w = dy * cosf(a) - dx * sinf(a);
      if (h2(i, j, 305) < .6f) { float vv = u + rad * .8f, th = atan2f(w, vv), r = sqrtf(vv * vv + w * w) / (rad * 1.65f); if (fabsf(th) < .78f && r < 1 + .05f * cosf(th * 16)) { float z = dune + 1.2f + sqrtf(fmaxf(0, 1 - r * r)) * 1.2f + 2.2f * sinf(r * 3.0f) + cosf(th * 16) * .45f * r; if (z > s.h) { s.h = z; s.m = SHELL; s.em = 0; s.tone = cosf(th * 16) * .12f - .12f + .1f * sinf(r * 20); } } }
      else { float t = (u + rad) / (2 * rad); if (t > 0 && t < 1) { float R = t * rad * .55f, q = w / (R + .01f); if (q * q < 1) { float z = dune + .5f + sqrtf(1 - q * q) * R * 1.3f + .4f * sinf((u * 2.2f + w * .8f)); if (z > s.h) { s.h = z; s.m = SHELL; s.em = 0; s.tone = -.1f + .16f * sinf((u * 2.2f + w * .8f)); } } } }
    } }
  return s;
}
int main(int c, char **v) {
  int W = atoi(v[1]), H = atoi(v[2]), y0 = c > 4 ? atoi(v[4]) : 0, y1 = c > 5 ? atoi(v[5]) : H, x0 = c > 6 ? atoi(v[6]) : 0, x1 = c > 7 ? atoi(v[7]) : W; const int Q = getenv("FQ") ? atoi(getenv("FQ")) : 3; Yref = Yv(230);
  FILE *f = fopen(v[3], "wb");
  float *row = malloc(sizeof(float) * 8 * (x1 - x0));
  for (int j = y0; j < y1; j++) { memset(row, 0, sizeof(float) * 8 * (x1 - x0));
    #pragma omp parallel for schedule(dynamic, 16)
    for (int i = x0; i < x1; i++) { float acc[8] = {0}; int cnt[6] = {0};
      for (int q = 0; q < Q * Q; q++) { float px = i + (q % Q + .5f) / Q - W * .5f, pv = j + (q / Q + .5f) / Q + .6f;
        float sc = Sv(pv), sp = Pv(pv), cp = sqrtf(1 - sp * sp), cot = cp / sp, x = px / sc, y00 = Yv(pv);
        float z = 17, st = .55f, y = y00 - z * cot; S s = surf(x, y); int it = 0;
        while (z > -14 && s.h < z && it++ < 90) { float d = z - s.h; st = clampf(d * .42f, .22f, 3); z -= st; y = y00 - z * cot; s = surf(x, y); }
        { float lo = z, hi = z + st; for (int k = 0; k < 4; k++) { float m = (lo + hi) * .5f; S t = surf(x, y00 - m * cot); if (t.h >= m) lo = m; else hi = m; } z = lo; y = y00 - z * cot; s = surf(x, y); }
        float e = .45f / sc > 1.2f ? 1.2f : .45f / sc; float hx = surf(x + e, y).h - surf(x - e, y).h, hy = surf(x, y + e).h - surf(x, y - e).h; V n = norm(v3(-hx, -hy, 2 * e));
        float sh = 1; for (int k = 1; k <= 7; k++) { float t = k * k * .32f + .6f; float o = surf(x + KEY.x * t, y + KEY.y * t).h - (s.h + KEY.z * t); sh = fminf(sh, 1 - clampf(o * .8f / (1 + t * .07f), 0, 1)); }
        float ao = 0; for (int k = 0; k < 8; k++) { float a = k * .7854f, r = (k & 1) ? 7 : 3; ao += clampf((surf(x + cosf(a) * r, y + sinf(a) * r).h - s.h) / r, 0, 1.2f); } ao = clampf(1 - ao / 8 * 1.25f, .15f, 1);
        float ndl = fmaxf(0, dot(n, KEY)); float shade = ndl * sh * .62f + ao * (.13f + .17f * n.z);
        shade = shade * (1 + s.tone) + s.tone * .12f; if (s.m == SILT) shade -= .03f;
        acc[0] += shade; cnt[s.m]++; acc[2] += n.x; acc[3] += n.y * sp + n.z * cp; acc[4] += -n.y * cp + n.z * sp; acc[5] += s.em; acc[6] += z; acc[7] += ao;
      }
      int bm = 0; for (int k = 1; k < 6; k++) if (cnt[k] > cnt[bm]) bm = k; float *o = row + 8 * (i - x0);
      for (int k = 0; k < 8; k++) o[k] = acc[k] / (Q * Q); o[1] = bm;
    }
    fwrite(row, 4, 8 * (x1 - x0), f); }
  fclose(f); return 0; }
