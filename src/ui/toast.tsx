import { CheckCircle2, Info, XCircle } from "lucide-react";
import { createStore, useStore } from "../data/store";

interface Toast {
  id: number;
  text: string;
  tone: "pos" | "neg" | "info";
}

const toasts = createStore<Toast[]>([]);
let next = 1;

/** Message bref en bas de l'écran. Les erreurs restent plus longtemps. */
export function toast(text: string, tone: Toast["tone"] = "pos"): void {
  const id = next++;
  toasts.set((list) => [...list.slice(-2), { id, text, tone }]);
  setTimeout(() => toasts.set((list) => list.filter((item) => item.id !== id)), tone === "neg" ? 8000 : 4000);
}

const ICON = { pos: CheckCircle2, neg: XCircle, info: Info } as const;
const COLOR = { pos: "var(--pos)", neg: "var(--neg)", info: "var(--info)" } as const;

export function Toasts() {
  const list = useStore(toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map(({ id, text, tone }) => {
        const Icon = ICON[tone];
        return (
          <div key={id} className="toast">
            <Icon size={18} color={COLOR[tone]} aria-hidden />
            <span>{text}</span>
          </div>
        );
      })}
    </div>
  );
}
