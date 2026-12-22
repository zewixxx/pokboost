import { useMemo, useState, type ReactNode } from "react";
import { FileUp, Layers, SearchX, Sparkles, X, type LucideIcon } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { href, navigate, setQuery } from "../../app/router";
import { decisionScore, leakIdOf, leakTitle } from "../../core/analysis/leaks";
import { isMistake } from "../../core/analysis/types";
import { CLASS_NAME } from "../../core/combos";
import { POSITION_LABEL, POSITIONS, type Position } from "../../core/hand/positions";
import { FORMAT_LABEL, ROOM_LABEL, type GameFormat } from "../../core/hand/types";
import { sessionsOf, summarize } from "../../core/stats/aggregate";
import { profileOf, PROFILES, type ProfileId } from "../../core/stats/profiles";
import { countersOf } from "../../data/analyst";
import { exampleLoading, loadExample } from "../../data/example";
import { useLibrary } from "../../data/library";
import { decisionsFor, sourceOf } from "../../data/scope";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { SelectField } from "../../ui/Fields";
import { cx } from "../../ui/cx";
import { date, duration, fmt, gainTone, plural, rank, signedBb, signedMoney } from "../../ui/format";
import { Badge, Empty, Stat } from "../../ui/Layout";
import { applyFilters, FLAG_LABEL, readFilters, SORT_LABEL, type Flag, type Sort } from "./filters";
import { HandList } from "./HandList";
import { HandView } from "./HandView";
import { SourcePicker, useSource } from "./SourcePicker";

/** Aucune main : importer les siennes, ou découvrir avec l'exemple. */
export function NoHands({ icon = Layers, title = "Pas encore de main", children }: { icon?: LucideIcon; title?: string; children?: ReactNode }) {
  const loading = useStore(exampleLoading);
  return (
    <Empty
      icon={icon}
      title={title}
      action={
        <>
          <LinkButton to="importer" variant="primary" icon={FileUp}>
            Importer mes mains
          </LinkButton>
          <Button icon={Sparkles} busy={loading} onClick={() => void loadExample()}>
            Essayer avec une session d'exemple
          </Button>
        </>
      }
    >
      {children ?? "Importe l'historique de ta room, ou joue à la table d'entraînement : chaque main jouée ici est gardée et analysée."}
    </Empty>
  );
}

const TABS = [
  { to: "mains", label: "Sessions" },
  { to: "mains?vue=toutes", label: "Toutes les mains" },
];

function Sessions({ query }: { query: URLSearchParams }) {
  const source = useSource(query);
  const { rows, results, decisions } = useLibrary();
  const sessions = useMemo(() => {
    const mine = rows.filter((row) => sourceOf(row.room) === source);
    const errors = new Map<string, number>();
    for (const row of mine) {
      const record = decisions.get(row.id);
      if (record && isMistake(record.worst)) errors.set(row.sessionId, (errors.get(row.sessionId) ?? 0) + 1);
    }
    return sessionsOf(mine, results)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map((session) => ({ ...session, errors: errors.get(session.id) ?? 0 }));
  }, [rows, results, decisions, source]);
  const [count, setCount] = useState(40);

  return (
    <>
      <SourcePicker value={source} />
      <div className="card card--flush">
        <div className="table-scroll">
          <table className="table table--dense">
            <thead>
              <tr>
                <th scope="col" className="table__main">Session</th>
                <th scope="col" className="only-wide">Date</th>
                <th scope="col" className="r only-wide">Durée</th>
                <th scope="col" className="r">Mains</th>
                <th scope="col" className="r">Erreurs</th>
                <th scope="col" className="r">Résultat</th>
              </tr>
            </thead>
            <tbody>
              {sessions.slice(0, count).map((session) => (
                <tr key={session.id} className="clickable" onClick={() => navigate(`mains?session=${encodeURIComponent(session.id)}`)}>
                  <td>
                    <a className="strong" href={href(`mains?session=${encodeURIComponent(session.id)}`)} onClick={(event) => event.stopPropagation()}>
                      {session.name}
                    </a>
                    <div className="tiny muted">
                      {FORMAT_LABEL[session.format]} · {ROOM_LABEL[session.room]}
                      {session.result && ` · ${rank(session.result.place)}${session.result.entrants ? ` sur ${fmt(session.result.entrants, 0)}` : ""}`}
                    </div>
                    <div className="tiny muted only-narrow">{date(session.startedAt)}</div>
                  </td>
                  <td className="small only-wide">{date(session.startedAt)}</td>
                  <td className="r only-wide">{duration((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60_000)}</td>
                  <td className="r">{fmt(session.hands, 0)}</td>
                  <td className="r">{session.errors ? <Badge tone="warn">{session.errors}</Badge> : "0"}</td>
                  <td className="r">
                    <strong className={cx((session.money ?? session.net) > 0 && "pos", (session.money ?? session.net) < 0 && "neg")}>
                      {session.money !== null ? signedMoney(session.money, session.currency) : signedBb(session.net)}
                    </strong>
                    {session.money !== null && session.format === "cash" && <div className="tiny muted">{signedBb(session.net)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {sessions.length > count && (
        <div className="center">
          <Button onClick={() => setCount((value) => value + 80)}>Afficher plus</Button>
        </div>
      )}
    </>
  );
}

const ORDER: Flag[] = ["erreurs", "marquees", "tapis", "gros", "abattage", "gagnees", "perdues"];

function List({ query }: { query: URLSearchParams }) {
  const source = useSource(query);
  const state = useLibrary();
  const key = query.toString();
  const base = useMemo(() => readFilters(new URLSearchParams(key), source), [key, source]);
  const profiles = useMemo(() => new Map([...state.players].map(([id, player]) => [id, profileOf(countersOf(player)).id])), [state.players]);
  const met = useMemo(
    () => new Set([...state.players.values()].filter((player) => sourceOf(player.room) === source).map((player) => profiles.get(player.key)!)),
    [state.players, profiles, source],
  );
  const rows = useMemo(() => applyFilters(state.rows, base, profiles, state), [state, base, profiles]);
  const facts = useMemo(() => {
    const decisions = decisionsFor(rows, state.decisions);
    const leak = base.leak ? decisions.find((decision) => leakIdOf(decision) === base.leak) : undefined;
    return { summary: summarize(rows), score: decisionScore(decisions), leak: leak ? leakTitle(leak) : "Fuite" };
  }, [rows, state.decisions, base.leak]);
  const toggle = (flag: Flag) => {
    const next = new Set(base.flags);
    if (!next.delete(flag)) next.add(flag);
    setQuery({ type: [...next].join(","), vue: "toutes" });
  };
  const filtered = base.flags.size > 0 || base.format || base.position || base.handClass !== null || base.player || base.profile || base.leak;

  return (
    <>
      {!base.session && !base.player && <SourcePicker value={source} />}
      <div className="stats" style={{ "--min": "130px" } as React.CSSProperties}>
        <Stat label="Mains" value={fmt(rows.length, 0)} />
        <Stat label="Résultat" value={signedBb(facts.summary.net)} tone={gainTone(facts.summary.net)} />
        <Stat label="Qualité de décision" value={facts.score === null ? "—" : `${fmt(facts.score, 0)} / 100`} />
      </div>
      <div className="row" role="group" aria-label="Filtres">
        {ORDER.map((flag) => (
          <button key={flag} type="button" className="chip" aria-pressed={base.flags.has(flag)} onClick={() => toggle(flag)}>
            {FLAG_LABEL[flag]}
          </button>
        ))}
        {base.player && (
          <button type="button" className="chip" aria-pressed onClick={() => setQuery({ joueur: null, vue: "toutes" })}>
            Contre {base.player.split("|")[1]} <X size={14} aria-label="Retirer ce filtre" />
          </button>
        )}
        {base.leak && (
          <button type="button" className="chip" aria-pressed onClick={() => setQuery({ fuite: null, vue: "toutes" })}>
            {facts.leak} <X size={14} aria-label="Retirer ce filtre" />
          </button>
        )}
        {base.handClass !== null && (
          <button type="button" className="chip" aria-pressed onClick={() => setQuery({ main: null, vue: "toutes" })}>
            Main {CLASS_NAME[base.handClass]} <X size={14} aria-label="Retirer ce filtre" />
          </button>
        )}
      </div>
      <div className="filters">
        {!base.session && (
          <SelectField
            label="Format"
            value={base.format ?? ""}
            options={[{ value: "", label: "Tous" }, ...(Object.keys(FORMAT_LABEL) as GameFormat[]).map((value) => ({ value, label: FORMAT_LABEL[value] }))]}
            onChange={(value) => setQuery({ format: value, vue: "toutes" })}
          />
        )}
        <SelectField
          label="Position"
          value={base.position ?? ""}
          options={[{ value: "", label: "Toutes" }, ...POSITIONS.map((value: Position) => ({ value, label: `${value} · ${POSITION_LABEL[value]}` }))]}
          onChange={(value) => setQuery({ position: value, vue: "toutes" })}
        />
        {!base.player && met.size > 0 && (
          <SelectField
            label="Adversaire"
            value={base.profile ?? ""}
            options={[{ value: "", label: "Tous" }, ...(Object.keys(PROFILES) as ProfileId[]).filter((id) => id !== "inconnu" && met.has(id)).map((id) => ({ value: id, label: PROFILES[id].label }))]}
            onChange={(value) => setQuery({ contre: value, vue: "toutes" })}
          />
        )}
        <SelectField
          label="Trier par"
          value={base.sort}
          options={(Object.keys(SORT_LABEL) as Sort[]).map((value) => ({ value, label: SORT_LABEL[value] }))}
          onChange={(value) => setQuery({ tri: value === "recent" ? null : value, vue: "toutes" })}
        />
      </div>
      {rows.length === 0 ? (
        <Empty
          icon={SearchX}
          title="Aucune main ne correspond"
          action={filtered && <Button onClick={() => navigate(base.session ? `mains?session=${encodeURIComponent(base.session)}` : "mains?vue=toutes")}>Effacer les filtres</Button>}
        >
          {base.flags.has("erreurs") ? "Aucune erreur trouvée, ou l'analyse n'est pas encore passée." : "Retire un filtre pour élargir la recherche."}
        </Empty>
      ) : (
        <HandList rows={rows} showDate={!base.session} />
      )}
    </>
  );
}

export default function HandsPage({ route }: PageRoute) {
  const rows = useLibrary((state) => state.rows);
  const id = route.segments[1];
  if (id) return <HandView key={id} id={id} />;
  const session = route.query.get("session");
  const list = route.query.toString() !== "" && route.query.toString() !== `source=${route.query.get("source")}`;
  const title = session ? (rows.find((row) => row.sessionId === session)?.sessionName ?? "Session") : "Mes mains";
  return (
    <Page
      title={title}
      lead={session ? undefined : `${rows.length ? `${plural(rows.length, "main gardée", "mains gardées")} sur cet appareil. ` : ""}Rejoue un coup, vois ce que chaque décision a coûté et marque ceux à retravailler.`}
      back={session ? { to: "mains", label: "Sessions" } : undefined}
      tabs={session || rows.length === 0 ? undefined : { items: TABS, current: list ? TABS[1].to : TABS[0].to }}
      actions={!session && rows.length > 0 && <LinkButton to="importer" icon={FileUp}>Importer</LinkButton>}
    >
      {rows.length === 0 ? <NoHands /> : list ? <List query={route.query} /> : <Sessions query={route.query} />}
    </Page>
  );
}
