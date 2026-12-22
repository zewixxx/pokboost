import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GLOSSARY, type GlossaryKey } from "./glossary";

interface PopoverProps {
  anchor: HTMLElement;
  id?: string;
  children: ReactNode;
}

/** Bulle posée au-dessus ou au-dessous d'un élément, toujours entière à l'écran. */
export function Popover({ anchor, id, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const target = anchor.getBoundingClientRect();
    const left = Math.min(window.innerWidth - box.width - 8, Math.max(8, target.left + target.width / 2 - box.width / 2));
    const above = target.top - box.height - 8;
    setPlace({ left, top: above > 8 ? above : target.bottom + 8 });
  }, [anchor, children]);
  // Une fenêtre modale ouverte couvre la page : la bulle doit s'y attacher pour rester visible.
  const host = anchor.closest("dialog") ?? document.body;
  return createPortal(
    <div ref={ref} id={id} role="tooltip" className="pop" style={place ?? { left: 0, top: 0, visibility: "hidden" }}>
      {children}
    </div>,
    host,
  );
}

/** Mot technique souligné : sa définition s'affiche au survol, au focus ou au toucher. */
export function Term({ word, children }: { word: GlossaryKey; children?: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    const hide = () => setOpen(false);
    window.addEventListener("keydown", close);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("scroll", hide, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="term"
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {children ?? word}
      </button>
      {open && ref.current && (
        <Popover anchor={ref.current} id={id}>
          {GLOSSARY[word]}
        </Popover>
      )}
    </>
  );
}
