import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { useLibrary } from "../../data/library";
import { Empty } from "../../ui/Layout";
import { SearchX } from "lucide-react";
import { NoHands } from "../hands/HandsPage";
import { Decisions } from "./Decisions";
import { Leaks } from "./Leaks";
import { Overview } from "./Overview";
import { Positions } from "./Positions";
import { ScopeBar, useScope, type Scope } from "./scope";
import { Style } from "./Style";

const VIEWS: Record<string, { label: string; lead: string; View: (props: { scope: Scope }) => React.ReactNode }> = {
  "": { label: "Résultats", lead: "Tes gains, avec leur marge d'erreur : la chance pèse lourd sur les petits volumes.", View: Overview },
  fuites: { label: "Fuites", lead: "Les erreurs qui se répètent, des plus urgentes aux moins urgentes, avec un plan pour les corriger.", View: Leaks },
  decisions: { label: "Décisions", lead: "La qualité de tes choix, rue par rue, sans tenir compte des cartes reçues.", View: Decisions },
  positions: { label: "Positions", lead: "D'où vient ton argent, et d'où il part.", View: Positions },
  jeu: { label: "Style de jeu", lead: "Tes statistiques comparées à celles de joueurs gagnants.", View: Style },
};

export default function StatsPage({ route }: PageRoute) {
  const id = route.segments[1] ?? "";
  const { lead, View } = VIEWS[id] ?? VIEWS[""];
  const scope = useScope(route.query);
  const total = useLibrary((state) => state.rows.length);
  // Les réglages suivent d'un onglet à l'autre.
  const query = route.query.toString();
  const path = (key: string) => `stats${key && `/${key}`}${query && `?${query}`}`;
  return (
    <Page title="Statistiques" lead={lead} tabs={total ? { items: Object.entries(VIEWS).map(([key, view]) => ({ to: path(key), label: view.label })), current: path(id) } : undefined}>
      {total === 0 ? (
        <NoHands />
      ) : (
        <>
          <ScopeBar scope={scope} />
          {scope.rows.length === 0 ? (
            <Empty icon={SearchX} title="Aucune main sur cette sélection">
              Élargis la période ou change de format.
            </Empty>
          ) : (
            <View scope={scope} />
          )}
        </>
      )}
    </Page>
  );
}
