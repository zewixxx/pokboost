/** Petit socle WebGL 2 pour les dessins de lumière : un rectangle plein, un programme, des réglages. Rien si la carte graphique ne suit pas. */

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

export interface Painter {
  gl: WebGL2RenderingContext;
  /** Donne une valeur (1 à 4 nombres) à un réglage du programme. */
  set: (name: string, ...values: number[]) => void;
  draw: () => void;
  stop: () => void;
}

/** `null` quand le dessin serait calculé par le processeur, ou quand le navigateur ne sait pas faire : l'appelant garde alors son image fixe. */
export function createPainter(canvas: HTMLCanvasElement, fragment: string): Painter | null {
  if (typeof WebGL2RenderingContext === "undefined") return null;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (import.meta.env.DEV) for (const shader of gl.getAttachedShaders(program) ?? []) console.warn(gl.getShaderInfoLog(shader));
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    gl,
    set(name, ...values) {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      const place = places.get(name)!;
      if (values.length === 1) gl.uniform1f(place, values[0]);
      else if (values.length === 2) gl.uniform2f(place, values[0], values[1]);
      else if (values.length === 3) gl.uniform3f(place, values[0], values[1], values[2]);
      else gl.uniform4f(place, values[0], values[1], values[2], values[3]);
    },
    draw() {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    stop() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

/** Sans geste pendant ce temps, l'image ralentit puis s'immobilise : rien ne tourne pour rien pendant la lecture. */
const REST_AFTER = 9000;
const GESTURES = ["pointermove", "keydown", "wheel", "touchstart"] as const;

export interface Loop {
  /** Relance le mouvement : quelque chose a changé. */
  wake: () => void;
  stop: () => void;
}

/** Après une seconde d'images trop lentes, la machine est jugée trop juste : l'image reste fixe jusqu'au prochain lancement. */
const TOO_SLOW = 25;
let tired = false;

/** Appelle `paint` à chaque image avec le temps écoulé, en secondes. `paint` renvoie vrai quand plus rien n'évolue tout seul. */
export function loop(fps: number, paint: (time: number, elapsed: number) => boolean): Loop {
  let frame = 0;
  let last = 0;
  let slow = 0;
  let speed = 1;
  let time = Math.random() * 200;
  let awake = performance.now();
  const step = (now: number) => {
    frame = requestAnimationFrame(step);
    if (now - last < 1000 / fps - 2) return;
    const elapsed = Math.min(0.1, (now - last) / 1000);
    slow = now - last > 2500 / fps ? slow + 1 : Math.max(0, slow - 1);
    last = now;
    if (slow > TOO_SLOW) tired = true;
    if (tired) return still();
    speed += ((now - awake < REST_AFTER ? 1 : 0) - speed) * Math.min(1, elapsed * 1.4);
    time += elapsed * speed;
    if (paint(time, elapsed) && speed < 0.01) sleep();
  };
  const sleep = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  /** Une seule image, déjà à son état final. */
  const still = () => {
    sleep();
    paint(time, 60);
  };
  const wake = () => {
    awake = performance.now();
    if (tired) return still();
    if (!frame && !document.hidden) {
      last = awake;
      frame = requestAnimationFrame(step);
    }
  };
  const look = () => (document.hidden ? sleep() : wake());
  GESTURES.forEach((name) => window.addEventListener(name, wake, { passive: true }));
  document.addEventListener("visibilitychange", look);
  wake();
  return {
    wake,
    stop() {
      sleep();
      GESTURES.forEach((name) => window.removeEventListener(name, wake));
      document.removeEventListener("visibilitychange", look);
    },
  };
}
