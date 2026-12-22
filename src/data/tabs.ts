/** Deux onglets ouverts sur l'application : chacun prévient l'autre de ce qu'il vient d'écrire. */
export type Change = { kind: "mains" } | { kind: "document"; key: string };

let channel: BroadcastChannel | null = null;

export const announce = (change: Change): void => channel?.postMessage(change);

/** Un onglet caché attend de revenir à l'écran pour se mettre à jour : inutile de relire pour rien. */
export function watchTabs(onChange: (changes: Change[]) => void): void {
  if (typeof BroadcastChannel === "undefined" || channel) return;
  channel = new BroadcastChannel("pokboost");
  const pending = new Map<string, Change>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (document.hidden || pending.size === 0) return;
    const changes = [...pending.values()];
    pending.clear();
    onChange(changes);
  };
  channel.onmessage = (event: MessageEvent<Change>) => {
    pending.set(event.data.kind === "document" ? event.data.key : "mains", event.data);
    clearTimeout(timer);
    timer = setTimeout(flush, 600);
  };
  document.addEventListener("visibilitychange", flush);
}
