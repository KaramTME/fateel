// Raymarched props seen from the game camera (45 deg). Primitive list in, shaded buffers out (called through ctypes).
#include "common.h"
#define PF 20
// type,mat,k,amp,freq, a.xyz, b.xyz, r0,r1,seed, x0,x1, bound(3 spare)
typedef struct { float d, tone, em; int m; } S;
static const float *P; static int N; static int GROUND;
static float prim(const float *q, V p, float *tone, float *em) {
  int t = q[0]; V a = v3(q[5], q[6], q[7]), b = v3(q[8], q[9], q[10]); float d = 1e9; int sd = q[13]; *tone = 0; *em = 0;
  if (t == 0) { V u = v3((p.x - a.x) / b.x, (p.y - a.y) / b.y, (p.z - a.z) / b.z); float k = len(u), m = fminf(b.x, fminf(b.y, b.z)); V g = v3(u.x / b.x, u.y / b.y, u.z / b.z); float gl = len(g); d = gl > 1e-6f ? k * (k - 1) / gl : -m; if (k > 1.6f) d = fmaxf(d * .8f, (k - 1) * m); }
  else if (t == 1) { V ab = sub(b, a), ap = sub(p, a); float h = clampf(dot(ap, ab) / dot(ab, ab), 0, 1); d = len(sub(ap, mul(ab, h))) - mixf(q[11], q[12], h); *tone = q[14] * h; }
  else if (t == 2) { // cluster of basalt columns: a = centre + top height, b = radii + drop at the rim, r0 = cell, r1 = height jitter
    float bw = len(v3(p.x - a.x, (p.y - a.y), 0)) - fmaxf(b.x, b.y) - q[11]; if (bw > 6) return bw;
    int id; float cx, cy, x = p.x + n3(mul(p, .05f), sd + 3) * .9f, y = p.y + n3(mul(p, .05f), sd + 4) * .9f; float e = hexv(x - a.x, y - a.y, q[11], .5f, sd, &id, &cx, &cy);
    float r = sqrtf(cx * cx / (b.x * b.x) + cy * cy / (b.y * b.y)), r1 = (id % 997) / 997.f, r2 = (id / 997 % 991) / 991.f; float bound = e + .5f;
    float mxz = a.z + q[12] * .5f + 1.2f; if (p.z > mxz) { float dz = p.z - mxz + .4f; bound = sqrtf(bound * bound + dz * dz) + (r > 1 ? 0 : 0); if (r > 1) return bound; }
    if (r > 1) d = fmaxf(bound, .25f); else {
      float flat = q[14]; float top = a.z + (r < flat ? (r1 - .5f) * 1.4f : -(r - flat) / (1 - flat) * b.z * (.45f + .9f * r1) + (r2 - .5f) * q[12]); if (top < 1.5f) top = 1.5f;
      float jn = 9 + 5 * r2, seg = fmodf(p.z + r1 * 40, jn); float groove = (seg < .9f ? .5f : 0); float jit = (h2((int)((p.z + r1 * 40) / jn), id, sd) - .5f) * .8f; // horizontal joints: segments slightly out of line
      float side = .55f + groove + jit * 1.9f + .4f - e, tp = p.z - top - ((x - a.x - cx) * (r2 - .5f) + (y - a.y - cy) * (r1 - .5f)) * .06f + fmaxf(0, .5f - n3(mul(p, .35f), sd + 9)) * .5f;
      d = smax(side, tp, 1.6f); *tone = (r1 - .5f) * .2f + (seg < 1.4f ? -.08f : 0) + jit * .1f; if (d > bound) d = bound; } }
  else if (t == 3) { V u = sub(p, a); float c = cosf(q[14]), s = sinf(q[14]); float y = u.y * c - u.z * s, z = u.y * s + u.z * c; float w = sqrtf(u.x * u.x + y * y) - q[11]; d = sqrtf(w * w + z * z) - q[12]; }
  else if (t == 4) { V u = sub(p, a); float c = cosf(q[14]), s = sinf(q[14]); V w = v3(fabsf(u.x * c + u.y * s) - b.x, fabsf(u.y * c - u.x * s) - b.y, fabsf(u.z) - b.z); V o = v3(fmaxf(w.x, 0), fmaxf(w.y, 0), fmaxf(w.z, 0)); d = len(o) + fminf(fmaxf(w.x, fmaxf(w.y, w.z)), 0) - q[11]; }
  else if (t == 5) { // chimney: a = base centre, b.z = height, r0 base radius, r1 lip radius; hollow, glowing throat
    float h = clampf((p.z - a.z) / b.z, 0, 1.0f); float cxo = a.x + b.x * h * h, cyo = a.y; float th = atan2f(p.y - cyo, p.x - cxo); float rr = sqrtf((p.x - cxo) * (p.x - cxo) + (p.y - cyo) * (p.y - cyo));
    float R = q[12] + (q[11] - q[12]) * powf(1 - h, 1.7f) + 1.1f * sinf(p.z * .55f + n3(mul(p, .12f), sd) * 3) + .8f * sinf(th * 5 + p.z * .16f + sd); d = fmaxf(rr - R, p.z - a.z - b.z - n2(th * 2, sd, 3) * 2) * .6f;
    float hole = rr - q[12] * .62f; if (p.z > a.z + b.z * .45f) { float dn = -hole; if (dn > d) { d = dn * .8f; } if (hole < .8f) *em = sstep(a.z + b.z + 1, a.z + b.z - 7, p.z); } float v = n3(v3(p.x * .16f, p.y * .16f, p.z * .1f), sd + 5); if (v > .36f && h < .8f && h > .04f) *em = fmaxf(*em, sstep(.36f, .55f, v) * (1 - h)); *tone = v * .1f; }
  else if (t == 6) { // one dressed pedestal: hexagon with a worn lip; a = centre + top z, b.x apothem, b.y squash, b.z lip depth, x = turn
    float c = cosf(q[14]), s = sinf(q[14]), ux = (p.x - a.x) * c + (p.y - a.y) * s, uy = ((p.y - a.y) * c - (p.x - a.x) * s) / b.y; float wob = n3(mul(p, .09f), sd) * 1.1f;
    float ax_ = fabsf(ux), ay_ = fabsf(uy), e = fmaxf(ax_ * .866f + ay_ * .5f, ay_) - b.x + wob; float jn = 8.5f, zz = p.z + sd % 7, seg = zz - floorf(zz / jn) * jn, jit = (h2((int)floorf(zz / jn), sd, 5) - .5f);
    float side = e + (seg < 1.1f && p.z < a.z - 4 ? .9f : 0) + jit * .7f; float in = sstep(-5.2f, -3.6f, e); float tp = p.z - a.z + b.z * (1 - in) - fbm3(mul(p, .14f), 3, sd + 9) * .9f;
    float cr = fabsf(ux * sinf(sd * 1.3f) + uy * cosf(sd * 1.3f) + n3(mul(p, .11f), sd + 2) * 7 - (sd % 5 - 2) * 4); tp += (1 - sstep(.3f, 1.2f, cr)) * 1.3f; d = smax(side, tp, 1.5f) * .9f; *tone = jit * .14f + (in > .5f ? -.06f + fbm3(mul(p, .09f), 3, sd + 30) * .34f : .1f); if (d > 9) d = fmaxf(9 * .9f, len(v3(fmaxf(e, 0), 0, fmaxf(tp, 0))) * .8f); }
  if (q[3] != 0 && d < 7) { float n = fbm3(mul(p, q[4]), 4, sd + 20); d -= q[3] * n * 2; *tone += n * .22f; d *= .75f; }
  return d; }
static S map(V p) { S s = {1e9, 0, 0, 0}; for (int i = 0; i < N; i++) { const float *q = P + i * PF; V c = v3(q[16], q[17], q[18]); float bd = len(sub(p, c)) - q[19]; if (bd > s.d + 4 || (bd > 8 && (s.d > bd))) { if (bd < s.d) s.d = bd; continue; }
    float t, e, d = prim(q, p, &t, &e); if (d < s.d) { s.m = q[1]; s.tone = t; s.em = e; } s.d = q[2] > 0 && s.d < 1e8f ? smin(s.d, d, q[2]) : fminf(s.d, d); } return s; }
static float mapg(V p) { float d = map(p).d; return GROUND ? fminf(d, p.z) : d; }
void render(const float *prims, int n, int W, int H, float ax, float ay, int Q, float pitch, int ground, const float *mossy, float *out) {
  P = prims; N = n; GROUND = ground; float sp = sinf(pitch), cp = cosf(pitch); V dir = v3(0, cp, -sp), up = v3(0, sp, cp);
  #pragma omp parallel for schedule(dynamic, 2)
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { float *o = out + 9 * (j * W + i); float sh[64], tn[64]; int ms[64], cnt[16] = {0}, hit = 0; V na = v3(0, 0, 0); float em = 0, dz = 0;
    for (int q = 0; q < Q * Q; q++) { float u = i + (q % Q + .5f) / Q - ax, w = ay - (j + (q / Q + .5f) / Q); V o0 = add(v3(u, 0, 0), add(mul(up, w), mul(dir, -420))); float t = 0; S s; int ok = 0; ms[q] = -1;
      for (int k = 0; k < 170; k++) { V p = add(o0, mul(dir, t)); s = map(p); if (s.d < .06f) { ok = 1; break; } t += fmaxf(s.d * .8f, .05f); if (t > 860) break; if (ground && p.z < -.2f) break; }
      if (!ok) continue; V p = add(o0, mul(dir, t)); if (ground && p.z < -.2f) continue; const float e = .45f;
      V nn = norm(v3(map(add(p, v3(e, 0, 0))).d - map(add(p, v3(-e, 0, 0))).d, map(add(p, v3(0, e, 0))).d - map(add(p, v3(0, -e, 0))).d, map(add(p, v3(0, 0, e))).d - map(add(p, v3(0, 0, -e))).d));
      float ao = 0; for (int k = 1; k <= 5; k++) { float r = k * k * .55f; ao += fmaxf(0, r - mapg(add(p, mul(nn, r)))) / r * (k < 3 ? .26f : .2f); } ao = clampf(1 - ao, .08f, 1);
      V kj = norm(add(KEY, v3(((q * 7) % 9 - 4) * .028f, ((q * 5) % 9 - 4) * .028f, 0))); float sd = 1, tt = 1.2f; for (int k = 0; k < 60 && tt < 120; k++) { float d = map(add(add(p, mul(nn, .5f)), mul(kj, tt))).d; if (d < .04f) { sd = 0; break; } tt += clampf(d, .4f, 9); }
      float edge = clampf(1 + map(sub(p, mul(nn, 1.7f))).d / 1.7f, 0, 1); int m = s.m; float tone = s.tone;
      float mo = mossy[m]; if (mo > 0 && nn.z > .45f && fbm3(mul(p, .06f), 3, 31) + nn.z * .16f > .34f - mo * .3f) { m = 1; tone = fbm3(mul(p, .4f), 2, 41) * .4f; }
      ao = .25f + .75f * ao; float ndl = fmaxf(0, dot(nn, KEY)); float s1 = ndl * sd * .56f + ao * (.12f + .16f * (nn.z * .5f + .5f) + .05f * fmaxf(0, -nn.x)) + edge * edge * .17f * ao; s1 = s1 * (1 + tone) + tone * .1f;
      sh[q] = s1; ms[q] = m; cnt[m]++; hit++; na = add(na, v3(nn.x, nn.y * sp + nn.z * cp, -nn.y * cp + nn.z * sp)); em += s.em; dz += dot(p, up) * 0 + p.z; tn[q] = tone; }
    memset(o, 0, 36); if (hit * 2 < Q * Q) continue; int bm = 0; for (int k = 1; k < 16; k++) if (cnt[k] > cnt[bm]) bm = k; float a = 0; for (int q = 0; q < Q * Q; q++) if (ms[q] == bm) a += sh[q];
    na = norm(na); o[0] = a / cnt[bm]; o[1] = bm; o[2] = na.x; o[3] = na.y; o[4] = na.z; o[5] = em / hit; o[6] = dz / hit; o[7] = 1; } }
