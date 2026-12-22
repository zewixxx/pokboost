import { useEffect, useRef } from "react";
import { isLight, useSettings } from "../data/settings";
import { useStore } from "../data/store";
import { calm, heat } from "../ui/motion";
import { createPainter, loop } from "../ui/webgl";
import light from "./ambience.frag?raw";

function shine(host: HTMLElement, canvas: HTMLCanvasElement): (() => void) | undefined {
  const painter = createPainter(canvas, light);
  if (!painter) return undefined;
  let warmth = heat.get();
  const { wake, stop } = loop(24, (time) => {
    warmth += (heat.get() - warmth) * 0.06;
    painter.set("size", canvas.width, canvas.height);
    painter.set("time", time);
    painter.set("heat", warmth);
    painter.set("day", isLight() ? 1 : 0);
    painter.draw();
    // Posée une fois dessinée : jusque-là, l'image fixe éclaire seule.
    if (!canvas.isConnected) host.append(canvas);
    return Math.abs(heat.get() - warmth) < 0.004;
  });
  const resize = () => {
    // Très petite image, agrandie : la lumière est floue de toute façon.
    canvas.width = Math.max(32, Math.round(window.innerWidth / 8));
    canvas.height = Math.max(32, Math.round(window.innerHeight / 8));
    wake();
  };
  resize();
  const quiet = heat.subscribe(wake);
  window.addEventListener("resize", resize);
  // Thème changé : la lumière s'accorde au nouveau fond.
  const theme = new MutationObserver(wake);
  theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    stop();
    quiet();
    theme.disconnect();
    window.removeEventListener("resize", resize);
    painter.stop();
  };
}

/** Lumière derrière toute l'application. Sans carte graphique ou en mode calme, une image fixe la remplace. */
export function Ambience() {
  const box = useRef<HTMLDivElement>(null);
  const { effects } = useSettings();
  const warmth = useStore(heat);
  useEffect(() => {
    const host = box.current;
    if (!host || calm()) return;
    // Un canevas neuf à chaque départ : un contexte graphique fermé ne se rouvre pas.
    const canvas = document.createElement("canvas");
    const stop = shine(host, canvas);
    if (!stop) return;
    return () => {
      stop();
      canvas.remove();
    };
  }, [effects]);
  return <div ref={box} className="ambience" style={{ "--warmth": warmth } as React.CSSProperties} aria-hidden />;
}
