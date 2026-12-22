import type { ReactNode } from "react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { Glossary } from "./Glossary";
import { Method } from "./Method";
import { Responsible } from "./Responsible";
import { Shortcuts } from "./Shortcuts";
import { Start } from "./Start";
import { WhilePlaying } from "./WhilePlaying";

const VIEWS: Record<string, { label: string; lead: string; view: (query: URLSearchParams) => ReactNode }> = {
  "": { label: "Prise en main", lead: "Cinq étapes pour progresser, dans l'ordre que tu veux.", view: () => <Start /> },
  glossaire: { label: "Glossaire", lead: "Les mots du poker, en une phrase.", view: (query) => <Glossary focus={query.get("mot")} /> },
  methode: { label: "Méthode et limites", lead: "Ce que l'application calcule, ce qu'elle estime, et jusqu'où s'y fier.", view: () => <Method /> },
  "en-jeu": { label: "Pendant que tu joues", lead: "Ce que les rooms autorisent à côté de leur logiciel, et comment ranger tes tables.", view: () => <WhilePlaying /> },
  raccourcis: { label: "Raccourcis", lead: "Tout se fait aussi au clavier.", view: () => <Shortcuts /> },
  "jeu-responsable": { label: "Jeu responsable", lead: "Le poker doit rester un plaisir.", view: () => <Responsible /> },
};

const path = (key: string) => (key ? `aide/${key}` : "aide");
const TABS = Object.entries(VIEWS).map(([key, { label }]) => ({ to: path(key), label }));

export default function HelpPage({ route }: PageRoute) {
  const key = VIEWS[route.segments[1] ?? ""] ? (route.segments[1] ?? "") : "";
  const { lead, view } = VIEWS[key];
  return (
    <Page width="read" title="Aide" lead={lead} tabs={{ items: TABS, current: path(key) }}>
      {view(route.query)}
    </Page>
  );
}
