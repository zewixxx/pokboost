import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { Bounty } from "./Bounty";
import { Icm } from "./Icm";
import { PushFold } from "./PushFold";
import { Resteal } from "./Resteal";
import { Structure } from "./Structure";

const VIEWS: Record<string, { label: string; lead: string; View: () => React.ReactNode }> = {
  "": { label: "Tapis ou passe", lead: "Quand il te reste peu de blindes : les mains avec lesquelles tout miser, ou payer.", View: PushFold },
  "sur-relance": { label: "Sur-relance à tapis", lead: "Reprendre les blindes par-dessus une ouverture, entre 12 et 30 bb.", View: Resteal },
  icm: { label: "ICM et partage", lead: "La valeur de chaque tapis en argent, un deal équitable, et la pression entre joueurs.", View: Icm },
  primes: { label: "Primes", lead: "Combien de jetons vaut une tête, et jusqu'où payer pour l'éliminer.", View: Bounty },
  structure: { label: "Mon tapis", lead: "Où tu en es : profondeur, temps restant, distance aux prix.", View: Structure },
};

export default function TournamentPage({ route }: PageRoute) {
  const id = route.segments[1] ?? "";
  const known = id in VIEWS ? id : "";
  const { lead, View } = VIEWS[known];
  const path = (key: string) => `tournoi${key && `/${key}`}`;
  return (
    <Page width="wide" title="Tournoi" lead={lead} tabs={{ items: Object.entries(VIEWS).map(([key, view]) => ({ to: path(key), label: view.label })), current: path(known) }}>
      <View key={known} />
    </Page>
  );
}
