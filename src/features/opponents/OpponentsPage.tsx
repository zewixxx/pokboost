import { useMemo, useState } from "react";
import { Eye, Frown, Layers, SearchX, Smile, Users, type LucideIcon } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { href, navigate, setQuery } from "../../app/router";
import { ROOM_LABEL } from "../../core/hand/types";
import { exploitsFor, profileOf, PROFILES, type ProfileId } from "../../core/stats/profiles";
import { sumCounters } from "../../core/stats/rows";
import { countersOf } from "../../data/analyst";
import { updatePlayer, useLibrary, type PlayerRecord, type PlayerTag } from "../../data/library";
import { sourceOf, type Source } from "../../data/scope";
import { Button, LinkButton } from "../../ui/Button";
import { Field, SelectField, TextField } from "../../ui/Fields";
import { date, fmt, plural } from "../../ui/format";
import { Alert, Badge, Card, Empty } from "../../ui/Layout";
import { NoHands } from "../hands/HandsPage";
import { SourcePicker, useSource } from "../hands/SourcePicker";
import { STAT_GROUPS, StatLines } from "../stats/StatLines";
import { ProfileBadge, StatCells, StatHeads, type Column } from "./columns";

const TAGS: Record<PlayerTag, { label: string; icon: LucideIcon; tone: "pos" | "neg" | "info" }> = {
  facile: { label: "Facile", icon: Smile, tone: "pos" },
  dangereux: { label: "Dangereux", icon: Frown, tone: "neg" },
  "a-observer": { label: "À observer", icon: Eye, tone: "info" },
};

/** Les adversaires de la table d'entraînement changent de style à chaque partie : pas de fiche pour eux. */
const TRACKED: readonly Source[] = ["reelles", "exemple"];
const PAGE = 50;
const SHOWN: readonly Column[] = ["vpip", "pfr", "af"];
type Sort = "mains" | "recent" | "nom";

function List({ query }: { query: URLSearchParams }) {
  const source = useSource(query, TRACKED);
  const players = useLibrary((state) => state.players);
  const [search, setSearch] = useState("");
  const [count, setCount] = useState(PAGE);
  const tag = query.get("etiquette") as PlayerTag | null;
  const profile = query.get("profil") as ProfileId | null;
  const sort = (query.get("tri") ?? "mains") as Sort;

  const all = useMemo(
    () => [...players.values()].filter((player) => sourceOf(player.room) === source).map((player) => ({ player, counters: countersOf(player), profile: profileOf(countersOf(player)).id })),
    [players, source],
  );
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    const kept = all.filter(
      (item) =>
        (!tag || item.player.tag === tag) &&
        (!profile || item.profile === profile) &&
        (!words || item.player.name.toLowerCase().includes(words) || item.player.note.toLowerCase().includes(words)),
    );
    if (sort === "nom") return kept.sort((a, b) => a.player.name.localeCompare(b.player.name, "fr"));
    if (sort === "recent") return kept.sort((a, b) => b.player.lastSeen.localeCompare(a.player.lastSeen));
    return kept.sort((a, b) => b.player.hands - a.player.hands);
  }, [all, search, tag, profile, sort]);
  const present = [...new Set(all.map((item) => item.profile))];

  return (
    <>
      <SourcePicker value={source} among={TRACKED} />
      <div className="filters">
        <TextField label="Chercher" type="search" value={search} placeholder="Pseudo ou note" onChange={setSearch} />
        <SelectField
          label="Profil"
          value={profile ?? ""}
          options={[{ value: "", label: "Tous" }, ...(Object.keys(PROFILES) as ProfileId[]).filter((id) => present.includes(id)).map((id) => ({ value: id, label: PROFILES[id].label }))]}
          onChange={(value) => setQuery({ profil: value })}
        />
        <SelectField
          label="Étiquette"
          value={tag ?? ""}
          options={[{ value: "", label: "Toutes" }, ...(Object.keys(TAGS) as PlayerTag[]).map((id) => ({ value: id, label: TAGS[id].label }))]}
          onChange={(value) => setQuery({ etiquette: value })}
        />
        <SelectField
          label="Trier par"
          value={sort}
          options={[
            { value: "mains", label: "Mains jouées" },
            { value: "recent", label: "Vu récemment" },
            { value: "nom", label: "Pseudo" },
          ]}
          onChange={(value) => setQuery({ tri: value === "mains" ? null : value })}
        />
      </div>
      {shown.length === 0 ? (
        <Empty icon={SearchX} title="Aucun adversaire ne correspond">
          Retire un filtre ou change de recherche.
        </Empty>
      ) : (
        <Card flush>
          <div className="table-scroll">
            <table className="table table--dense">
              <thead>
                <tr>
                  <th scope="col" className="table__main">Adversaire</th>
                  <th scope="col" className="only-wide">Profil</th>
                  <th scope="col" className="only-wide">Vu le</th>
                  <th scope="col" className="r">Mains</th>
                  <StatHeads ids={SHOWN} />
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, count).map(({ player, counters, profile: style }) => {
                  const link = `adversaires/${encodeURIComponent(player.key)}`;
                  const label = player.tag ? TAGS[player.tag] : null;
                  return (
                    <tr key={player.key} className="clickable" onClick={() => navigate(link)}>
                      <td>
                        <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                          <a className="strong" href={href(link)} onClick={(event) => event.stopPropagation()}>
                            {player.name}
                          </a>
                          {label && (
                            <Badge tone={label.tone} icon={label.icon}>
                              {label.label}
                            </Badge>
                          )}
                        </span>
                        {player.note && <div className="tiny muted clip">{player.note}</div>}
                        <div className="only-narrow">
                          <ProfileBadge id={style} />
                        </div>
                      </td>
                      <td className="only-wide">
                        <ProfileBadge id={style} />
                      </td>
                      <td className="small only-wide">{date(player.lastSeen)}</td>
                      <td className="r">{fmt(player.hands, 0)}</td>
                      <StatCells ids={SHOWN} counters={counters} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {shown.length > count && (
        <div className="center">
          <Button onClick={() => setCount((value) => value + PAGE * 2)}>Afficher plus ({fmt(shown.length - count, 0)} restants)</Button>
        </div>
      )}
      <p className="small muted">En gris : trop peu de mains pour s'y fier. Les statistiques ne comptent que les mains que tu as jouées toi-même, jamais des mains achetées ou partagées.</p>
    </>
  );
}

function Sheet({ player }: { player: PlayerRecord }) {
  const rows = useLibrary((state) => state.rows);
  const counters = useMemo(() => countersOf(player), [player]);
  const mine = useMemo(() => sumCounters(rows.filter((row) => sourceOf(row.room) === sourceOf(player.room)).map((row) => row.counters)), [rows, player.room]);
  const profile = profileOf(counters);
  const exploits = exploitsFor(counters);
  const [note, setNote] = useState(player.note);
  const game = useMemo(() => {
    const same = rows.filter((row) => row.room === player.room);
    return same.filter((row) => row.format === "cash").length * 2 >= same.length ? ("cash" as const) : ("mtt" as const);
  }, [rows, player.room]);

  return (
    <>
      {player.hands < 100 && (
        <Alert tone="warn" title={`Seulement ${plural(player.hands, "main")}`}>
          En dessous de 100 mains, un joueur solide peut passer pour un maniaque par simple hasard. Garde ces chiffres comme une impression, pas comme une certitude.
        </Alert>
      )}
      <div className="split">
        <Card title={profile.id === "inconnu" ? "Profil encore inconnu" : profile.label}>
          <p className="soft">{profile.description}</p>
          <h3 className="strong">Comment jouer contre {player.name}</h3>
          <ul className="bullets">
            {profile.advice.map((advice) => (
              <li key={advice}>{advice}</li>
            ))}
          </ul>
          {exploits.length > 0 && (
            <>
              <h3 className="strong">Ce que montrent ses chiffres</h3>
              <ul className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
                {exploits.map((exploit) => (
                  <li key={exploit.finding}>
                    <span className="strong">{exploit.finding}</span> <span className="tiny muted">({plural(exploit.sample, "cas", "cas")})</span>
                    <br />
                    <span className="soft">{exploit.action}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <Card title="Tes repères">
          <div className="row" role="group" aria-label="Étiquette">
            {(Object.keys(TAGS) as PlayerTag[]).map((id) => {
              const { label, icon: Icon } = TAGS[id];
              return (
                <button key={id} type="button" className="chip" aria-pressed={player.tag === id} onClick={() => void updatePlayer(player.key, { tag: player.tag === id ? null : id })}>
                  <Icon size={15} aria-hidden /> {label}
                </button>
              );
            })}
          </div>
          <Field label="Note">
            {(id) => (
              <textarea
                id={id}
                className="input"
                rows={4}
                value={note}
                placeholder="Ce que tu as vu : taille de ses mises, mains montrées…"
                onChange={(event) => setNote(event.target.value)}
                onBlur={() => note !== player.note && void updatePlayer(player.key, { note })}
              />
            )}
          </Field>
          <p className="small muted">Pour relire une main avec son vrai profil, ouvre-la et active « Utiliser leurs vraies statistiques ».</p>
        </Card>
      </div>
      {STAT_GROUPS.map((group) => (
        <Card key={group.title} title={group.title} flush>
          <StatLines counters={counters} compare={mine} game={game} ids={group.ids} judge={false} />
        </Card>
      ))}
    </>
  );
}

export default function OpponentsPage({ route }: PageRoute) {
  const players = useLibrary((state) => state.players);
  const key = route.segments[1];
  if (key) {
    const player = players.get(key);
    return (
      <Page
        title={player?.name ?? "Adversaire inconnu"}
        lead={player && `${ROOM_LABEL[player.room]}, ${plural(player.hands, "main jouée ensemble", "mains jouées ensemble")}, vu le ${date(player.lastSeen)}.`}
        back={{ to: "adversaires", label: "Adversaires" }}
        actions={
          player && (
            <LinkButton icon={Layers} to={`mains?vue=toutes&joueur=${encodeURIComponent(key)}`}>
              Voir les coups disputés
            </LinkButton>
          )
        }
      >
        {player ? (
          <Sheet key={key} player={player} />
        ) : (
          <Empty icon={SearchX} title="Cet adversaire n'est plus suivi">
            Les mains jouées avec lui ont peut-être été supprimées.
          </Empty>
        )}
      </Page>
    );
  }
  return (
    <Page title="Adversaires" lead="Le style de chaque joueur rencontré, et comment jouer contre lui.">
      {players.size === 0 ? (
        <NoHands icon={Users} title="Pas encore d'adversaire">
          Les fiches se remplissent toutes seules à chaque import de tes vraies parties. La table d'entraînement n'en crée pas : ses joueurs changent de style à chaque fois.
        </NoHands>
      ) : (
        <List query={route.query} />
      )}
    </Page>
  );
}
