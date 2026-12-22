/** Sons de la table : ils suivent ce qui change à l'écran, sans toucher au déroulé de la partie. */
import { useEffect, useRef } from "react";
import type { HandAction } from "../../core/hand/types";
import { play, type Sound } from "../../ui/sound";
import type { GameView } from "./game";

const soundOf = ({ type, allIn }: HandAction): Sound => (allIn && type !== "fold" ? "allin" : type === "bet" ? "raise" : type);

interface Seen {
  dealt: GameView["dealt"];
  actions: number;
  shown: number;
  over: boolean;
  mine: boolean;
}

export function useTableSounds(view: GameView): void {
  const seen = useRef<Seen | null>(null);
  useEffect(() => {
    const { live } = view.dealt;
    const { hand } = live;
    const now: Seen = { dealt: view.dealt, actions: hand.actions.length, shown: view.shown, over: view.over, mine: !live.finished && live.toAct === hand.hero };
    const before = seen.current;
    seen.current = now;
    if (before?.dealt !== now.dealt) {
      // Retour sur une partie en cours : rien n'est distribué.
      if (now.actions === 0) play("deal");
      return;
    }
    if (now.over && !before.over) return play(hand.net[hand.hero] > 0.005 ? "win" : hand.net[hand.hero] < -0.005 && !live.state.folded[hand.hero] ? "lose" : "fold");
    if (now.shown > before.shown) play("card");
    else if (now.actions > before.actions) play(soundOf(hand.actions[hand.actions.length - 1]));
    if (now.mine && !before.mine) play("turn");
  }, [view]);
}
