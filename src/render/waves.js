// xy points downwind in chart coordinates, z is weather force, w is voyage time in seconds.
export const windWaves = `
uniform vec4 swell;

float waveSeed(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 waveColor(vec3 sea, vec2 position) {
  float force = swell.z, seconds = swell.w;
  vec2 downwind = swell.xy;
  vec2 p = vec2(dot(position, downwind), dot(position, vec2(-downwind.y, downwind.x)));
  float aa = max(.35, fwidth(p.x));
  p.x -= seconds * mix(15.0, 57.0, force);

  vec2 spacing = mix(vec2(105.0, 86.0), vec2(57.0, 65.0), force);
  p.x += spacing.x * waveSeed(vec2(floor(p.y / spacing.y), 7.0));
  vec2 cell = floor(p / spacing);
  float seed = waveSeed(cell);
  vec2 offset = vec2(seed, waveSeed(cell + 19.0)) - .5;

  // Leave room for the full crest inside each staggered cell, including its tapered ends.
  float life = .86 + .14 * sin(seconds * 1.15 + 6.283 * seed);
  float span = mix(12.0, 22.0, force) * (.64 + .66 * seed) * life;
  vec2 local = (fract(p / spacing) - .5) * spacing;
  local -= offset * vec2(.45 * spacing.x, spacing.y - 2.0 * span - 2.0);
  float across = local.y / span;
  float taper = 1.0 - smoothstep(.35, 1.0, abs(across));

  // The bright lip bows downwind. A shaded trough and broken foam trail behind it.
  float bend = mix(3.8, 8.5, force) * (.8 + .4 * seed);
  float curl = sin(4.5 * across + 6.283 * seed);
  float lip = local.x + bend * across * across + .32 * offset.y * local.y + force * curl;
  float thickness = mix(.85, 1.65, force) * taper;
  float crest = 1.0 - smoothstep(.2 * thickness, thickness + aa, abs(lip));
  float depth = mix(3.5, 8.5, force);
  float face = smoothstep(-depth, -.7, lip) * (1.0 - smoothstep(-.7, 1.4, lip));
  float foam = 1.0 - smoothstep(.3, thickness + aa, abs(lip + depth * (.85 + .20 * curl)));
  foam *= smoothstep(.0, .65, force) * smoothstep(-.75, .45, sin(8.0 * across + 11.0 * seed));
  float trough = 1.0 - smoothstep(.0, depth, abs(lip + 1.35 * depth));
  vec3 base = sea * (1.0 - .26 * force * trough * taper);
  float light = (.26 * face + crest + .70 * foam) * taper * life;
  return mix(base, vec3(.78, .94, .89), clamp(light * mix(.40, .82, force), 0.0, 1.0));
}`;
