import { robotArtwork } from "../assistant-hud.js";

// Bas-relief coordinates are radiused by region. Motion is intentionally small
// on the face mesh so the eyes, nose and lips retain the supplied proportions.
const surface = `
float landmark(vec2 p) {
  vec2 eye = (vec2(abs(p.x + .03), p.y) - vec2(.32,.34)) / vec2(.21,.105);
  vec2 mouth = (p - vec2(0.,.0)) / vec2(.29,.095);
  vec2 bridge = (p - vec2(-.015,.22)) / vec2(.115,.18);
  return max(exp(-dot(eye,eye)),max(exp(-dot(mouth,mouth)),.82*exp(-dot(bridge,bridge))));
}
float depth(vec2 p) {
  vec2 face = (p - vec2(0.,.26)) * vec2(1.18,1.02);
  float skull = sqrt(max(0., 1. - dot(face, face)));
  vec2 nose = (p - vec2(0.,.18)) * vec2(11.,6.);
  return .36 * skull + .115 * exp(-dot(nose,nose));
}`;

const meshVertex = `
attribute vec2 site;
uniform vec3 pose;
uniform float time;
varying vec2 uv;
varying float lightAngle;
${surface}
void main() {
  uv = site * .5 + .5;
  float z = depth(site);
  vec2 gradient = vec2(depth(site + vec2(.025,0.)) - depth(site - vec2(.025,0.)),
    depth(site + vec2(0.,.025)) - depth(site - vec2(0.,.025)));
  vec3 normal = normalize(vec3(-gradient, .05));
  lightAngle = dot(normal,vec3(-.29,.50,.81));
  float ripple = sin(time * 3. - site.y * 8. + z * 8.);
  float hold = 1. - .72 * landmark(site);
  vec2 p = site + hold * (site * (pose.x * .009) + vec2(pose.y * z, pose.z * z * ripple));
  gl_Position = vec4(p, 0., 1.);
}`;

const meshFragment = `
precision mediump float;
uniform sampler2D artwork;
uniform vec3 tint;
varying vec2 uv;
varying float lightAngle;
void main() {
  vec3 c = texture2D(artwork,uv).rgb;
  float intensity = max(max(c.r,c.g),c.b);
  float coverage = smoothstep(.008,.13,intensity);
  vec2 eye = (vec2(abs(uv.x - .485),uv.y) - vec2(.163,.669)) / vec2(.081,.036);
  float lens = exp(-dot(eye,eye));
  float cyan = smoothstep(.35,.88,min(c.b,c.g * 1.15));
  vec3 rim = vec3(.085,.21,.30) * lens * cyan;
  float relief = .92 + .19 * clamp(lightAngle,0.,1.) + .06 * intensity;
  gl_FragColor = vec4((c * tint * relief + rim) * coverage, coverage);
}`;

const pointVertex = `
attribute vec2 site;
attribute vec4 tone;
uniform vec3 pose;
uniform vec4 flow;
uniform float time, pixel;
varying vec4 spark;
${surface}
void main() {
  float seed = fract(tone.a * 29.3715);
  float phase = seed * 6.28318;
  float z = depth(site);
  vec2 ray = normalize(site - vec2(.001,.19));
  vec2 tangent = vec2(-ray.y, ray.x);
  float pulse = pow(.5 + .5 * sin(time * 5.6 - site.y * 9. + z * 5.), 3.);
  float orbit = sin(time * (.84 + .65 * seed) + phase);
  float release = pow(.5 + .5 * sin(time * (.68 + seed * .52) + phase), 5.);
  float edge = smoothstep(.56,.97,abs(site.x) + abs(site.y) * .22);
  float mobility = mix(.18,1.,1. - landmark(site));
  float speech = flow.z * (.26 + .74 * flow.w);
  float listen = flow.x * (.42 + .58 * flow.w);
  float distance = .0035 * orbit + edge * release * (.021 + .066 * seed)
    - listen * (.013 + .022 * seed) + speech * (.009 + .056 * pulse);
  vec2 p = site + mobility * (site * (pose.x * .009) + ray * distance);
  p += tangent * mobility * (flow.y * (.022 + .015 * z) * orbit + .004 * sin(time * 1.7 + phase));
  p.x += mobility * (pose.y * z + listen * z * (.5 - seed) * .021);
  gl_Position = vec4(p, 0., 1.);
  float traveling = speech * pulse + flow.y * (.20 + .25 * orbit);
  gl_PointSize = pixel * (.70 + seed * 1.18 + traveling * 1.05);
  float opacity = (.16 + .32 * seed + .27 * traveling + .12 * flow.w) * (.84 + .16 * orbit);
  spark = vec4(tone.rgb,opacity * mix(.60,1.,mobility));
}`;

const pointFragment = `
precision mediump float;
varying vec4 spark;
void main() {
  vec2 fromCenter = 2. * gl_PointCoord - 1.;
  float r = dot(fromCenter, fromCenter);
  float alpha = (1. - smoothstep(.12, 1., r)) * spark.a;
  gl_FragColor = vec4(spark.rgb, alpha);
}`;

const target = {
  idle: [0, 0, 0],
  listening: [1, 0, 0],
  thinking: [0, 1, 0],
  speaking: [0, 0, 1],
};
const grid = (() => {
  const vertices = [];
  for (let y = 0; y < 32; y++) for (let x = 0; x < 24; x++) {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]])
      vertices.push((x + dx) / 12 - 1, (y + dy) / 16 - 1);
  }
  return new Float32Array(vertices);
})();
let artwork;
function loadArtwork() {
  if (artwork) return artwork;
  const image = new Image();
  image.src = robotArtwork;
  artwork = image.decode().then(() => {
    const canvas = document.createElement("canvas");
    const width = 340, height = Math.round(width * image.height / image.width);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const points = new Float32Array(17500 * 6);
    let used = 0;
    // A coprime stride spreads sampled highlights across the entire silhouette
    // even when the mobile renderer draws only the first part of the buffer.
    for (let i = 0; i < width * height && used < points.length; i++) {
      const sample = i * 1427 % (width * height);
      const offset = sample * 4;
      const red = rgba[offset], green = rgba[offset + 1], blue = rgba[offset + 2];
      const light = (red + green + blue) / 765;
      const seed = (i * .61803398875) % 1;
      if (light < .081 || seed > Math.min(.85, .13 + light * .73)) continue;
      points[used++] = (sample % width + .5) * 2 / width - 1;
      points[used++] = 1 - (Math.floor(sample / width) + .5) * 2 / height;
      points[used++] = Math.min(1, .12 + red / 210);
      points[used++] = Math.min(1, .37 + green / 192);
      points[used++] = Math.min(1, .68 + blue / 260);
      points[used++] = seed;
    }
    return { image, points: points.subarray(0, used) };
  });
  return artwork;
}

function program(gl, vertex, fragment, attributes, uniforms) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const vert = compile(gl.VERTEX_SHADER, vertex), frag = compile(gl.FRAGMENT_SHADER, fragment);
  const id = gl.createProgram();
  gl.attachShader(id, vert);
  gl.attachShader(id, frag);
  attributes.forEach((name, index) => gl.bindAttribLocation(id, index, name));
  gl.linkProgram(id);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
    const report = gl.getProgramInfoLog(id);
    gl.deleteProgram(id);
    throw Error(report);
  }
  return { id, u: Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(id, name)])) };
}

function accelerated(canvas, { image, points }) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const mesh = program(gl, meshVertex, meshFragment, ["site"], ["pose", "tint", "time"]);
  const cloud = program(gl, pointVertex, pointFragment, ["site", "tone"], ["pose", "time", "flow", "pixel"]);
  const surfaceBuffer = gl.createBuffer(), pointBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, surfaceBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  gl.enableVertexAttribArray(0);

  return {
    label: "WebGL relief",
    draw(time, flow, amplitude, reduced, compact) {
      const count = Math.min(points.length / 6, compact ? 10500 : 17500);
      const [inward, orbit, outward] = flow;
      const pose = reduced ? [0, 0, 0] : [
        outward * (.14 + amplitude * .56) - inward * (.11 + amplitude * .43),
        Math.sin(time * .52) * .014 + orbit * Math.sin(time * .92) * .019,
        .013 * outward,
      ];
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(mesh.id);
      gl.disableVertexAttribArray(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, surfaceBuffer);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(mesh.u.pose, pose);
      gl.uniform3f(mesh.u.tint, 1.02 + orbit * .09, 1.06 + inward * .11 + amplitude * .12, 1.12 + outward * .12);
      gl.uniform1f(mesh.u.time, time);
      gl.drawArrays(gl.TRIANGLES, 0, grid.length / 2);

      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(cloud.id);
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
      gl.uniform3fv(cloud.u.pose, pose);
      gl.uniform4f(cloud.u.flow, inward, orbit, outward, amplitude);
      gl.uniform1f(cloud.u.time, time);
      gl.uniform1f(cloud.u.pixel, Math.max(1, canvas.width / 435));
      gl.drawArrays(gl.POINTS, 0, count);
      return count;
    },
    close() {
      gl.deleteBuffer(surfaceBuffer);
      gl.deleteBuffer(pointBuffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(mesh.id);
      gl.deleteProgram(cloud.id);
    },
  };
}

function software(canvas, { image, points }) {
  const ctx = canvas.getContext("2d");
  return {
    label: "Canvas 2D relief",
    draw(time, [inward, orbit, outward], amplitude, reduced) {
      const width = canvas.width, height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(image, 0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      const count = Math.min(points.length / 6, 3100);
      ctx.fillStyle = "rgba(80,189,255,.39)";
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const offset = i * 6;
        const x = points[offset], y = points[offset + 1], seed = points[offset + 5];
        const wave = Math.sin(time * (2 + seed) + seed * 12 + y * 9);
        const mobility = .29 + .71 * Math.min(1, Math.abs(x) + Math.abs(y) * .6);
        const push = reduced ? 0 : mobility * (.004 * wave - inward * (.014 + amplitude * .018)
          + outward * (.006 + (wave + 1) * (.009 + amplitude * .014)));
        const swirl = reduced ? 0 : orbit * .022 * wave * mobility;
        ctx.rect((.5 + (x * (1 + push) - y * swirl) * .5) * width,
          (.5 - (y * (1 + push) + x * swirl) * .5) * height, 1 + amplitude, 1 + amplitude);
      }
      ctx.fill();
      return count;
    },
    close() {},
  };
}

export function mountAssistantHead(original, readSignal) {
  let canvas = original, backend, data, frame = 0, previous = 0, deadline = 0, elapsed = 0;
  let frames = 0, closed = false, visible = false, compact = false, energy = -1;
  let state = target.idle;
  const flow = [0, 0, 0];
  let amplitude = 0;
  const host = canvas.parentElement;
  let stage = host.closest(".voice-stage");
  const passive = host.hasAttribute("data-passive");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const fallback = () => {
    canvas.removeEventListener("webglcontextlost", lose);
    const next = canvas.cloneNode();
    canvas.replaceWith(next);
    canvas = next;
    backend = software(canvas, data);
  };
  const lose = (event) => {
    event.preventDefault();
    fallback();
    resize();
  };
  function wake() {
    cancelAnimationFrame(frame);
    frame = previous = deadline = 0;
    schedule();
  }
  function schedule() {
    if (!closed && backend && !frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    if (now + 2 < deadline) return schedule();
    const delta = previous ? Math.min(80, now - previous) : 1000 / 60;
    const interval = 1000 / (compact ? 24 : 30);
    deadline = deadline ? Math.max(deadline + interval, now + interval * .45) : now + interval;
    previous = now;
    const steady = passive || reduced.matches;
    if (!steady) elapsed += delta / 1000;
    const blend = steady ? 1 : 1 - Math.exp(-delta / 155);
    for (let i = 0; i < flow.length; i++) flow[i] += (state[i] - flow[i]) * blend;
    const level = Math.max(0, Math.min(1, readSignal()[0] || 0));
    const input = 1 - Math.exp(-2.4 * level);
    amplitude += (input - amplitude) * (steady ? 1 : 1 - Math.exp(-delta / (input > amplitude ? 55 : 185)));
    const display = steady ? 0 : Math.round(100 * amplitude) / 100;
    if (display !== energy) {
      energy = display;
      stage?.style.setProperty("--xvi-energy", String(display));
    }
    if (Number(host.dataset.amplitude) !== display) host.dataset.amplitude = String(display);
    host.dataset.frames = String(++frames);
    if (host.dataset.renderer !== backend.label) host.dataset.renderer = backend.label;
    const points = backend.draw(steady ? 0 : elapsed, flow, steady ? 0 : amplitude, steady, compact);
    if (Number(host.dataset.points) !== points) host.dataset.points = String(points);
    if (!steady) schedule();
  }
  function resize() {
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const width = host.clientWidth;
    compact = width < 315;
    const pixelsWide = Math.round(width * dpr) || 1;
    const pixelsHigh = Math.round(host.clientHeight * dpr) || 1;
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    wake();
  }
  const size = new ResizeObserver(resize);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  loadArtwork().then((assets) => {
    if (closed) return;
    data = assets;
    try { backend = accelerated(canvas, data); } catch {}
    if (!backend) fallback();
    else canvas.addEventListener("webglcontextlost", lose);
    size.observe(host);
    intersection.observe(host);
    resize();
  }).catch(() => { if (!closed) host.dataset.renderer = "Static artwork"; });
  document.addEventListener("visibilitychange", wake);
  reduced.addEventListener("change", wake);
  return {
    setState(key) {
      const nextStage = host.closest(".voice-stage");
      const next = target[key] ?? target.idle;
      if (stage === nextStage && next === state) return;
      if (stage !== nextStage) energy = -1;
      stage = nextStage;
      state = next;
      wake();
    },
    close() {
      closed = true;
      cancelAnimationFrame(frame);
      size.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", wake);
      reduced.removeEventListener("change", wake);
      canvas.removeEventListener("webglcontextlost", lose);
      backend?.close();
    },
  };
}
