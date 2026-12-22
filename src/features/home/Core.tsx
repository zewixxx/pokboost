import { useEffect, useRef } from "react";
import { Logo } from "../../app/Logo";
import { DIAMONDS, spadeOutline } from "../../app/mark";
import { isLight, useSettings } from "../../data/settings";
import { calm } from "../../ui/motion";
import { createPainter, loop, type Loop } from "../../ui/webgl";
import stone from "./core.frag?raw";

/** Relief du pique : distance au contour, négative dedans, dans un carré plus large que le dessin pour porter son halo. */
const FIELD = { from: -16, span: 96, size: 192 } as const;

function measure(): Float32Array {
  const outline = spadeOutline(12);
  const field = new Float32Array(FIELD.size ** 2);
  const step = FIELD.span / FIELD.size;
  for (let row = 0; row < FIELD.size; row++)
    for (let col = 0; col < FIELD.size / 2; col++) {
      const x = FIELD.from + (col + 0.5) * step;
      const y = FIELD.from + (row + 0.5) * step;
      let nearest = Infinity;
      let inside = false;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const [ax, ay] = outline[j];
        const [bx, by] = outline[i];
        const [dx, dy] = [bx - ax, by - ay];
        const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        nearest = Math.min(nearest, (x - ax - along * dx) ** 2 + (y - ay - along * dy) ** 2);
        if (by > y !== ay > y && x < (dx * (y - ay)) / dy + ax) inside = !inside;
      }
      const distance = Math.sqrt(nearest) * (inside ? -1 : 1);
      // Le pique est symétrique : une moitié suffit.
      field[row * FIELD.size + col] = field[row * FIELD.size + FIELD.size - 1 - col] = distance;
    }
  return field;
}

let field: Float32Array | null = null;

interface CoreProps {
  /** Étapes du jour faites, sur trois : autant de carreaux allumés. */
  done: readonly boolean[];
  /** Avancée vers l'objectif du jour, de 0 à 1. */
  heat: number;
}

/** Le Cœur de l'accueil : l'emblème en relief, qui chauffe avec la journée du joueur. Sans carte graphique, l'emblème dessiné. */
export function Core({ done, heat }: CoreProps) {
  const stage = useRef<HTMLDivElement>(null);
  const goal = useRef({ lit: [0, 0, 0], heat: 0 });
  const show = useRef<Loop | null>(null);
  const { effects } = useSettings();
  const lit = done.filter(Boolean).length;
  goal.current = { lit: [0, 1, 2].map((i) => (i < lit ? 1 : 0)), heat };
  useEffect(() => show.current?.wake(), [lit, heat]);

  useEffect(() => {
    const host = stage.current;
    if (!host || calm()) return;
    const canvas = document.createElement("canvas");
    const painter = createPainter(canvas, stone);
    if (!painter) return;
    const { gl } = painter;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, FIELD.size, FIELD.size, 0, gl.RED, gl.FLOAT, (field ??= measure()));
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);

    painter.set("field", FIELD.from, FIELD.span);
    DIAMONDS.forEach(({ top, middle, bottom, half }, i) => painter.set(`kites[${i}]`, top, middle, bottom, half));

    // L'emblème s'allume en arrivant : on part du froid.
    const now = { lit: [0, 0, 0], heat: 0, x: 0, y: 0 };
    const pointer = { x: 0, y: 0 };
    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      const density = Math.min(2, window.devicePixelRatio || 1);
      const [wide, high] = [width, height].map((side) => Math.max(1, Math.round(side * density)));
      // Donner une taille efface le dessin, même si c'est la même.
      if (canvas.width !== wide) canvas.width = wide;
      if (canvas.height !== high) canvas.height = high;
    };
    resize();
    const running = loop(40, (time, elapsed) => {
      const pull = (from: number, to: number, speed: number) => from + (to - from) * Math.min(1, elapsed * speed);
      now.heat = pull(now.heat, goal.current.heat, 1.6);
      now.lit = now.lit.map((value, i) => pull(value, i > 0 && now.lit[i - 1] < 0.6 ? 0 : goal.current.lit[i], 3.2));
      now.x = pull(now.x, pointer.x, 5);
      now.y = pull(now.y, pointer.y, 5);
      canvas.style.transform = `perspective(900px) rotateY(${(now.x * 13).toFixed(2)}deg) rotateX(${(-now.y * 9).toFixed(2)}deg)`;
      painter.set("size", canvas.width, canvas.height);
      painter.set("time", time);
      painter.set("heat", now.heat);
      painter.set("day", isLight() ? 1 : 0);
      painter.set("lit", now.lit[0], now.lit[1], now.lit[2]);
      painter.set("light", now.x, now.y);
      painter.draw();
      // Posé une fois dessiné : jusque-là, le logo fixe reste à sa place.
      if (!canvas.isConnected) host.append(canvas);
      return Math.abs(now.heat - goal.current.heat) + Math.abs(now.x - pointer.x) + Math.abs(now.y - pointer.y) < 0.01;
    });
    show.current = running;
    const follow = (event: PointerEvent) => {
      const box = host.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / 620));
      pointer.y = Math.max(-1, Math.min(1, (event.clientY - box.top - box.height / 2) / 460));
    };
    const observer = new ResizeObserver(() => {
      resize();
      running.wake();
    });
    observer.observe(host);
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      show.current = null;
      running.stop();
      observer.disconnect();
      window.removeEventListener("pointermove", follow);
      painter.stop();
      canvas.remove();
    };
  }, [effects]);

  return (
    <div ref={stage} className="core" role="img" aria-label={lit === 3 ? "Les trois carreaux du jour sont allumés" : `${lit} carreau${lit > 1 ? "x" : ""} allumé${lit > 1 ? "s" : ""} sur 3`}>
      <Logo size={168} lit={lit} />
    </div>
  );
}
