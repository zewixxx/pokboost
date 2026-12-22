import { useEffect, useMemo, useState } from "react";
import { Check, NotebookPen, Pause, Pencil, Play, Square, Trash2 } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { mentalInsights, minutesOf } from "../../core/mental/insights";
import { journal, newId, useJournal, type Grade, type JournalEntry } from "../../data/personal";
import { Button, LinkButton } from "../../ui/Button";
import { Confirm, Dialog } from "../../ui/Dialog";
import { Field, Segmented, TextField } from "../../ui/Fields";
import { duration, longDate, plural, share, time } from "../../ui/format";
import { Alert, Badge, Card, Empty, Stat } from "../../ui/Layout";
import { Term } from "../../ui/Popover";

const ENERGY = ["Épuisé", "Fatigué", "Correct", "En forme", "Au top"];
const GRADES: Record<Grade, { label: string; text: string; tone: "pos" | "info" | "warn" }> = {
  A: { label: "A", text: "Mon meilleur jeu : concentré, chaque décision pesée.", tone: "pos" },
  B: { label: "B", text: "Correct, avec quelques moments d'automatisme.", tone: "info" },
  C: { label: "C", text: "Loin de mon niveau : précipité, distrait ou énervé.", tone: "warn" },
};
const TILT = ["Aucun", "Léger", "Net", "Perte de contrôle"];
const TRIGGERS = ["Gros coup perdu", "Envie de me refaire", "Adversaire agaçant", "Fatigue", "Ennui", "Distraction", "Trop de tables", "Euphorie"];
const GOALS = ["Réfléchir dix secondes avant chaque gros pot", "Ne pas payer sans avoir compté les cotes", "Marquer trois mains à revoir", "Passer mes mains faibles hors de position"];
const STOPS = ["Trois caves perdues", "Deux heures de jeu", "Deuxième signe de tilt"];
const PAGE = 10;

/** Rafraîchit l'affichage toutes les `seconds` secondes. */
function useNow(seconds: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return now;
}

const update = (id: string, changes: Partial<JournalEntry>) => journal.set((all) => all.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)));

function Chips({ label, options, isOn, onPick }: { label: string; options: readonly string[]; isOn: (option: string) => boolean; onPick: (option: string) => void }) {
  return (
    <div className="row" role="group" aria-label={label} style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
      {options.map((option) => (
        <button key={option} type="button" className="chip" aria-pressed={isOn(option)} onClick={() => onPick(option)}>
          {option}
        </button>
      ))}
    </div>
  );
}

function Start() {
  const [goal, setGoal] = useState("");
  const [energy, setEnergy] = useState(4);
  const [stopLoss, setStopLoss] = useState(STOPS[0]);
  const start = () =>
    journal.set((all) => [...all, { id: newId(), startedAt: new Date().toISOString(), endedAt: null, goal: goal.trim(), energy, stopLoss: stopLoss.trim(), grade: null, tilt: 0, triggers: [], lesson: "" }]);
  return (
    <Card title="Avant de jouer" note="Une minute pour décider à froid de ce que tu feras à chaud.">
      <TextField label="Objectif de la session" value={goal} onChange={setGoal} maxLength={140} placeholder="Une seule chose à réussir, quel que soit le résultat" />
      <Chips label="Idées d'objectifs" options={GOALS} isOn={(option) => option === goal} onPick={setGoal} />
      <div className="picker__line">
        <span className="picker__title">Ton énergie</span>
        <Segmented label="Énergie" value={String(energy)} options={ENERGY.map((label, i) => ({ value: String(i + 1), label }))} onChange={(value) => setEnergy(Number(value))} />
      </div>
      <TextField label="Je m'arrête quand" value={stopLoss} onChange={setStopLoss} maxLength={140} />
      <Chips label="Idées de limites" options={STOPS} isOn={(option) => option === stopLoss} onPick={setStopLoss} />
      {energy <= 2 && (
        <Alert tone="warn" title="Pas en état de bien jouer ?" action={<LinkButton size="sm" to="entrainement">M'entraîner plutôt</LinkButton>}>
          Les sessions jouées fatigué sont presque toujours les plus chères. Vingt minutes d'exercices feront davantage pour toi ce soir.
        </Alert>
      )}
      <div>
        <Button variant="boost" size="lg" icon={Play} onClick={start}>
          Commencer la session
        </Button>
      </div>
    </Card>
  );
}

interface Review {
  grade: Grade | null;
  tilt: number;
  triggers: string[];
  lesson: string;
}

function ReviewFields({ value, onChange }: { value: Review; onChange: (value: Review) => void }) {
  const toggle = (trigger: string) => onChange({ ...value, triggers: value.triggers.includes(trigger) ? value.triggers.filter((item) => item !== trigger) : [...value.triggers, trigger] });
  return (
    <>
      <div className="picker__line">
        <span className="picker__title">Ta qualité de jeu, sans regarder le résultat</span>
        <Segmented label="Note de jeu" value={value.grade ?? ""} options={(Object.keys(GRADES) as Grade[]).map((grade) => ({ value: grade as string, label: GRADES[grade].label }))} onChange={(grade) => onChange({ ...value, grade: grade as Grade })} />
        <p className="small muted">{value.grade ? GRADES[value.grade].text : "A : mon meilleur jeu. B : correct. C : loin de mon niveau."}</p>
      </div>
      <div className="picker__line">
        <span className="picker__title">
          <Term word="tilt">Tilt</Term>
        </span>
        <Segmented label="Tilt" value={String(value.tilt)} options={TILT.map((label, i) => ({ value: String(i), label }))} onChange={(tilt) => onChange({ ...value, tilt: Number(tilt) })} />
      </div>
      {value.tilt > 0 && (
        <div className="picker__line">
          <span className="picker__title">Ce qui l'a déclenché</span>
          <Chips label="Déclencheurs" options={TRIGGERS} isOn={(trigger) => value.triggers.includes(trigger)} onPick={toggle} />
        </div>
      )}
      <Field label="Ce que je retiens">
        {(id) => <textarea id={id} className="input" rows={3} maxLength={600} value={value.lesson} placeholder="Une phrase suffit" onChange={(event) => onChange({ ...value, lesson: event.target.value })} />}
      </Field>
    </>
  );
}

const reviewOf = (entry: JournalEntry): Review => ({ grade: entry.grade, tilt: entry.tilt, triggers: entry.triggers, lesson: entry.lesson });
/** Sans tilt, pas de déclencheur à garder. */
const cleaned = (review: Review): Review => ({ ...review, lesson: review.lesson.trim(), triggers: review.tilt === 0 ? [] : review.triggers });

/** Deux minutes loin de l'écran, avec un rythme de respiration pour tenir jusqu'au bout. */
function Break({ onClose }: { onClose: () => void }) {
  const [started] = useState(Date.now);
  const now = useNow(1);
  const left = Math.max(0, 120 - Math.floor((now - started) / 1000));
  const breath = Math.floor((now - started) / 1000) % 10;
  return (
    <Dialog title="Pause de deux minutes" onClose={onClose}>
      <div className="stack center">
        <p className="breath num" role="timer">
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </p>
        <p className="soft">{left === 0 ? "C'est bon. Reprends seulement si tu en as vraiment envie." : breath < 4 ? "Inspire…" : "Expire lentement…"}</p>
        <p className="small muted">Lève-toi, regarde au loin. La prochaine main attendra.</p>
        <div>
          <Button variant={left === 0 ? "primary" : "secondary"} onClick={onClose}>
            {left === 0 ? "Reprendre" : "Arrêter la pause"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Current({ entry }: { entry: JournalEntry }) {
  const now = useNow(30);
  const [ending, setEnding] = useState(false);
  const [resting, setResting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [review, setReview] = useState<Review>(reviewOf(entry));
  const elapsed = Math.max(0, (now - Date.parse(entry.startedAt)) / 60_000);
  const finish = () => update(entry.id, { ...cleaned(review), endedAt: new Date().toISOString() });

  return (
    <Card title={ending ? "Comment ça s'est passé ?" : "Session en cours"} note={`Commencée à ${time(entry.startedAt)}, il y a ${duration(elapsed)}.`} action={!ending && <Badge tone="pos">En jeu</Badge>}>
      {ending ? (
        <>
          <ReviewFields value={review} onChange={setReview} />
          <div className="row">
            <Button variant="primary" icon={Check} disabled={review.grade === null} onClick={finish}>
              Enregistrer
            </Button>
            <Button variant="ghost" onClick={() => setEnding(false)}>
              Je continue à jouer
            </Button>
          </div>
        </>
      ) : (
        <>
          <dl className="facts">
            <div>
              <dt>Objectif</dt>
              <dd>{entry.goal || "Aucun"}</dd>
            </div>
            <div>
              <dt>Je m'arrête quand</dt>
              <dd>{entry.stopLoss || "Aucune limite écrite"}</dd>
            </div>
          </dl>
          {elapsed >= 120 && <Alert tone="warn">Plus de deux heures de jeu : fais une vraie pause, ou arrête-toi là.</Alert>}
          <div className="row">
            <Button variant="primary" icon={Square} onClick={() => setEnding(true)}>
              Terminer la session
            </Button>
            <Button icon={Pause} onClick={() => setResting(true)}>
              Pause de 2 minutes
            </Button>
            <Button variant="ghost" onClick={() => setLeaving(true)}>
              Annuler
            </Button>
          </div>
        </>
      )}
      {resting && <Break onClose={() => setResting(false)} />}
      {leaving && (
        <Confirm title="Annuler cette session ?" confirm="Annuler la session" onClose={() => setLeaving(false)} onConfirm={() => journal.set((all) => all.filter((item) => item.id !== entry.id))}>
          <p>Elle ne sera pas gardée dans le journal.</p>
        </Confirm>
      )}
    </Card>
  );
}

function Entry({ entry, onEdit, onRemove }: { entry: JournalEntry; onEdit: () => void; onRemove: () => void }) {
  const grade = entry.grade && GRADES[entry.grade];
  return (
    <li className="entry">
      <div className="row row--between">
        <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
          {grade && (
            <Badge tone={grade.tone} title={grade.text}>
              Jeu {grade.label}
            </Badge>
          )}
          <strong>{longDate(entry.startedAt)}</strong>
          <span className="small muted">
            {time(entry.startedAt)}, {duration(minutesOf(entry))}
          </span>
        </span>
        <span className="nowrap">
          <Button size="sm" variant="ghost" icon={Pencil} aria-label="Modifier" onClick={onEdit} />
          <Button size="sm" variant="ghost" icon={Trash2} aria-label="Supprimer" onClick={onRemove} />
        </span>
      </div>
      {entry.lesson && <p>{entry.lesson}</p>}
      <p className="small muted">
        {[`Énergie : ${ENERGY[entry.energy - 1]?.toLowerCase() ?? "inconnue"}`, `tilt : ${TILT[entry.tilt].toLowerCase()}`, ...(entry.triggers.length ? [entry.triggers.join(", ").toLowerCase()] : []), ...(entry.goal ? [`objectif : ${entry.goal}`] : [])].join(" · ")}
      </p>
    </li>
  );
}

export default function JournalPage(_: PageRoute) {
  const entries = useJournal();
  const current = entries.find((entry) => entry.endedAt === null);
  const past = useMemo(() => entries.filter((entry) => entry.endedAt !== null).sort((a, b) => b.startedAt.localeCompare(a.startedAt)), [entries]);
  const insights = useMemo(() => mentalInsights([...past].reverse()), [past]);
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<{ entry: JournalEntry; review: Review } | null>(null);
  const [removing, setRemoving] = useState<JournalEntry | null>(null);

  return (
    <Page title="Journal" lead="Ton état compte autant que ta technique. Trois minutes par session suffisent pour repérer ce qui te coûte cher.">
      <div className="split">
        <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
          {current ? <Current key={current.id} entry={current} /> : <Start />}
          {past.length === 0 ? (
            <Empty icon={NotebookPen} title="Aucune session notée">
              Après une dizaine de sessions, le journal te dira quand tu joues bien, et ce qui te fait dérailler.
            </Empty>
          ) : (
            <Card title="Tes sessions" flush>
              <ul className="entries">
                {past.slice(0, shown).map((entry) => (
                  <Entry key={entry.id} entry={entry} onEdit={() => setEditing({ entry, review: reviewOf(entry) })} onRemove={() => setRemoving(entry)} />
                ))}
              </ul>
              {past.length > shown && (
                <div className="card__pad center">
                  <Button size="sm" onClick={() => setShown(shown + 30)}>
                    Voir plus
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>
        <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
          {insights.sessions > 0 && (
            <Card title="Ce que dit ton journal">
              {insights.sessions >= 3 && (
                <div className="stats">
                  <Stat label="Meilleur jeu" value={share(insights.best)} note={plural(insights.sessions, "session")} />
                  <Stat label="Tilt net" value={share(insights.tilted)} note="des sessions" />
                </div>
              )}
              {insights.findings.length ? (
                <ul className="bullets">
                  {insights.findings.map((finding) => (
                    <li key={finding}>{finding}</li>
                  ))}
                </ul>
              ) : (
                <p className="small muted">{plural(insights.sessions, "session notée", "sessions notées")} : pas encore assez pour en tirer une conclusion honnête. Continue.</p>
              )}
              {insights.triggers.length > 0 && (
                <p className="small soft">
                  Déclencheurs : {insights.triggers.slice(0, 4).map((trigger) => `${trigger.name.toLowerCase()} (${trigger.count})`).join(", ")}.
                </p>
              )}
            </Card>
          )}
          <Card title="Au premier signe de tilt">
            <ol className="bullets">
              <li>Deux minutes debout, loin de l'écran.</li>
              <li>Marque la main qui t'a énervé : tu la reverras demain, à froid.</li>
              <li>Au deuxième signe, la session est finie, quel que soit le résultat.</li>
            </ol>
            <div className="row">
              <LinkButton size="sm" to="cours/tilt">
                Cours : couper le tilt
              </LinkButton>
              <LinkButton size="sm" to="cours/routine">
                Cours : sa routine
              </LinkButton>
            </div>
          </Card>
        </div>
      </div>
      {editing && (
        <Dialog
          title={`Session du ${longDate(editing.entry.startedAt)}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button onClick={() => setEditing(null)}>Annuler</Button>
              <Button
                variant="primary"
                onClick={() => {
                  update(editing.entry.id, cleaned(editing.review));
                  setEditing(null);
                }}
              >
                Enregistrer
              </Button>
            </>
          }
        >
          <div className="stack">
            <ReviewFields value={editing.review} onChange={(review) => setEditing({ ...editing, review })} />
          </div>
        </Dialog>
      )}
      {removing && (
        <Confirm title="Supprimer cette session du journal ?" confirm="Supprimer" onClose={() => setRemoving(null)} onConfirm={() => journal.set((all) => all.filter((item) => item.id !== removing.id))}>
          <p>Session du {longDate(removing.startedAt)}.</p>
        </Confirm>
      )}
    </Page>
  );
}
