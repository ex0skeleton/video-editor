import { ClipEffects } from '../types/editor';

/**
 * GPU-Accelerated WebGL2 Image/Video Effects Processor
 * Handles color grading, chroma key (green/blue screen), vignette, and fast edge-aware
 * background matte removal in a single GPU pass, with automatic Canvas2D fallback.
 */

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform float u_brightness;   // -1..1
uniform float u_contrast;     // 0..2
uniform float u_saturation;   // 0..2
uniform float u_temperature;  // -1..1
uniform float u_grayscale;    // 0..1
uniform float u_sepia;        // 0..1
uniform float u_vignette;     // 0..1

uniform int u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_chromaSim;
uniform float u_chromaSmooth;
uniform float u_chromaSpill;

uniform int u_bgRemoveEnabled;
uniform float u_bgSensitivity;
uniform vec2 u_texelSize;

in vec2 v_uv;
out vec4 outColor;

vec3 rgb2ycbcr(vec3 c) {
  float y  = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  float cb = 0.5 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr = 0.5 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return vec3(y, cb, cr);
}

void main() {
  vec4 tex = texture(u_tex, v_uv);
  vec3 rgb = tex.rgb;
  float alpha = tex.a;

  // 1. Chroma Key (YCbCr distance for clean green/blue screen keying)
  if (u_chromaEnabled == 1) {
    vec3 srcYCC = rgb2ycbcr(rgb);
    vec3 keyYCC = rgb2ycbcr(u_chromaColor);
    float dist = distance(srcYCC.yz, keyYCC.yz);
    float edge0 = u_chromaSim;
    float edge1 = u_chromaSim + max(0.01, u_chromaSmooth);
    float mask = smoothstep(edge0, edge1, dist);
    alpha *= mask;

    // Spill suppression toward luma
    if (u_chromaSpill > 0.0) {
      float spillFactor = (1.0 - smoothstep(edge0, edge1 * 1.6, dist)) * u_chromaSpill;
      float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      rgb = mix(rgb, vec3(luma), clamp(spillFactor, 0.0, 0.85));
    }
  }

  // 2. Fast GPU Edge-Aware Background Matte (samples corner backdrop & center subject)
  if (u_bgRemoveEnabled == 1) {
    vec3 bg1 = texture(u_tex, vec2(0.03, 0.03)).rgb;
    vec3 bg2 = texture(u_tex, vec2(0.97, 0.03)).rgb;
    vec3 bgAvg = (bg1 + bg2) * 0.5;
    float bgDist = distance(rgb, bgAvg);
    // Center-weighted subject preservation
    float centerDist = distance(v_uv, vec2(0.5, 0.52));
    float centerBias = smoothstep(0.65, 0.15, centerDist) * 0.18;
    float thresh = mix(0.08, 0.55, u_bgSensitivity);
    float fgMask = smoothstep(thresh * 0.7, thresh * 1.25, bgDist + centerBias);
    alpha *= fgMask;
  }

  // 3. Temperature
  rgb.r += u_temperature * 0.12;
  rgb.b -= u_temperature * 0.12;

  // 4. Brightness & Contrast
  rgb += u_brightness;
  rgb = (rgb - 0.5) * u_contrast + 0.5;

  // 5. Saturation
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(luma), rgb, u_saturation);

  // 6. Grayscale & Sepia
  rgb = mix(rgb, vec3(luma), u_grayscale);
  if (u_sepia > 0.0) {
    vec3 sep = vec3(
      dot(rgb, vec3(0.393, 0.769, 0.189)),
      dot(rgb, vec3(0.349, 0.686, 0.168)),
      dot(rgb, vec3(0.272, 0.534, 0.131))
    );
    rgb = mix(rgb, sep, u_sepia);
  }

  // 7. Vignette
  if (u_vignette > 0.0) {
    float d = distance(v_uv, vec2(0.5));
    float vig = smoothstep(0.85, 0.25, d * (0.8 + u_vignette * 0.7));
    rgb *= mix(1.0, vig, u_vignette);
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), alpha);
}
`;

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

export class WebGLEffectsProcessor {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor() {
    this.canvas = document.createElement('canvas');
    this.init();
  }

  private init(): void {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        powerPreference: 'high-performance',
      });
      if (!gl) return;

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) return;

      const program = gl.createProgram();
      if (!program) return;
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return;
      }

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const quadData = new Float32Array([
        -1, -1, 0, 1,
         1, -1, 1, 1,
        -1,  1, 0, 0,
         1,  1, 1, 0,
      ]);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);

      const posLoc = gl.getAttribLocation(program, 'a_pos');
      const uvLoc = gl.getAttribLocation(program, 'a_uv');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const uniformNames = [
        'u_tex', 'u_brightness', 'u_contrast', 'u_saturation', 'u_temperature',
        'u_grayscale', 'u_sepia', 'u_vignette', 'u_chromaEnabled',
        'u_chromaColor', 'u_chromaSim', 'u_chromaSmooth', 'u_chromaSpill',
        'u_bgRemoveEnabled', 'u_bgSensitivity', 'u_texelSize',
      ];
      for (const name of uniformNames) {
        this.uniforms[name] = gl.getUniformLocation(program, name);
      }

      this.gl = gl;
      this.program = program;
      this.texture = texture;
      this.vao = vao;
    } catch {
      this.gl = null;
    }
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  public isAvailable(): boolean {
    return this.gl !== null && this.program !== null;
  }

  public hasActivePixelEffects(effects: ClipEffects): boolean {
    return (
      effects.brightness !== 0 ||
      effects.contrast !== 0 ||
      effects.saturation !== 0 ||
      effects.temperature !== 0 ||
      effects.grayscale > 0 ||
      effects.sepia > 0 ||
      effects.vignette > 0 ||
      effects.chromaKeyEnabled ||
      effects.bgRemovalEnabled
    );
  }

  /**
   * Processes a video/image source on GPU and returns the processed HTMLCanvasElement.
   */
  public process(
    source: CanvasImageSource,
    width: number,
    height: number,
    effects: ClipEffects
  ): HTMLCanvasElement | null {
    if (!this.gl || !this.program || !this.texture || !this.vao) return null;

    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);

    gl.uniform1i(this.uniforms.u_tex, 0);
    gl.uniform1f(this.uniforms.u_brightness, effects.brightness / 150);
    gl.uniform1f(this.uniforms.u_contrast, 1 + effects.contrast / 100);
    gl.uniform1f(this.uniforms.u_saturation, 1 + effects.saturation / 100);
    gl.uniform1f(this.uniforms.u_temperature, effects.temperature / 100);
    gl.uniform1f(this.uniforms.u_grayscale, effects.grayscale / 100);
    gl.uniform1f(this.uniforms.u_sepia, effects.sepia / 100);
    gl.uniform1f(this.uniforms.u_vignette, effects.vignette / 100);

    gl.uniform1i(this.uniforms.u_chromaEnabled, effects.chromaKeyEnabled ? 1 : 0);
    const [cr, cg, cb] = hexToRgbNorm(effects.chromaKeyColor);
    gl.uniform3f(this.uniforms.u_chromaColor, cr, cg, cb);
    gl.uniform1f(this.uniforms.u_chromaSim, (effects.chromaKeySimilarity / 100) * 0.45);
    gl.uniform1f(this.uniforms.u_chromaSmooth, (effects.chromaKeySmoothness / 100) * 0.25);
    gl.uniform1f(this.uniforms.u_chromaSpill, effects.chromaKeySpill / 100);

    gl.uniform1i(this.uniforms.u_bgRemoveEnabled, effects.bgRemovalEnabled ? 1 : 0);
    gl.uniform1f(this.uniforms.u_bgSensitivity, effects.bgRemovalSensitivity / 100);
    gl.uniform2f(this.uniforms.u_texelSize, 1 / Math.max(1, width), 1 / Math.max(1, height));

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  public dispose(): void {
    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
    }
    this.gl = null;
  }
}
