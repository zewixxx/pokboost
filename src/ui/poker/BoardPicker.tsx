import { useState } from "react";
import { Dices, Pencil, X } from "lucide-react";
import { deckWithout, type Card } from "../../core/cards";
import { createRng, randomSeed, shuffle } from "../../core/rng";
import { Button } from "../Button";
import { CardPicker, CardRow } from "./Cards";

interface BoardPickerProps {
  value: readonly Card[];
  onChange: (cards: Card[]) => void;
  dead?: readonly Card[];
  /** Nombres de cartes proposés au tirage au sort. */
  random: readonly { count: 3 | 4 | 5; label: string }[];
}

/** Board : les cartes en grand, le paquet seulement quand on veut les changer. */
export function BoardPicker({ value, onChange, dead = [], random }: BoardPickerProps) {
  const [open, setOpen] = useState(false);
  const deal = (count: number) => onChange(shuffle(createRng(randomSeed()), deckWithout(dead)).slice(0, count));
  return (
    <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
      {!open && (
        <button type="button" className="board-button" onClick={() => setOpen(true)} aria-label="Choisir les cartes du board">
          <CardRow cards={value} slots={5} size="md" label="Board" />
        </button>
      )}
      {open && <CardPicker label="Board" value={value} max={5} dead={dead} onChange={onChange} />}
      <div className="row">
        <Button size="sm" icon={open ? X : Pencil} onClick={() => setOpen(!open)}>
          {open ? "Fermer" : "Choisir les cartes"}
        </Button>
        {random.map(({ count, label }) => (
          <Button key={count} size="sm" icon={Dices} onClick={() => deal(count)}>
            {label}
          </Button>
        ))}
        {value.length > 0 && !open && (
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            Effacer
          </Button>
        )}
      </div>
    </div>
  );
}
