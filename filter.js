// Brány Skeldalu - HD filter
//
// The game draws its 640x480 frame into the SDL canvas. In HD mode that
// canvas is invisible and every presented frame is copied to a WebGL canvas
// of the screen's real resolution, in two passes:
//   1. contrast adaptive sharpening at the original resolution
//      (after AMD FidelityFX CAS, MIT license)
//   2. Catmull-Rom bicubic upscaling to the screen resolution, with
//      anti-ringing (no bright/dark halos around edges)
// The result is noticeably crisper than plain smooth scaling without the
// blocky look of sharp pixels.

'use strict';

const HDFilter = (() => {
  const SRC_W = 640, SRC_H = 480;

  const VERT = `
    attribute vec2 pos;
    varying vec2 uv;
    void main() {
      uv = pos * 0.5 + 0.5;
      gl_Position = vec4(pos, 0.0, 1.0);
    }`;

  // pass 1: contrast adaptive sharpening at source resolution
  const FRAG_CAS = `
    precision highp float;
    uniform sampler2D img;
    uniform vec2 px;
    uniform float sharpness;
    varying vec2 uv;
    void main() {
      vec3 b = texture2D(img, uv + vec2(0.0, px.y)).rgb;
      vec3 d = texture2D(img, uv - vec2(px.x, 0.0)).rgb;
      vec3 e = texture2D(img, uv).rgb;
      vec3 f = texture2D(img, uv + vec2(px.x, 0.0)).rgb;
      vec3 h = texture2D(img, uv - vec2(0.0, px.y)).rgb;
      vec3 mn = min(min(min(d, e), min(f, b)), h);
      vec3 mx = max(max(max(d, e), max(f, b)), h);
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
      amp = sqrt(amp);
      float peak = -1.0 / mix(8.0, 5.0, sharpness);
      vec3 w = amp * peak;
      vec3 c = (b * w + d * w + f * w + h * w + e) / (1.0 + 4.0 * w);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`;

  // pass 2: Catmull-Rom bicubic upscale (9 bilinear taps) + anti-ringing
  const FRAG_BICUBIC = `
    precision highp float;
    uniform sampler2D img;
    uniform vec2 size;
    varying vec2 uv;
    void main() {
      vec2 sp = uv * size;
      vec2 t1 = floor(sp - 0.5) + 0.5;
      vec2 f = sp - t1;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
      vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
      vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
      vec2 w3 = f * f * (-0.5 + 0.5 * f);
      vec2 w12 = w1 + w2;
      vec2 p0 = (t1 - 1.0) / size;
      vec2 p3 = (t1 + 2.0) / size;
      vec2 p12 = (t1 + w2 / w12) / size;
      vec3 c =
          texture2D(img, vec2(p0.x,  p0.y)).rgb  * w0.x  * w0.y
        + texture2D(img, vec2(p12.x, p0.y)).rgb  * w12.x * w0.y
        + texture2D(img, vec2(p3.x,  p0.y)).rgb  * w3.x  * w0.y
        + texture2D(img, vec2(p0.x,  p12.y)).rgb * w0.x  * w12.y
        + texture2D(img, vec2(p12.x, p12.y)).rgb * w12.x * w12.y
        + texture2D(img, vec2(p3.x,  p12.y)).rgb * w3.x  * w12.y
        + texture2D(img, vec2(p0.x,  p3.y)).rgb  * w0.x  * w3.y
        + texture2D(img, vec2(p12.x, p3.y)).rgb  * w12.x * w3.y
        + texture2D(img, vec2(p3.x,  p3.y)).rgb  * w3.x  * w3.y;
      // anti-ringing: stay within the 4 nearest source pixels
      vec3 n0 = texture2D(img, t1 / size).rgb;
      vec3 n1 = texture2D(img, (t1 + vec2(1.0, 0.0)) / size).rgb;
      vec3 n2 = texture2D(img, (t1 + vec2(0.0, 1.0)) / size).rgb;
      vec3 n3 = texture2D(img, (t1 + vec2(1.0, 1.0)) / size).rgb;
      vec3 lo = min(min(n0, n1), min(n2, n3));
      vec3 hi = max(max(n0, n1), max(n2, n3));
      gl_FragColor = vec4(clamp(c, lo, hi), 1.0);
    }`;

  let gl = null, canvas = null, source = null;
  let progCas, progBic, quad, srcTex, midTex, fbo;
  let enabled = false, failed = false;
  const SHARPNESS = 0.6;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  function program(frag) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'pos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function texture(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  }

  function init() {
    if (gl || failed) return !!gl;
    try {
      canvas = document.getElementById('hd');
      source = document.getElementById('canvas');
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false,
                                        premultipliedAlpha: false, preserveDrawingBuffer: false });
      if (!gl) throw new Error('WebGL nie je dostupné');
      progCas = program(FRAG_CAS);
      progBic = program(FRAG_BICUBIC);
      quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      srcTex = texture(SRC_W, SRC_H);
      midTex = texture(SRC_W, SRC_H);
      fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, midTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      return true;
    } catch (e) {
      console.warn('HD filter unavailable', e);
      failed = true;
      gl = null;
      return false;
    }
  }

  function draw(prog) {
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // called by the game right after each presented frame
  function onFrame() {
    if (!enabled || !gl) return;
    if (source.width !== SRC_W || source.height !== SRC_H) return; // not resized yet
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    // pass 1: sharpen
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, SRC_W, SRC_H);
    gl.useProgram(progCas);
    gl.uniform1i(gl.getUniformLocation(progCas, 'img'), 0);
    gl.uniform2f(gl.getUniformLocation(progCas, 'px'), 1 / SRC_W, 1 / SRC_H);
    gl.uniform1f(gl.getUniformLocation(progCas, 'sharpness'), SHARPNESS);
    draw(progCas);
    // pass 2: upscale to the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, midTex);
    gl.useProgram(progBic);
    gl.uniform1i(gl.getUniformLocation(progBic, 'img'), 0);
    gl.uniform2f(gl.getUniformLocation(progBic, 'size'), SRC_W, SRC_H);
    draw(progBic);
  }

  function resize() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  function setEnabled(on) {
    if (on && !init()) on = false;
    enabled = on;
    document.getElementById('app').classList.toggle('hd', on);
    if (on) resize();
    return on;
  }

  return { setEnabled, onFrame, resize, size: [SRC_W, SRC_H], isEnabled: () => enabled };
})();
