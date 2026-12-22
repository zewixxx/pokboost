/** Passage de relais vers le solveur ou le calculateur : l'outil s'ouvre avec la situation déjà remplie. */
import { navigate } from "../../app/router";
import type { Card } from "../../core/cards";
import { createStore } from "../../data/store";

/** Deux mains à quatre mains, en notation. Une notation vide vaut « n'importe quelle main ». */
export interface EquitySpot {
  board: Card[];
  ranges: string[];
}

export interface SpotRequest {
  board: Card[];
  /** Ranges en notation, le joueur hors de position d'abord. */
  ranges: [string, string];
  names?: [string, string];
  pot?: number;
  stack?: number;
}

export const solverRequest = createStore<SpotRequest | null>(null);
export const equityRequest = createStore<EquitySpot | null>(null);

export function openSolver(request: SpotRequest): void {
  solverRequest.set(request);
  navigate("solveur");
}

export function openEquity(request: EquitySpot): void {
  equityRequest.set(request);
  navigate("equite");
}
