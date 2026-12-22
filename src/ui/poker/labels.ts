/** Mots des actions de poker, les mêmes dans tout l'écran. */
import type { ActionType } from "../../core/hand/types";
import type { SolverAction } from "../../core/solver/tree";
import { bb, share } from "../format";
import { ACTION_COLOR, type ActionColor } from "./RangeGrid";
import type { BadgeTone } from "./TableScene";

export const actionColor = (action: SolverAction): ActionColor =>
  action.type === "allin" ? "allin" : action.type === "bet" || action.type === "raise" ? "raise" : action.type === "call" ? "call" : action.type === "check" ? "check" : "fold";

/** Couleurs d'un choix d'actions. Les tailles de mise partagent une teinte, de plus en plus marquée : le texte posé dessus reste lisible. */
export function actionColors(actions: readonly SolverAction[]): string[] {
  const sizes = actions.filter((action) => actionColor(action) === "raise").length;
  let rank = 0;
  return actions.map((action) => {
    const kind = actionColor(action);
    if (kind !== "raise" || sizes < 2) return ACTION_COLOR[kind];
    const tint = Math.round((rank++ / (sizes - 1)) * 48);
    return tint === 0 ? ACTION_COLOR.raise : `color-mix(in oklab, var(--a-raise) ${100 - tint}%, var(--a-tint))`;
  });
}

const CONJUGATED = {
  tu: { fold: "passes", check: "checkes", call: "suis", allin: "fais tapis", bet: "mises", raise: "relances" },
  il: { fold: "passe", check: "checke", call: "suit", allin: "fait tapis", bet: "mise", raise: "relance" },
} as const;

/** « Tu mises 40 % du pot (12,3 bb) », « Le bouton checke ». */
export function solverActionTold(action: SolverAction, person: keyof typeof CONJUGATED): string {
  const verb = CONJUGATED[person][action.type];
  switch (action.type) {
    case "allin":
      return `${verb} (${bb(action.to)})`;
    case "bet":
      return `${verb} ${share(action.potShare ?? 0)} du pot (${bb(action.to)})`;
    case "raise":
      return `${verb} à ${bb(action.to)}`;
    default:
      return verb;
  }
}

/** « Miser 40 % du pot (12,3 bb) ». */
export function solverActionLabel(action: SolverAction, long = true): string {
  const size = action.potShare !== undefined ? share(action.potShare) : "";
  switch (action.type) {
    case "fold":
      return "Passer";
    case "check":
      return "Checker";
    case "call":
      return "Suivre";
    case "allin":
      return long ? `Tapis (${bb(action.to)})` : "Tapis";
    case "bet":
      return long ? `Miser ${size} du pot (${bb(action.to)})` : `Miser ${size}`;
    case "raise":
      return long ? `Relancer à ${bb(action.to)}` : `Relancer ${size}`;
  }
}

/** Étiquette affichée sous un joueur après son action. */
export function actionBadge(type: ActionType, to: number, allIn: boolean): { label: string; tone: BadgeTone } {
  if (allIn && type !== "fold") return { label: `Tapis ${bb(to)}`, tone: "allin" };
  switch (type) {
    case "fold":
      return { label: "Passe", tone: "fold" };
    case "check":
      return { label: "Check", tone: "check" };
    case "call":
      return { label: `Suit ${bb(to)}`, tone: "call" };
    case "bet":
      return { label: `Mise ${bb(to)}`, tone: "bet" };
    default:
      return { label: `Relance ${bb(to)}`, tone: "raise" };
  }
}
