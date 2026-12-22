import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { LedgerView } from "./Ledger";
import { Variance } from "./Variance";

const TABS = [
  { to: "bankroll", label: "Suivi" },
  { to: "bankroll/variance", label: "Variance" },
];

export default function BankrollPage({ route }: PageRoute) {
  const variance = route.segments[1] === "variance";
  return (
    <Page
      title="Bankroll"
      lead={variance ? "Ce que la chance seule peut te faire, et le capital qu'il faut pour l'encaisser." : "Ton argent de poker, et les limites où il te permet de jouer."}
      tabs={{ items: TABS, current: variance ? TABS[1].to : TABS[0].to }}
    >
      {variance ? <Variance /> : <LedgerView />}
    </Page>
  );
}
