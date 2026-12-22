/** Suivi du capital : où il en est, à quelle limite jouer, et d'où vient chaque mouvement. */
import { useMemo, useState } from "react";
import { Download, FileDown, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { ledgerOf, limitsFor, RULE_LABEL, type BankrollRule } from "../../core/bankroll/limits";
import { FORMAT_LABEL } from "../../core/hand/types";
import { dayKeyOf, sessionsOf } from "../../core/stats/aggregate";
import { download, toCsv } from "../../data/download";
import { useLibrary } from "../../data/library";
import { bankroll, signedAmount, today, useBankroll, type BankrollEntry } from "../../data/personal";
import { sourceOf } from "../../data/scope";
import { LineChart } from "../../ui/charts/LineChart";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Confirm } from "../../ui/Dialog";
import { Segmented, SelectField } from "../../ui/Fields";
import { date, duration, gainTone, money, plural, signedMoney } from "../../ui/format";
import { Alert, Card, Empty, Stat } from "../../ui/Layout";
import { toast } from "../../ui/toast";
import { EntryDialog } from "./EntryDialog";

const KIND_LABEL: Record<BankrollEntry["kind"], string> = { session: "Session", depot: "Dépôt", retrait: "Retrait" };
const IMPORTED = "import-";
const PAGE = 25;
const RULES = (Object.keys(RULE_LABEL) as BankrollRule[]).map((value) => ({ value, label: RULE_LABEL[value] }));

/** Sessions lues dans les historiques et pas encore portées au suivi. */
function useImported(entries: readonly BankrollEntry[], currency: string): BankrollEntry[] {
  const rows = useLibrary((state) => state.rows);
  const results = useLibrary((state) => state.results);
  return useMemo(() => {
    const known = new Set(entries.map((entry) => entry.id));
    return sessionsOf(rows.filter((row) => sourceOf(row.room) === "reelles"), results).flatMap((session): BankrollEntry[] => {
      const id = IMPORTED + session.id;
      if (session.money === null || known.has(id) || (session.currency && session.currency !== currency)) return [];
      const minutes = Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60_000);
      return [{ id, date: dayKeyOf(new Date(session.startedAt)), kind: "session", amount: Math.round(session.money * 100) / 100, format: session.format, stake: session.name, ...(minutes > 0 ? { minutes } : {}), note: "" }];
    });
  }, [rows, results, entries, currency]);
}

function Limits({ capital, rule, currency }: { capital: number; rule: BankrollRule; currency: string }) {
  const advice = limitsFor(Math.max(0, capital), rule);
  const name = (stake: number, cash?: boolean) => (cash ? `NL${stake}` : money(stake, currency));
  return (
    <Card title="À quelle limite jouer" action={<Segmented label="Règle de capital" value={rule} options={RULES} onChange={(next) => bankroll.set((all) => ({ ...all, rule: next }))} />} flush>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Format</th>
              <th scope="col" className="r">
                Limite
              </th>
              <th scope="col" className="r">
                Descends sous
              </th>
              <th scope="col" className="r">
                Monte à partir de
              </th>
            </tr>
          </thead>
          <tbody>
            {advice.map(({ rule: limit, stake, floor, next, climbAt }) => (
              <tr key={limit.id}>
                <td>
                  {limit.label}
                  <span className="tiny muted" style={{ display: "block" }}>
                    {limit.buyIns[rule]} {limit.cash ? "caves" : "droits d'entrée"}
                  </span>
                </td>
                <td className="r strong">{stake === null ? "—" : name(stake, limit.cash)}</td>
                <td className="r">{stake === null ? "—" : money(floor, currency)}</td>
                <td className="r">
                  {climbAt === null || next === null ? (
                    "—"
                  ) : (
                    <>
                      {money(climbAt, currency)}
                      <span className="tiny muted" style={{ display: "block" }}>
                        vers {name(next, limit.cash)}
                      </span>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function LedgerView() {
  const { currency, rule, entries } = useBankroll();
  const imported = useImported(entries, currency);
  const [editing, setEditing] = useState<{ entry?: BankrollEntry; kind?: BankrollEntry["kind"] } | null>(null);
  const [removing, setRemoving] = useState<BankrollEntry | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [curve, setCurve] = useState<"capital" | "resultats">("capital");
  const sorted = useMemo(() => [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), [entries]);
  const ledger = useMemo(() => ledgerOf(sorted.map((entry) => ({ date: entry.date, amount: signedAmount(entry), session: entry.kind === "session" }))), [sorted]);
  const sessions = sorted.filter((entry) => entry.kind === "session");
  const timed = sessions.filter((entry) => entry.minutes);
  const minutes = timed.reduce((sum, entry) => sum + entry.minutes!, 0);
  const hourly = minutes >= 60 ? timed.reduce((sum, entry) => sum + entry.amount, 0) / (minutes / 60) : null;

  const addImported = () => {
    bankroll.set((all) => ({ ...all, entries: [...all.entries, ...imported] }));
    toast(`${plural(imported.length, "session ajoutée", "sessions ajoutées")} au suivi.`);
  };
  const exportCsv = () =>
    download(
      `capital-${today()}.csv`,
      toCsv(
        ["Date", "Type", "Montant", "Devise", "Format", "Limite", "Minutes", "Note"],
        sorted.map((entry) => [entry.date, KIND_LABEL[entry.kind], signedAmount(entry), currency, entry.format ? FORMAT_LABEL[entry.format] : "", entry.stake ?? "", entry.minutes ?? "", entry.note]),
      ),
      "text/csv;charset=utf-8",
    );

  const dialogs = (
    <>
      {editing && <EntryDialog {...editing} currency={currency} onClose={() => setEditing(null)} />}
      {removing && (
        <Confirm
          title="Supprimer cette ligne ?"
          confirm="Supprimer"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            bankroll.set((all) => ({ ...all, entries: all.entries.filter((item) => item.id !== removing.id) }));
            setRemoving(null);
          }}
        >
          <p>
            {KIND_LABEL[removing.kind]} du {date(removing.date)}, {signedMoney(signedAmount(removing), currency)}. Le capital sera recalculé.
          </p>
        </Confirm>
      )}
    </>
  );
  const suggestion = imported.length > 0 && (
    <Alert
      title={`${plural(imported.length, "session importée", "sessions importées")} hors du suivi`}
      action={
        <Button size="sm" icon={FileDown} onClick={addImported}>
          Ajouter
        </Button>
      }
    >
      Leur résultat est déjà connu : {signedMoney(imported.reduce((sum, entry) => sum + entry.amount, 0), currency)} au total.
    </Alert>
  );

  if (entries.length === 0)
    return (
      <>
        {suggestion}
        <Empty
          icon={Wallet}
          title="Combien as-tu pour jouer ?"
          action={
            <Button variant="primary" icon={Plus} onClick={() => setEditing({ kind: "depot" })}>
              Noter mon capital de départ
            </Button>
          }
        >
          Le capital, c'est l'argent réservé au poker, à part de tout le reste. Note-le une fois : l'application te dira à quelles limites jouer, quand monter et quand descendre.
        </Empty>
        {dialogs}
      </>
    );

  return (
    <>
      {suggestion}
      <div className="stats">
        <Stat label="Capital" value={money(ledger.total, currency)} tone={ledger.total < 0 ? "neg" : undefined} note={`${plural(entries.length, "ligne")} depuis le ${date(sorted[0].date)}`} />
        <Stat label="Résultat des sessions" value={signedMoney(ledger.profit, currency)} tone={gainTone(ledger.profit)} note={plural(sessions.length, "session")} />
        <Stat label="Par heure" value={hourly === null ? "—" : signedMoney(hourly, currency)} note={hourly === null ? "Note la durée de tes sessions" : `Sur ${duration(minutes)}`} />
        <Stat label="Pire descente" value={money(ledger.drop, currency)} note="Du sommet au creux" />
      </div>

      <div className="row">
        <Button variant="primary" icon={Plus} onClick={() => setEditing({ kind: "session" })}>
          Ajouter une session
        </Button>
        <Button onClick={() => setEditing({ kind: "depot" })}>Dépôt ou retrait</Button>
      </div>

      {sorted.length > 1 && (
        <Card
          title={curve === "capital" ? "Évolution du capital" : "Résultat cumulé"}
          action={
            <Segmented
              label="Courbe"
              value={curve}
              options={[
                { value: "capital", label: "Capital" },
                { value: "resultats", label: "Sessions seules" },
              ]}
              onChange={setCurve}
            />
          }
        >
          <LineChart
            label={curve === "capital" ? "Capital" : "Résultat cumulé des sessions"}
            series={[{ id: curve, label: curve === "capital" ? "Capital" : "Résultat", color: "var(--g1)", values: ledger[curve === "capital" ? "capital" : "results"] }]}
            x={(i) => date(sorted[i].date)}
            xTicks={[
              { index: 0, label: date(sorted[0].date) },
              { index: sorted.length - 1, label: date(sorted[sorted.length - 1].date) },
            ]}
            format={(value) => money(value, currency)}
          />
        </Card>
      )}

      <Limits capital={ledger.total} rule={rule} currency={currency} />
      <p className="small muted">
        Passer sous le seuil, c'est descendre tout de suite, sans « encore une session ».{" "}
        <a className="link" href="#/cours/capital">
          Pourquoi ces chiffres ?
        </a>
      </p>

      <Card
        title="Toutes les lignes"
        flush
        action={
          <Button size="sm" icon={Download} onClick={exportCsv}>
            Exporter (CSV)
          </Button>
        }
      >
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Type</th>
                <th scope="col" className="r">
                  Montant
                </th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...sorted]
                .reverse()
                .slice(0, shown)
                .map((entry) => {
                  const amount = signedAmount(entry);
                  const details = [entry.format && FORMAT_LABEL[entry.format], entry.stake, entry.minutes && duration(entry.minutes), entry.note].filter(Boolean).join(" · ");
                  return (
                    <tr key={entry.id}>
                      <td className="nowrap">{date(entry.date)}</td>
                      <td>
                        {KIND_LABEL[entry.kind]}
                        {details && (
                          <span className="tiny muted" style={{ display: "block" }}>
                            {details}
                          </span>
                        )}
                      </td>
                      <td className={cx("r strong nowrap", entry.kind === "session" && amount > 0 && "pos", entry.kind === "session" && amount < 0 && "neg")}>{signedMoney(amount, currency)}</td>
                      <td className="r nowrap">
                        <Button size="sm" variant="ghost" icon={Pencil} aria-label="Modifier" onClick={() => setEditing({ entry })} />
                        <Button size="sm" variant="ghost" icon={Trash2} aria-label="Supprimer" onClick={() => setRemoving(entry)} />
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        {sorted.length > shown && (
          <div className="card__pad center">
            <Button size="sm" onClick={() => setShown(shown + 100)}>
              Voir plus
            </Button>
          </div>
        )}
      </Card>
      <div className="row row--between">
        <SelectField
          label="Devise"
          value={currency}
          options={["€", "$", "£", "CHF", "CA$"].map((value) => ({ value, label: value }))}
          onChange={(value) => bankroll.set((all) => ({ ...all, currency: value }))}
        />
        <LinkButton variant="ghost" to="bankroll/variance">
          À quoi ressemble une mauvaise série ?
        </LinkButton>
      </div>
      {dialogs}
    </>
  );
}
