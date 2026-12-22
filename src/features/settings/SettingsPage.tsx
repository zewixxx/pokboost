import type { ComponentType } from "react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { AnalysisSettings } from "./Analysis";
import { Application } from "./Application";
import { DataSettings } from "./Data";
import { Diagnostic } from "./Diagnostic";
import { General } from "./General";

const VIEWS: Record<string, { label: string; lead: string; View: ComponentType }> = {
  "": { label: "Général", lead: "Tout changement s'applique aussitôt.", View: General },
  analyse: { label: "Analyse", lead: "Plus de précision demande plus de temps : choisis ton équilibre.", View: AnalysisSettings },
  donnees: { label: "Données", lead: "Tes données restent sur cet appareil. Une sauvegarde te met à l'abri.", View: DataSettings },
  diagnostic: { label: "Diagnostic", lead: "Un doute sur un chiffre ? L'application vérifie ses propres résultats.", View: Diagnostic },
  application: { label: "Application", lead: "Version, installation et mises à jour.", View: Application },
};

const TABS = Object.entries(VIEWS).map(([key, { label }]) => ({ to: key ? `reglages/${key}` : "reglages", label }));

export default function SettingsPage({ route }: PageRoute) {
  const key = route.segments[1] ?? "";
  const { lead, View } = VIEWS[key] ?? VIEWS[""];
  return (
    <Page width="read" title="Réglages" lead={lead} tabs={{ items: TABS, current: VIEWS[key] && key ? `reglages/${key}` : "reglages" }}>
      <View />
    </Page>
  );
}
