import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Copy, Pause, Play, RefreshCw, SearchX, Star, Trash2 } from "lucide-react";
import { Page } from "../../app/Page";
import { navigate } from "../../app/router";
import { VILLAIN_PROFILES, type VillainProfile } from "../../core/analysis/model";
import { isMistake, type HandAnalysis } from "../../core/analysis/types";
import { cardsLabel } from "../../core/cards";
import { POSITION_LABEL } from "../../core/hand/positions";
import { buildFrames } from "../../core/hand/state";
import { FORMAT_LABEL, ROOM_LABEL, STREET_LABEL, STREETS, type Hand } from "../../core/hand/types";
import { knownProfiles, reviewHand } from "../../data/analyst";
import { deleteHands } from "../../data/importer";
import { handById, library, setHandNote, toggleStar, useLibrary } from "../../data/library";
import { useSettings } from "../../data/settings";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Confirm } from "../../ui/Dialog";
import { Field, SelectField, Switch } from "../../ui/Fields";
import { dateTime, signedBb } from "../../ui/format";
import { Alert, Card, Empty } from "../../ui/Layout";
import { QualityMark } from "../../ui/poker/QualityMark";
import { TableScene } from "../../ui/poker/TableScene";
import { toast } from "../../ui/toast";
import { useKeys } from "../../ui/useKeys";
import { DecisionPanel } from "./DecisionPanel";
import { handList } from "./filters";
import { actionText, handToText, seatsAt } from "./replay";
import { Rivals } from "./Rivals";

/** Temps d'affichage de chaque étape en lecture automatique. */
const STEP = 900;

const sessionLink = (hand: Hand) => `mains?session=${encodeURIComponent(hand.sessionId)}`;

/** Mains voisines, dans l'ordre de la liste d'où l'on vient, sinon dans celui de la session. */
function useNeighbours(hand: Hand): { previous?: string; next?: string } {
  return useMemo(() => {
    const list = handList();
    const order = list.includes(hand.id)
      ? list
      : library
          .get()
          .rows.filter((row) => row.sessionId === hand.sessionId)
          .map((row) => row.id);
    const at = order.indexOf(hand.id);
    return at < 0 ? {} : { previous: order[at - 1], next: order[at + 1] };
  }, [hand]);
}

function Notes({ id }: { id: string }) {
  const saved = useLibrary((state) => state.marks.get(id)?.note) ?? "";
  const [text, setText] = useState(saved);
  return (
    <Card tight>
      <Field label="Tes notes sur cette main">
        {(field) => (
          <textarea
            id={field}
            className="input"
            rows={3}
            value={text}
            placeholder="Ce que tu as compris, ce que tu feras la prochaine fois…"
            onChange={(event) => setText(event.target.value)}
            onBlur={() => text !== saved && void setHandNote(id, text)}
          />
        )}
      </Field>
    </Card>
  );
}

interface AnalysisContext {
  profile: VillainProfile;
  adapt: boolean;
}

/** Relancer l'analyse en supposant d'autres adversaires. */
function ContextForm({ hand, value, busy, onChange }: { hand: Hand; value: AnalysisContext; busy: boolean; onChange: (next: AnalysisContext) => void }) {
  const known = useMemo(() => knownProfiles(hand).filter(Boolean).length, [hand]);
  return (
    <details className="details">
      <summary>Relancer avec d'autres adversaires</summary>
      <div className="stack">
        <SelectField
          label="Style supposé des adversaires"
          value={value.profile}
          options={(Object.keys(VILLAIN_PROFILES) as VillainProfile[]).map((id) => ({ value: id, label: VILLAIN_PROFILES[id].label }))}
          hint={VILLAIN_PROFILES[value.profile].description}
          onChange={(profile) => onChange({ ...value, profile })}
        />
        <Switch
          label="Utiliser leurs vraies statistiques"
          hint={
            known
              ? `${known} adversaire${known > 1 ? "s" : ""} de cette main ${known > 1 ? "ont" : "a"} un profil fiable.`
              : "Aucun adversaire de cette main n'a encore assez de mains pour un profil fiable."
          }
          checked={value.adapt}
          onChange={(adapt) => onChange({ ...value, adapt })}
        />
        {busy && (
          <span className="row small muted" role="status">
            <span className="spinner" aria-hidden /> Nouveau calcul…
          </span>
        )}
      </div>
    </details>
  );
}

function Review({ hand }: { hand: Hand }) {
  const settings = useSettings();
  const starred = useLibrary((state) => state.marks.get(hand.id)?.starred) ?? false;
  const { previous, next } = useNeighbours(hand);
  const frames = useMemo(() => buildFrames(hand), [hand]);
  const frameOf = useMemo(() => new Map(frames.map((frame, i) => [frame.actionIndex, i])), [frames]);
  const lastFrame = frames.length - 1;
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [context, setContext] = useState<AnalysisContext>({ profile: settings.profile, adapt: false });
  const [analysis, setAnalysis] = useState<HandAnalysis | null | undefined>(undefined);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const moved = useRef(false);

  const go = useCallback(
    (to: number) => {
      moved.current = true;
      setPlaying(false);
      setCursor(Math.max(0, Math.min(lastFrame, to)));
    },
    [lastFrame],
  );

  useEffect(() => {
    let active = true;
    setBusy(true);
    setFailed(false);
    reviewHand(hand, context)
      .then((result) => {
        if (!active) return;
        setAnalysis(result);
        // Première ouverture : on se place juste avant l'erreur la plus chère.
        const worst = result?.decisions.filter((review) => isMistake(review.quality)).sort((a, b) => b.evLoss - a.evLoss)[0];
        if (worst && !moved.current) setCursor(Math.max(0, (frameOf.get(worst.actionIndex) ?? 1) - 1));
      })
      .catch(() => active && setFailed(true))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [hand, context, frameOf]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (cursor + 1 >= lastFrame) setPlaying(false);
      setCursor(Math.min(lastFrame, cursor + 1));
    }, STEP);
    return () => clearTimeout(timer);
  }, [playing, cursor, lastFrame]);

  const decisions = analysis?.decisions ?? [];
  // Décision commentée : celle qui vient, ou la dernière quand le coup est joué.
  const current = decisions.find((review) => (frameOf.get(review.actionIndex) ?? 0) > cursor) ?? decisions[decisions.length - 1];
  const open = (id?: string) => {
    if (id) navigate(`mains/${encodeURIComponent(id)}`, { replace: true });
  };
  const play = () => {
    moved.current = true;
    if (cursor >= lastFrame) setCursor(0);
    setPlaying(!playing);
  };
  const copy = () =>
    navigator.clipboard.writeText(handToText(hand)).then(
      () => toast("Main copiée, sans les pseudos."),
      () => toast("Copie refusée par le navigateur.", "neg"),
    );
  useKeys({
    ArrowRight: () => go(cursor + 1),
    ArrowLeft: () => go(cursor - 1),
    Home: () => go(0),
    End: () => go(lastFrame),
    " ": play,
    n: () => open(next),
    p: () => open(previous),
    m: () => void toggleStar(hand.id),
  });

  const hero = hand.players[hand.hero];
  const frame = frames[cursor];
  const net = hand.net[hand.hero];
  const hidden = hand.players.some((player, i) => i !== hand.hero && player.cards);

  return (
    <Page
      width="wide"
      title={`${cardsLabel(hero.cards!)}, ${POSITION_LABEL[hero.position].toLowerCase()}`}
      back={{ to: sessionLink(hand), label: hand.sessionName }}
      actions={
        <>
          <strong className={cx("num", net > 0.005 && "pos", net < -0.005 && "neg")}>{signedBb(net)}</strong>
          <Button size="sm" icon={Star} aria-pressed={starred} onClick={() => void toggleStar(hand.id)}>
            {starred ? "Marquée" : "Marquer"}
          </Button>
          <Button size="sm" icon={Copy} aria-label="Copier la main" onClick={() => void copy()}>
            <span className="only-wide">Copier</span>
          </Button>
          <span className="row row--nowrap">
            <Button size="sm" icon={ChevronLeft} aria-label="Main précédente (P)" disabled={!previous} onClick={() => open(previous)} />
            <Button size="sm" icon={ChevronRight} aria-label="Main suivante (N)" disabled={!next} onClick={() => open(next)} />
          </span>
        </>
      }
    >
      <div className="review">
        <div className="review__main">
          <TableScene
            seats={seatsAt(hand, frames, cursor, reveal)}
            board={frame.state.board}
            pot={frame.state.pot}
            caption={`${FORMAT_LABEL[hand.format]}${hand.level ? `, niveau ${hand.level}` : ""}`}
          />
          <div className="player">
            <Button variant="ghost" icon={ChevronFirst} aria-label="Début" onClick={() => go(0)} disabled={cursor === 0} />
            <Button variant="ghost" icon={ChevronLeft} aria-label="Étape précédente" onClick={() => go(cursor - 1)} disabled={cursor === 0} />
            <Button variant="primary" icon={playing ? Pause : Play} aria-label={playing ? "Pause" : "Lire"} onClick={play} />
            <Button variant="ghost" icon={ChevronRight} aria-label="Étape suivante" onClick={() => go(cursor + 1)} disabled={cursor >= lastFrame} />
            <Button variant="ghost" icon={ChevronLast} aria-label="Fin" onClick={() => go(lastFrame)} disabled={cursor >= lastFrame} />
          </div>
          <Card
            tight
            title="Déroulé"
            action={
              hidden && (
                <button type="button" className="chip" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
                  Cartes adverses
                </button>
              )
            }
          >
            <ol className="timeline">
              {STREETS.map((street) => {
                const actions = hand.actions.flatMap((action, index) => (action.street === street ? [{ action, index }] : []));
                if (actions.length === 0) return null;
                return (
                  <li key={street}>
                    <span className="timeline__street">{STREET_LABEL[street]}</span>
                    <span className="timeline__actions">
                      {actions.map(({ action, index }) => {
                        const review = decisions.find((item) => item.actionIndex === index);
                        const mine = action.player === hand.hero;
                        const at = frameOf.get(index) ?? 0;
                        return (
                          <button
                            key={index}
                            type="button"
                            className={cx("timeline__action", mine && "timeline__action--hero", action.type === "fold" && !mine && "timeline__action--fold")}
                            aria-current={frame.actionIndex === index ? "step" : undefined}
                            onClick={() => go(mine ? at - 1 : at)}
                          >
                            <span className="strong">{mine ? "Toi" : hand.players[action.player].position}</span> {actionText(action)}
                            {review && review.quality !== "non-evalue" && <QualityMark quality={review.quality} label={false} />}
                          </button>
                        );
                      })}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        <div className="review__side">
          {failed ? (
            <Alert
              tone="neg"
              title="L'analyse a échoué"
              action={
                <Button size="sm" icon={RefreshCw} onClick={() => setContext({ ...context })}>
                  Réessayer
                </Button>
              }
            >
              La main reste lisible. L'incident est noté dans Réglages → Diagnostic.
            </Alert>
          ) : analysis === undefined ? (
            <Card>
              <div className="loading" role="status">
                <span className="spinner" aria-hidden /> Analyse de la main…
              </div>
            </Card>
          ) : decisions.length === 0 ? (
            <Alert title="Rien à analyser">Tu n'as pris aucune décision dans cette main.</Alert>
          ) : (
            <>
              <div className="picks" role="group" aria-label="Tes décisions">
                {decisions.map((review) => (
                  <button
                    key={review.actionIndex}
                    type="button"
                    className="pick"
                    aria-pressed={review === current}
                    onClick={() => go((frameOf.get(review.actionIndex) ?? 1) - 1)}
                  >
                    {STREET_LABEL[review.street]}
                    <QualityMark quality={review.quality} label={false} />
                  </button>
                ))}
              </div>
              {current && <DecisionPanel hand={hand} review={current} />}
              <Card tight>
                <ContextForm hand={hand} value={context} busy={busy} onChange={setContext} />
              </Card>
            </>
          )}
        </div>

        <div className="review__rest">
          <Rivals hand={hand} />
          <Notes id={hand.id} />
          <div className="row row--between small muted">
            <span>
              {ROOM_LABEL[hand.room]}, {dateTime(hand.playedAt)}
            </span>
            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(true)}>
              Supprimer
            </Button>
          </div>
        </div>
      </div>
      {removing && (
        <Confirm
          title="Supprimer cette main ?"
          confirm="Supprimer"
          onClose={() => setRemoving(false)}
          onConfirm={() => {
            navigate(sessionLink(hand), { replace: true });
            void deleteHands([hand.id]).then(() => toast("Main supprimée."));
          }}
        >
          <p>Elle sort de tes statistiques, avec son analyse et tes notes. Tu pourras la réimporter depuis son fichier d'origine.</p>
        </Confirm>
      )}
    </Page>
  );
}

function Missing({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Page title="Main" back={{ to: "mains", label: "Mes mains" }}>
      <Empty
        icon={SearchX}
        title={title}
        action={
          <LinkButton to="mains" variant="primary">
            Voir mes mains
          </LinkButton>
        }
      >
        {children}
      </Empty>
    </Page>
  );
}

export function HandView({ id }: { id: string }) {
  const [hand, setHand] = useState<Hand | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void handById(id).then((found) => active && setHand(found ?? null));
    return () => {
      active = false;
    };
  }, [id]);
  if (hand === undefined)
    return (
      <div className="loading" role="status">
        <span className="spinner" aria-hidden /> Ouverture…
      </div>
    );
  if (hand === null)
    return (
      <Missing title="Cette main n'est plus ici">
        Elle a été supprimée, ou ce lien vient d'un autre appareil : les mains restent sur l'appareil où elles ont été importées.
      </Missing>
    );
  if (!hand.players[hand.hero]?.cards) return <Missing title="Cartes inconnues">L'historique ne contient pas tes cartes : il n'y a rien à analyser ici.</Missing>;
  return <Review hand={hand} />;
}
