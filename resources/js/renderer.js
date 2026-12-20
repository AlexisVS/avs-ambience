/*
 * The light itself, in WebGL2: one context, one program for the body of a light
 * and one for the particles that fall through it.
 *
 * One context renders every light in turn into an off-screen canvas; each result
 * is copied into that light's own small 2D canvas, which the page positions with
 * a float transform. That keeps a single compiled program for three lights, and
 * lets a light sit at two depths at once while it crosses between halos (the
 * same image drawn into two canvases, faded against each other).
 *
 * Never solid, never a ring. In the light theme a light is a soft disc of pale
 * colour; in the dark theme a translucent body of light with a super-gaussian
 * profile — full at the centre, no edge anywhere. Particles are drawn INSIDE the
 * light and fade towards its rim through the same soft mask, so nothing is ever
 * cut by a hard circle. A triangular ±1/255 dither kills the banding browsers
 * leave in soft gradients.
 */

export const EXTENT = 3.0;
export const MAX_SEGMENTS = 48;
export const DARK_ALPHA = 0.22;
/* The dark theme's emission at the centre of a light: 0.62 shone like a lamp; see darkBodyColour. */
export const DARK_EMISSION = 0.35;
export const MOON_UNLIT_FLOOR = 0.15;
export const MOON_SHADE_REACH = 1.0;

const mix = (a, b, t) => a + (b - a) * t;

/* How soft a light's outline is: the sky's softness, and the glow always near-gaussian. */
export const lightSoftness = (kind, sky) => Math.min(1, sky.softness + (kind === 'glow' ? 0.8 : 0));

/*
 * The radial profile of a light, per theme: two terms `amplitude · exp(−(r/scale)^power)`,
 * each centred on the light, so the profile is full at the centre and only fades
 * outwards — never a ring (Alexis, 2026-12-20: « faut pas d'anneaux »). The light
 * theme used to draw a ring of coloured veil, darker than the page so as to be
 * seen; its lights are now soft discs, seen by their colour (sky.js, *DiscColour).
 * The dark theme's terms are the body of light it always drew, dimmer (DARK_EMISSION).
 */
export function radialTerms(kind, soft) {
    const bloom = (kind === 'moon' ? 0.32 : 0.25) * (1 + 0.7 * soft);
    const dark = [
        [DARK_EMISSION, kind === 'moon' ? 1.05 : 1.0, mix(kind === 'sun' ? 3.2 : 2.3, 2.0, soft)],
        [DARK_EMISSION * bloom, 1.7, 2.0],
    ];
    const light = {
        sun: [[0.78, 0.95, mix(2.6, 2.0, soft)], [0.12, 1.6, 2.0]],
        moon: [[0.78, 0.9, mix(2.6, 2.0, soft)], [0.1, 1.5, 2.0]],
        glow: [[0.45, 1.1, 2.0], [0.12, 1.8, 2.0]],
    }[kind];

    return { light, dark };
}

/* The moon's shade along a ray, in both themes, for a rim lit `rimLit` (0 to 1) in that direction: it only falls. */
export function moonShade(rimLit, r) {
    const t = Math.max(0, Math.min(1, r / MOON_SHADE_REACH));

    return 1 - (1 - MOON_UNLIT_FLOOR) * (1 - rimLit) * t * t * (3 - 2 * t);
}

export function radialEnvelope(terms, r) {
    return terms.reduce((sum, [amplitude, scale, power]) => sum + amplitude * Math.exp(-((r / scale) ** power)), 0);
}

const BODY_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
    vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
    vUv = gl_Position.xy;
}`;

export const BODY_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColour;

uniform float uTime;
uniform float uMotion;
uniform float uScale;
uniform float uDark;
uniform float uWeight;
uniform int uKind;
uniform vec3 uBody;
uniform vec3 uTint;
uniform vec3 uDisc;
uniform vec3 uLightTerms[2];
uniform vec3 uDarkTerms[2];
uniform float uLight;
uniform float uSoft;
uniform float uCloud;
uniform float uFog;
uniform float uFreezing;
uniform float uHeat;
uniform float uCold;
uniform float uGust;
uniform float uDrift;
uniform vec2 uLimb;
uniform float uPhaseAngle;
uniform float uFlash;
uniform vec4 uBolt[${MAX_SEGMENTS}];
uniform float uBoltIntensity[${MAX_SEGMENTS}];
uniform int uBoltCount;
uniform float uSeed;

float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

/*
 * How lit a point of the moon is, 0 to 1 (1 for the sun and the glow): lit from
 * the sun's side, with a soft terminator. On the disc the terminator is placed in
 * LONGITUDE on the lunar sphere — θ = asin(x′ / √(1 − y′²)) against the phase
 * angle — so only the boundary between day and night is soft: no limb darkening,
 * no hard rim. Around the disc the glow follows the limb it faces through a
 * smooth function of direction (asin of x′ alone), and the two are blended over a
 * band across the rim — the cusps never draw a line through the sky.
 */
float moonLit(vec2 p) {
    if (uKind != 1) {
        return 1.0;
    }
    vec2 q = p / 0.86;
    float rq = length(q);
    vec2 towards = normalize(vec2(uLimb.x, -uLimb.y) + vec2(1e-5));
    float softness = 0.32;
    float threshold = (uPhaseAngle - 1.5707963) * (1.0 + 2.0 * softness / 3.1415927);
    vec2 inner = q / max(rq, 0.98);
    float along = dot(inner, towards);
    float across = dot(inner, vec2(-towards.y, towards.x));
    float longitude = asin(clamp(along / sqrt(max(1.0 - across * across, 0.09)), -1.0, 1.0));
    float onDisc = smoothstep(threshold - softness, threshold + softness, longitude);
    float direction = asin(clamp(dot(q / max(rq, 1e-4), towards), -1.0, 1.0));
    float aroundThreshold = (uPhaseAngle - 1.5707963) * (1.0 + 4.0 * softness / 3.1415927);
    float around = smoothstep(aroundThreshold - 2.0 * softness, aroundThreshold + 2.0 * softness, direction);
    return mix(onDisc, around, smoothstep(0.6, 1.1, rq));
}

/* A light's radial profile: a sum of terms all centred on it, so it can only fade outwards (radialTerms). */
float envelope(vec3 terms[2], float r) {
    float value = 0.0;
    for (int i = 0; i < 2; i++) {
        value += terms[i].x * exp(-pow(r / terms[i].y, terms[i].z));
    }
    return value;
}

float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
        value += amplitude * noise(p);
        p = p * 2.03 + vec2(17.1, 9.3);
        amplitude *= 0.5;
    }
    return value;
}

void main() {
    vec2 p = vUv * ${EXTENT.toFixed(1)} / uScale;

    /* Heat haze: the lower half of the light shimmers, the outline does not move. */
    p.x += uHeat * 0.035 * uMotion * sin(p.y * 9.0 + uTime * 2.3) * smoothstep(0.3, -1.1, p.y);

    float r = length(p);
    float mask = 1.0 - smoothstep(0.55, 1.05, r);

    /* The light breathes on three incommensurable periods near 0.1 Hz: never a loop the eye can find. */
    float breathe = 1.0 + uMotion * (0.035 * sin(uTime * 0.71 + uSeed) + 0.025 * sin(uTime * 0.43 + 1.3) + 0.015 * sin(uTime * 1.13 + 2.1));

    /* Shadows of clouds drift across with the wind. */
    float cloudNoise = fbm(p * 0.75 + vec2(uDrift * 0.35 + uTime * 0.012, uTime * 0.004 + uSeed));
    float shade = smoothstep(0.42, 0.78, cloudNoise) * smoothstep(0.05, 0.55, uCloud) * (1.0 - 0.45 * uCloud);
    float light = uLight * breathe * (1.0 - 0.6 * shade);

    float phaseShade = 1.0 - (1.0 - ${MOON_UNLIT_FLOOR.toFixed(2)}) * (1.0 - moonLit(normalize(p + vec2(1e-5)) * 0.86)) * smoothstep(0.0, ${MOON_SHADE_REACH.toFixed(2)}, r);

    /*
     * Both themes draw a light from its radial profile (radialTerms): a body of
     * light in the dark theme, a soft disc of pale colour in the light one. Never
     * a ring: every term is centred on the light. The moon's phase only dims its
     * unlit part; it never adds a band.
     */
    float core = exp(-pow(r / uDarkTerms[0].y, uDarkTerms[0].z));
    /* Translucent: the peak stays well under white, the page shows through. */
    float emission = envelope(uDarkTerms, r) * phaseShade * light;
    vec3 darkRgb = uBody * emission;
    float darkAlpha = emission * ${DARK_ALPHA.toFixed(2)};

    float lightAlpha = envelope(uLightTerms, r) * phaseShade * light;
    vec3 lightRgb = uDisc * lightAlpha;

    vec3 rgb = mix(lightRgb, darkRgb, uDark);
    float alpha = mix(lightAlpha, darkAlpha, uDark);

    /*
     * Clouds pass IN FRONT of the light: grey puffs that drift with the wind and
     * cover part of it — scattered when the sky is partly cloudy, a patchwork
     * when it is overcast. What makes « couvert » readable at a glance in the
     * light theme, where the disc alone said little. Darker underneath, never a
     * hard edge: the same soft mask as everything else.
     */
    vec2 cp = p * vec2(0.9, 1.25) + vec2(uDrift * 0.5 + uTime * 0.018 * uMotion, uSeed * 1.7);
    float puffs = fbm(cp + 0.6 * vec2(fbm(cp * 0.7 + 2.3), fbm(cp * 0.7 + 5.1)));
    float coverage = smoothstep(0.4, 0.95, uCloud) * (1.0 - 0.6 * uFog);
    float cloudShape = smoothstep(0.62 - 0.22 * coverage, 0.86 - 0.12 * coverage, puffs) * coverage * (1.0 - smoothstep(0.55, 1.2, r));
    float belly = smoothstep(0.2, -0.4, dot(p, vec2(0.0, 1.0)) - 0.3 * (puffs - 0.5));
    vec3 cloudOnLight = mix(vec3(0.6, 0.62, 0.67), vec3(0.47, 0.49, 0.55), belly);
    vec3 cloudOnDark = mix(vec3(0.52, 0.54, 0.6), vec3(0.36, 0.38, 0.44), belly);
    float cloudAlpha = cloudShape * mix(0.55, 0.42, uDark);
    rgb = mix(cloudOnLight, cloudOnDark, uDark) * cloudAlpha + rgb * (1.0 - cloudAlpha);
    alpha = cloudAlpha + alpha * (1.0 - cloudAlpha);

    /* Banks of fog drift inside the light, warped by themselves. */
    vec2 fp = p * vec2(0.55, 1.6) + vec2(uDrift * 0.22 + uTime * 0.02 * uMotion, uSeed);
    vec2 warp = vec2(fbm(fp + 3.1), fbm(fp + 7.7));
    /* Fog is not cloud: a pale, flat veil in horizontal layers that dissolves the light rather than covering it. */
    float layers = 0.55 + 0.45 * smoothstep(0.25, 0.75, fbm(fp + 1.6 * warp));
    float veil = uFog * layers * (1.0 - smoothstep(0.35, 1.3, r));
    vec3 fogColour = mix(vec3(0.9, 0.91, 0.93), vec3(0.62, 0.64, 0.69), uDark);
    float fogAlpha = veil * mix(0.62, 0.38, uDark);
    rgb = fogColour * fogAlpha + rgb * (1.0 - 0.65 * fogAlpha);
    alpha = fogAlpha + alpha * (1.0 - 0.65 * fogAlpha);

    /* Freezing: a glazed sheen slides over the light — a wide, faint glint, never a bright bar. */
    float along = dot(p, normalize(vec2(1.0, 0.6)));
    float sweep = mod(uTime * 0.18, 1.0) * 4.4 - 2.2;
    float sheen = exp(-pow((along - sweep) / 0.36, 2.0)) * uFreezing * mask * 0.2;
    rgb += vec3(0.85, 0.93, 1.0) * sheen * mix(0.6, 1.0, uDark);
    alpha += sheen * 0.5;

    /* Hard frost: points of rime twinkle. */
    vec2 cellPoint = p * 9.0;
    float h = hash(floor(cellPoint) + uSeed);
    vec2 f = fract(cellPoint) - 0.5;
    float twinkle = pow(0.5 + 0.5 * sin(uTime * (1.5 + h * 2.5) + h * 40.0), 10.0);
    float sparkle = step(0.93, h) * exp(-dot(f, f) * 90.0) * twinkle * uCold * mask;
    rgb += mix(uTint * 0.7, vec3(0.92, 0.96, 1.0), uDark) * sparkle;
    alpha += sparkle * 0.7;

    /* Gusts: faint streaks of light race across. */
    float rowCoordinate = p.y * 6.0;
    float rowHash = hash(vec2(floor(rowCoordinate), 3.0));
    float across = fract(rowCoordinate) - 0.5;
    float run = fract(p.x * 0.25 + uDrift * 0.6 + rowHash);
    /* Soft and short: a breath of light that passes, never a ruled line. */
    float streak = exp(-across * across * 90.0) * smoothstep(0.0, 0.12, run) * smoothstep(0.32, 0.1, run) * step(0.7, rowHash) * uGust * (1.0 - smoothstep(0.2, 0.85, r)) * 0.11;
    rgb += mix(uTint, vec3(0.9), uDark) * streak;
    alpha += streak * 0.6;

    /* Lightning, inside the light only, then the whole body lifts — gently. */
    float bolt = 0.0;
    for (int i = 0; i < ${MAX_SEGMENTS}; i++) {
        if (i >= uBoltCount) { break; }
        vec2 a = uBolt[i].xy;
        vec2 b = uBolt[i].zw;
        vec2 pa = p - a;
        vec2 ba = b - a;
        float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
        float d = length(pa - ba * t);
        bolt += uBoltIntensity[i] * (exp(-d * d / 0.0005) + 0.22 * exp(-d * d / 0.015));
    }
    bolt = min(bolt, 1.6) * uFlash * mask;
    vec3 boltColour = mix(vec3(0.55, 0.5, 0.9), vec3(0.93, 0.94, 1.0), uDark);
    rgb += boltColour * bolt + uBody * uFlash * 0.28 * core;
    alpha += bolt * 0.6 + uFlash * 0.12 * core;

    /* The canvas is a square; its edge must never show. */
    float edge = 1.0 - smoothstep(0.72, 0.99, length(vUv));
    rgb *= uWeight * edge;
    alpha *= uWeight * edge;
    alpha = clamp(max(alpha, max(rgb.r, max(rgb.g, rgb.b))), 0.0, 1.0);

    /* Triangular dither, only where there is light: no noisy square around it. */
    float dither = (hash(gl_FragCoord.xy + fract(uTime)) - hash(gl_FragCoord.xy + 1.7 + fract(uTime))) / 255.0;
    float present = min(1.0, alpha * 60.0);
    rgb = clamp(rgb + dither * present, 0.0, 1.0);
    alpha = clamp(alpha + dither * present, 0.0, 1.0);
    rgb = min(rgb, vec3(alpha));

    outColour = vec4(rgb, alpha);
}`;

const PARTICLE_VERTEX = `#version 300 es
in vec4 aSeed;
uniform float uCount;
uniform float uTime;
uniform float uMotion;
uniform float uScale;
uniform int uType;
uniform vec2 uOffset;
uniform vec2 uDirection;
uniform float uLength;
uniform float uSizePx;
uniform float uCanvasPx;
uniform float uSway;
out vec2 vLocal;
out float vAlpha;

const vec2 corners[6] = vec2[6](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0));

void main() {
    float index = float(gl_InstanceID);
    float presence = clamp(uCount - index, 0.0, 1.0);
    float depth = 0.55 + 0.45 * fract(aSeed.w * 7.0);
    float span = 2.8;
    vec2 position = vec2(
        -1.4 + mod(aSeed.x * span + uOffset.x * depth, span),
        1.4 - mod(aSeed.y * span + uOffset.y * depth, span)
    );

    if (uType == 1) {
        position.x += uSway * depth * sin(uTime * uMotion * (2.0 + aSeed.z * 2.5) + aSeed.z * 30.0);
    }

    float pixel = 2.0 * ${EXTENT.toFixed(1)} / (uScale * uCanvasPx);
    float radius = length(position);
    float mask = 1.0 - smoothstep(0.42, 0.97, radius);
    vec2 corner = corners[gl_VertexID];
    vec2 world;

    if (uType == 0) {
        vec2 axis = normalize(uDirection);
        vec2 side = vec2(-axis.y, axis.x);
        float halfLength = max(uLength * depth * 0.5, pixel * 1.5);
        float halfWidth = max(uSizePx * depth * 0.5, 0.6) * pixel + pixel;
        world = position + axis * corner.y * halfLength + side * corner.x * halfWidth;
        vAlpha = presence * mask * (0.45 + 0.55 * aSeed.z) * clamp(0.05 / max(uLength, 0.001), 0.55, 1.0);
    } else {
        float size = max(uSizePx * depth, 1.0) * pixel;
        float turn = uType == 1 ? 0.55 + 0.45 * cos(uTime * uMotion * (1.0 + aSeed.z) + aSeed.x * 20.0) : 1.0;
        world = position + vec2(corner.x * size * turn, corner.y * size);
        vAlpha = presence * mask * (0.55 + 0.45 * aSeed.z);
    }

    vAlpha *= mix(0.55, 1.0, depth);
    vLocal = corner;
    gl_Position = vec4(world / (${EXTENT.toFixed(1)} / uScale), 0.0, 1.0);
}`;

const PARTICLE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocal;
in float vAlpha;
out vec4 outColour;
uniform int uType;
uniform float uDark;
uniform float uWeight;
uniform float uOpacity;

void main() {
    float shape;

    if (uType == 0) {
        float along = smoothstep(-1.0, 0.6, vLocal.y) * (1.0 - smoothstep(0.75, 1.0, vLocal.y));
        shape = along * exp(-vLocal.x * vLocal.x * 3.0);
    } else if (uType == 2) {
        float d = dot(vLocal, vLocal);
        shape = exp(-d * 4.0) + 0.6 * exp(-dot(vLocal - vec2(-0.3, 0.3), vLocal - vec2(-0.3, 0.3)) * 30.0);
    } else {
        shape = exp(-dot(vLocal, vLocal) * 3.5);
    }

    float a = clamp(shape * vAlpha * uWeight * uOpacity, 0.0, 1.0);
    /* On a pale page: rain is a blue-grey stroke, ice is white with a grey rim. */
    /* Drizzle (4) is rain's colour in fine droplets; snow and ice keep a darker rim so a flake reads on a pale page. */
    vec3 onLight = uType == 0 || uType == 4 ? vec3(0.24, 0.29, 0.38) : mix(vec3(0.36, 0.42, 0.53), vec3(1.0), exp(-dot(vLocal, vLocal) * 7.0));
    vec3 colour = mix(onLight, vec3(0.88, 0.92, 1.0), uDark);
    outColour = vec4(colour * a, a);
}`;

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) || 'shader compilation failed');
    }

    return shader;
}

function program(gl, vertex, fragment) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(p);

    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p) || 'program link failed');
    }

    const uniforms = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);

    for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        const name = info.name.replace(/\[0\]$/, '');
        uniforms[name] = gl.getUniformLocation(p, info.name);
    }

    return { handle: p, uniforms };
}

export const PARTICLE_TYPES = { streak: 0, flake: 1, hail: 2, grain: 3, droplet: 4 };
export const MAX_PARTICLES = 640;

/*
 * Returns null when WebGL2 is not there — the caller falls back to a still CSS
 * light. Never throws past this point: a broken GPU must not break the page.
 */
export function createRenderer() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });

    if (!gl) {
        return null;
    }

    let body;
    let particles;

    try {
        body = program(gl, BODY_VERTEX, BODY_FRAGMENT);
        particles = program(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT);
    } catch (error) {
        console.warn('Sphère météo : WebGL2 indisponible, repli CSS.', error);

        return null;
    }

    const emptyArray = gl.createVertexArray();
    const particleArray = gl.createVertexArray();
    const seeds = new Float32Array(MAX_PARTICLES * 4);
    let s = 1234567;

    for (let i = 0; i < seeds.length; i++) {
        s = (s * 1103515245 + 12345) % 2147483648;
        seeds[i] = s / 2147483648;
    }

    gl.bindVertexArray(particleArray);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    const location = gl.getAttribLocation(particles.handle, 'aSeed');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(location, 1);
    gl.bindVertexArray(null);

    const boltBuffer = new Float32Array(MAX_SEGMENTS * 4);
    const boltIntensity = new Float32Array(MAX_SEGMENTS);

    function resize(pixels) {
        if (canvas.width !== pixels || canvas.height !== pixels) {
            canvas.width = pixels;
            canvas.height = pixels;
        }
    }

    /*
     * One light, one frame. `light` carries its kind, weight, colours and moon
     * geometry; `sky` the smoothed weather shared by every light this frame.
     */
    function draw(pixels, light, sky) {
        resize(pixels);
        gl.viewport(0, 0, pixels, pixels);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        const u = body.uniforms;
        gl.useProgram(body.handle);
        gl.uniform1f(u.uTime, sky.time);
        gl.uniform1f(u.uMotion, sky.motion);
        gl.uniform1f(u.uScale, sky.size);
        gl.uniform1f(u.uDark, sky.dark);
        gl.uniform1f(u.uWeight, light.weight);
        gl.uniform1i(u.uKind, light.kind === 'moon' ? 1 : light.kind === 'glow' ? 2 : 0);
        gl.uniform3fv(u.uBody, light.bodyRgb);
        gl.uniform3fv(u.uTint, light.tintRgb);
        gl.uniform3fv(u.uDisc, light.discRgb);
        gl.uniform1f(u.uLight, sky.light * light.intensity);
        const soft = lightSoftness(light.kind, sky);
        const terms = radialTerms(light.kind, soft);
        gl.uniform1f(u.uSoft, soft);
        gl.uniform3fv(u.uLightTerms, terms.light.flat());
        gl.uniform3fv(u.uDarkTerms, terms.dark.flat());
        gl.uniform1f(u.uCloud, sky.cloud);
        gl.uniform1f(u.uFog, sky.fog);
        gl.uniform1f(u.uFreezing, sky.freezing);
        gl.uniform1f(u.uHeat, light.kind === 'sun' ? sky.heat : sky.heat * 0.4);
        gl.uniform1f(u.uCold, sky.cold);
        gl.uniform1f(u.uGust, sky.gust);
        gl.uniform1f(u.uDrift, sky.drift);
        gl.uniform2f(u.uLimb, light.limb?.x ?? 0, light.limb?.y ?? -1);
        gl.uniform1f(u.uPhaseAngle, ((light.phaseAngle ?? 0) * Math.PI) / 180);
        gl.uniform1f(u.uFlash, sky.flash);
        gl.uniform1f(u.uSeed, light.seed);

        const segments = sky.flash > 0 ? sky.bolt : [];
        const count = Math.min(segments.length, MAX_SEGMENTS);

        for (let i = 0; i < count; i++) {
            boltBuffer.set(segments[i].slice(0, 4), i * 4);
            boltIntensity[i] = segments[i][4];
        }

        gl.uniform4fv(u.uBolt, boltBuffer);
        gl.uniform1fv(u.uBoltIntensity, boltIntensity);
        gl.uniform1i(u.uBoltCount, count);
        gl.bindVertexArray(emptyArray);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        const p = particles.uniforms;
        gl.useProgram(particles.handle);
        gl.bindVertexArray(particleArray);
        gl.uniform1f(p.uTime, sky.time);
        gl.uniform1f(p.uMotion, sky.motion);
        gl.uniform1f(p.uScale, sky.size);
        gl.uniform1f(p.uCanvasPx, pixels);
        gl.uniform1f(p.uDark, sky.dark);
        gl.uniform1f(p.uWeight, light.weight);

        for (const layer of sky.particles) {
            const n = Math.min(MAX_PARTICLES, layer.count);

            if (n < 0.01 || light.weight < 0.01) {
                continue;
            }

            gl.uniform1i(p.uType, layer.type);
            gl.uniform1f(p.uCount, n);
            gl.uniform2f(p.uOffset, layer.offset[0], layer.offset[1]);
            gl.uniform2f(p.uDirection, layer.direction[0], layer.direction[1]);
            gl.uniform1f(p.uLength, layer.length ?? 0);
            gl.uniform1f(p.uSizePx, layer.sizePx * (pixels / 800));
            gl.uniform1f(p.uSway, layer.sway ?? 0);
            gl.uniform1f(p.uOpacity, layer.opacity ?? 1);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.ceil(n));
        }

        gl.bindVertexArray(null);

        return canvas;
    }

    return { draw, canvas, gl };
}
