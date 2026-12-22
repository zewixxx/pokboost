import { useMemo, useState } from "react";
import { DoorOpen, Layers } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { describeScore, evaluate } from "../../core/evaluator";
import { STREET_LABEL } from "../../core/hand/types";
import { BOT_STYLES } from "../../core/table/bots";
import { heroPlace, levelOf, MODES } from "../../core/table/session";
import { updateSettings, useSettings } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { Confirm } from "../../ui/Dialog";
import { Switch } from "../../ui/Fields";
import { bb, fmt, gainTone, pct, plural, rank, share, signedBb } from "../../ui/format";
import { Card, Stat } from "../../ui/Layout";
import { actionBadge } from "../../ui/poker/labels";
import { QualityMark } from "../../ui/poker/QualityMark";
import { useHeat } from "../../ui/motion";
import { potHeat, TableScene, type SeatView } from "../../ui/poker/TableScene";
import { Term } from "../../ui/Popover";
import { ActionBar } from "./ActionBar";
import { game, leaveGame, lineup, startGame, type GameView } from "./game";
import { Lobby } from "./Lobby";
import { useTableSounds } from "./useTableSounds";

function seatsOf(view: GameView, showStyles: boolean): SeatView[] {
  const { live, seats } = view.dealt;
  const { hand, state } = live;
  const count = hand.players.length;
  const revealed = view.over && live.showdown;
  return Array.from({ length: count }, (_, k) => {
    const i = (hand.hero + k) % count;
    const player = hand.players[i];
    const hero = i === hand.hero;
    const action = view.last[i];
    const won = view.over && hand.collected[i] > 0.005;
    const style = view.session.seats[seats[i]].style;
    return {
      name: player.name,
      position: player.position,
      stack: view.over ? player.stack + hand.net[i] : state.stacks[i],
      bet: live.finished ? 0 : state.bets[i],
      cards: hero ? live.holes[i] : state.folded[i] ? null : revealed ? live.holes[i] : "dos",
      folded: state.folded[i],
      active: !live.finished && live.toAct === i,
      dealer: i === hand.button,
      ...(won ? { badge: { label: `Gagne ${bb(hand.collected[i])}`, tone: "win" as const } } : action ? { badge: actionBadge(action.type, action.to, action.allIn) } : {}),
      ...(showStyles && style ? { tag: BOT_STYLES[style].label } : {}),
    };
  });
}

/** Ce que montre l'abattage : la main gagnante en toutes lettres. */
function winnerText(view: GameView): string | null {
  const { live } = view.dealt;
  if (!view.over || !live.showdown) return null;
  const best = live.hand.collected.reduce((top, amount, i) => (amount > live.hand.collected[top] ? i : top), 0);
  return describeScore(evaluate([...live.holes[best], ...live.hand.board]));
}

function OddsCard({ view }: { view: GameView }) {
  const { odds } = view;
  return (
    <Card tight title="Repères">
      {!odds ? (
        <p className="small muted">Les cotes s'affichent quand c'est à toi de jouer.</p>
      ) : (
        <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
          <div className="row row--between row--nowrap">
            <span className="small soft">
              <Term word="équité">Équité</Term> estimée
            </span>
            <strong className="num">{odds.equity === null ? <span className="spinner" aria-label="Calcul" /> : share(odds.equity)}</strong>
          </div>
          <div className="row row--between row--nowrap">
            <span className="small soft">
              <Term word="cotes du pot">Équité nécessaire</Term>
            </span>
            <strong className="num">{odds.needed > 0 ? share(odds.needed) : "Rien à payer"}</strong>
          </div>
          {odds.equity !== null && odds.needed > 0 && (
            <p className="small muted">
              {odds.equity >= odds.needed ? "Payer est rentable avant même de compter la suite du coup." : "Sans gain supplémentaire aux rues suivantes, payer coûte."} Pot à {fmt(odds.ratio)} contre 1.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

function CoachCard({ view }: { view: GameView }) {
  return (
    <Card tight title="Coach">
      {view.reviews.length === 0 ? (
        <p className="small muted">{view.reviewing ? "Analyse de ta décision…" : "Joue : ton premier choix sera commenté ici."}</p>
      ) : (
        <ol className="coach">
          {view.reviews.map((review) => (
            <li key={review.actionIndex}>
              <div className="row row--between">
                <span className="small strong">{STREET_LABEL[review.street]}</span>
                <QualityMark quality={review.quality} />
              </div>
              <p className="small soft">
                {review.headline}
                {review.evLoss > 0.05 && <span className="num"> ({signedBb(-review.evLoss)})</span>}.
              </p>
              {(review.quality === "erreur" || review.quality === "grosse-erreur") && <p className="small muted">{review.detail}</p>}
            </li>
          ))}
        </ol>
      )}
      {view.reviewing && view.reviews.length > 0 && <p className="tiny muted">Analyse en cours…</p>}
    </Card>
  );
}

/** Fin de tournoi : place, gain relatif et suite. */
function Finished({ view }: { view: GameView }) {
  const { session } = view;
  const spec = MODES[session.mode];
  const place = heroPlace(session) ?? spec.players;
  const prize = spec.payouts[place - 1] ?? 0;
  return (
    <Card title={place === 1 ? "Tu gagnes le tournoi" : `Tu termines ${rank(place)} sur ${spec.players}`}>
      <p className="soft">
        {prize > 0 ? `Place payée : ${pct(prize * 100)} du total des prix.` : "Pas de prix cette fois."} {plural(session.handNumber, "main jouée", "mains jouées")}.
      </p>
      <div className="row">
        <Button variant="primary" onClick={() => startGame(session.mode, lineup.get())}>
          Rejouer ce format
        </Button>
        <LinkButton to={`mains?session=${encodeURIComponent(session.id)}`} icon={Layers}>
          Revoir mes mains
        </LinkButton>
        <Button variant="ghost" onClick={leaveGame}>
          Changer de format
        </Button>
      </div>
    </Card>
  );
}

function Table({ view }: { view: GameView }) {
  const settings = useSettings();
  const [leaving, setLeaving] = useState(false);
  const [styles, setStyles] = useState(false);
  const { session, dealt, played } = view;
  const spec = MODES[session.mode];
  const { live } = dealt;
  const level = levelOf(session);
  const seats = useMemo(() => seatsOf(view, styles), [view, styles]);
  const net = played.reduce((sum, hand) => sum + hand.net, 0);
  const text = winnerText(view);
  const tournament = spec.payouts.length > 0;
  // La pièce chauffe avec le pot.
  useHeat(0.12 + potHeat(live.state.pot) * 0.88);
  useTableSounds(view);

  return (
    <Page
      width="wide"
      title={spec.short}
      actions={
        <>
          <span className="small muted num">
            Main {fmt(session.handNumber + (view.over ? 0 : 1), 0)}
            {tournament && ` · niveau ${level.index + 1}, blindes ${fmt(level.bigBlind / 2, 0)}/${fmt(level.bigBlind, 0)}`}
          </span>
          <Button size="sm" icon={DoorOpen} onClick={() => (session.handNumber > 0 ? setLeaving(true) : leaveGame())}>
            Quitter la table
          </Button>
        </>
      }
    >
      <div className="game">
        <div className="game__table">
          <TableScene
            seats={seats}
            board={live.hand.board.slice(0, view.shown)}
            pot={live.state.pot}
            message={text && <span className="scene__caption">{text}</span>}
          />
          {session.finished && view.over ? <Finished view={view} /> : <ActionBar view={view} />}
        </div>
        <aside className="game__side">
          {settings.showOdds && <OddsCard view={view} />}
          {settings.coach && <CoachCard view={view} />}
          <div className="stats" style={{ "--min": "110px" } as React.CSSProperties}>
            <Stat label={tournament ? "Joueurs" : "Résultat"} value={tournament ? `${session.seats.filter((seat) => seat.stack > 0).length} / ${spec.players}` : signedBb(net)} tone={tournament ? undefined : gainTone(net)} />
            <Stat label="Mains" value={fmt(played.length, 0)} />
          </div>
          <Card tight>
            <Switch label="Coach" checked={settings.coach} onChange={(coach) => updateSettings({ coach })} />
            <Switch label="Cotes et équité" checked={settings.showOdds} onChange={(showOdds) => updateSettings({ showOdds })} />
            <Switch label="Style des adversaires" checked={styles} onChange={setStyles} />
            <Switch label="Sons" checked={settings.sounds} onChange={(sounds) => updateSettings({ sounds })} />
          </Card>
        </aside>
      </div>
      {leaving && (
        <Confirm title="Quitter la table ?" confirm="Quitter" onClose={() => setLeaving(false)} onConfirm={leaveGame}>
          <p>
            La partie s'arrête ici. {tournament ? "Ta place ne sera pas comptée." : `Résultat : ${signedBb(net)} sur ${plural(played.length, "main")}.`} Tes mains restent dans « Mes mains ».
          </p>
          <p className="small">Pour faire une pause et revenir, change simplement d'écran : la partie t'attend.</p>
        </Confirm>
      )}
    </Page>
  );
}

export default function PlayPage(_: PageRoute) {
  const view = useStore(game);
  return view ? <Table view={view} /> : <Lobby />;
}
