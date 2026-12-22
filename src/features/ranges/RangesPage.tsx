import { useMemo, useState } from "react";
import { Brush, Copy, Pencil, Plus, Scale, Target, Trash2 } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { setQuery } from "../../app/router";
import { CLASS_COMBOS, CLASS_NAME } from "../../core/combos";
import { CHARTS, playedFraction, playedRange, strategyOf, type ChartSpec } from "../../core/preflop/charts";
import { comboToClass, formatClassRange, parseRange, rangeFraction } from "../../core/range";
import { chartOptions, describeChart, ACTION_LABEL } from "../../core/training/preflop";
import { newId, savedRanges, useSavedRanges, useTraining, type SavedRange } from "../../data/personal";
import { useSettings } from "../../data/settings";
import { Button, LinkButton } from "../../ui/Button";
import { Confirm } from "../../ui/Dialog";
import { TextField } from "../../ui/Fields";
import { pct, plural, share } from "../../ui/format";
import { Alert, Card, Empty, Stat } from "../../ui/Layout";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { RangeEditor, RangeLibrary } from "../../ui/poker/RangeEditor";
import { ACTION_COLOR, RangeGrid, ShareBar } from "../../ui/poker/RangeGrid";
import { toast } from "../../ui/toast";
import { openEquity } from "../solver/request";
import { ChartPicker } from "./ChartPicker";

const TABS = [
  { to: "ranges", label: "Tableaux" },
  { to: "ranges/perso", label: "Mes ranges" },
];

const copy = (text: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast("Notation copiée."),
    () => toast("Copie refusée par le navigateur.", "neg"),
  );

function save(range: Omit<SavedRange, "id" | "at"> & { id?: string }): string {
  const id = range.id ?? newId();
  savedRanges.set((all) => [{ id, name: range.name, notation: range.notation, at: new Date().toISOString() }, ...all.filter((item) => item.id !== id)]);
  return id;
}

function Charts({ query }: { query: URLSearchParams }) {
  const { game } = useSettings();
  const memory = useTraining();
  const wanted = query.get("tableau");
  const chart = CHARTS.find((item) => item.id === wanted) ?? CHARTS.find((item) => item.game === game && item.hero === 2)!;
  const [selected, setSelected] = useState<number | null>(null);
  const choose = (next: ChartSpec) => setQuery({ tableau: next.id });
  const topic = memory.topics[chart.id];
  const strategy = strategyOf(chart);

  return (
    <div className="split">
      <Card title={describeChart(chart)}>
        <ChartGrid chart={chart} label={describeChart(chart)} selected={selected} onSelect={setSelected} />
        {selected === null ? (
          <p className="small muted">Touche une main pour voir ce qu'il faut en faire.</p>
        ) : (
          <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties} aria-live="polite">
            <strong>
              {CLASS_NAME[selected]} <span className="small muted">({plural(CLASS_COMBOS[selected], "combinaison")})</span>
            </strong>
            <ShareBar items={chartOptions(chart, selected).map((option) => ({ id: option.action, label: ACTION_LABEL[option.action], color: ACTION_COLOR[option.action], part: option.frequency }))} />
          </div>
        )}
        {chart.note && <p className="soft">{chart.note}</p>}
      </Card>
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title="Situation">
          <ChartPicker chart={chart} onChange={choose} />
        </Card>
        <Card title="Retenir ce tableau">
          <div className="stats">
            <Stat label="Mains jouées" value={share(playedFraction(chart))} />
            <Stat label="Ta réussite" value={topic?.seen ? share(topic.good / topic.seen) : "—"} note={topic?.seen ? plural(topic.seen, "question") : "Pas encore travaillé"} />
          </div>
          <div className="row">
            <LinkButton variant="primary" icon={Target} to={`entrainement/preflop?tableau=${chart.id}`}>
              M'entraîner dessus
            </LinkButton>
            <LinkButton icon={Brush} to={`entrainement/repeindre?tableau=${chart.id}`}>
              Le repeindre de mémoire
            </LinkButton>
          </div>
        </Card>
        <Card title="Notation" tight>
          {(["allin", "raise", "call", "limp"] as const).map((action) => {
            const range = strategy[action];
            if (!range) return null;
            const text = formatClassRange(range);
            return (
              <div key={action} className="notation">
                <span className="small strong">{ACTION_LABEL[action]}</span>
                <code className="mono small">{text}</code>
                <Button size="sm" variant="ghost" icon={Copy} aria-label={`Copier la range : ${ACTION_LABEL[action].toLowerCase()}`} onClick={() => copy(text)} />
              </div>
            );
          })}
          <Button
            size="sm"
            icon={Pencil}
            onClick={() => {
              save({ name: describeChart(chart), notation: formatClassRange(playedRange(chart)) });
              toast("Copie ajoutée à tes ranges.");
            }}
          >
            Copier dans mes ranges
          </Button>
        </Card>
        <p className="small muted">
          Tableaux de base simplifiés, inspirés des stratégies d'équilibre : parfaits pour apprendre, à adapter ensuite à ta table. En dessous de 12 bb, utilise l'outil Tapis ou passe.
        </p>
      </div>
    </div>
  );
}

function Personal() {
  const ranges = useSavedRanges();
  const [draft, setDraft] = useState<{ id?: string; name: string; notation: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState<SavedRange | null>(null);
  const valid = useMemo(() => draft && draft.name.trim() !== "" && parseRange(draft.notation).errors.length === 0 && draft.notation.trim() !== "", [draft]);

  if (draft)
    return (
      <Card title={draft.id ? "Modifier la range" : "Nouvelle range"} style={{ maxWidth: 640 }}>
        <TextField label="Nom" value={draft.name} placeholder="Ma défense de blinde contre le bouton" onChange={(name) => setDraft({ ...draft, name })} autoFocus />
        <RangeEditor label="Mains" value={draft.notation} onChange={(notation) => setDraft((previous) => previous && { ...previous, notation })} />
        <div className="row">
          <Button
            variant="primary"
            disabled={!valid}
            onClick={() => {
              save({ ...draft, name: draft.name.trim() });
              setDraft(null);
              toast("Range enregistrée.");
            }}
          >
            Enregistrer
          </Button>
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Annuler
          </Button>
        </div>
      </Card>
    );

  return (
    <>
      <div className="row">
        <Button variant="primary" icon={Plus} onClick={() => setDraft({ name: "", notation: "" })}>
          Nouvelle range
        </Button>
        <Button icon={Copy} onClick={() => setPicking(true)}>
          Partir d'un tableau
        </Button>
      </div>
      {ranges.length === 0 ? (
        <Empty icon={Pencil} title="Aucune range enregistrée">
          Crée les tiennes pour les retrouver dans les outils Équité et Solveur : ta défense de blinde, la range d'un adversaire précis…
        </Empty>
      ) : (
        <div className="grid grid--fill" style={{ "--min": "320px" } as React.CSSProperties}>
          {ranges.map((range) => (
            <SavedCard
              key={range.id}
              range={range}
              onEdit={() => setDraft(range)}
              onRemove={() => setRemoving(range)}
            />
          ))}
        </div>
      )}
      {picking && <RangeLibrary onClose={() => setPicking(false)} onPick={(notation, name) => setDraft({ name, notation })} />}
      {removing && (
        <Confirm
          title={`Supprimer « ${removing.name} » ?`}
          confirm="Supprimer"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            savedRanges.set((all) => all.filter((item) => item.id !== removing.id));
            setRemoving(null);
          }}
        >
          <p>Cette range sera retirée de cet appareil.</p>
        </Confirm>
      )}
    </>
  );
}

function SavedCard({ range, onEdit, onRemove }: { range: SavedRange; onEdit: () => void; onRemove: () => void }) {
  const combos = useMemo(() => parseRange(range.notation).range, [range.notation]);
  const layers = useMemo(() => [{ id: "range", label: "Dans la range", color: ACTION_COLOR.raise, weights: comboToClass(combos) }], [combos]);
  return (
    <Card title={range.name} note={`${pct(rangeFraction(combos) * 100, 1)} des mains`}>
      <RangeGrid label={range.name} layers={layers} />
      <div className="row">
        <Button size="sm" icon={Pencil} onClick={onEdit}>
          Modifier
        </Button>
        <Button size="sm" icon={Scale} onClick={() => openEquity({ board: [], ranges: [range.notation, ""] })}>
          Équité
        </Button>
        <Button size="sm" variant="ghost" icon={Copy} aria-label="Copier la notation" onClick={() => copy(range.notation)} />
        <Button size="sm" variant="ghost" icon={Trash2} aria-label="Supprimer" onClick={onRemove} />
      </div>
    </Card>
  );
}

export default function RangesPage({ route }: PageRoute) {
  const personal = route.segments[1] === "perso";
  const unknown = route.query.get("tableau") && !CHARTS.some((chart) => chart.id === route.query.get("tableau"));
  return (
    <Page
      title="Ranges"
      lead={personal ? "Tes propres ranges, prêtes pour les autres outils." : "Quelles mains jouer, selon ta position et ce qui s'est passé avant toi."}
      tabs={{ items: TABS, current: personal ? TABS[1].to : TABS[0].to }}
    >
      {unknown && <Alert tone="warn">Ce tableau n'existe plus : en voici un autre.</Alert>}
      {personal ? <Personal /> : <Charts query={route.query} />}
    </Page>
  );
}
