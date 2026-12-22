import { memo } from "react";
import { X } from "lucide-react";
import { cardName, RANKS, rankOf, suitOf, SUITS, type Card } from "../../core/cards";
import { cx } from "../cx";
import { Suit } from "./Suit";

export type CardSize = "xs" | "sm" | "md" | "lg";

export const rankText = (card: Card) => (RANKS[rankOf(card)] === "T" ? "10" : RANKS[rankOf(card)]);

interface PlayingCardProps {
  card: Card;
  size?: CardSize;
  dim?: boolean;
  highlight?: boolean;
}

export const PlayingCard = memo(function PlayingCard({ card, size = "md", dim, highlight }: PlayingCardProps) {
  return (
    <span className={cx("pcard", `pcard--${size}`, `pcard--${SUITS[suitOf(card)]}`, dim && "pcard--dim", highlight && "pcard--lit")} role="img" aria-label={cardName(card)}>
      <span aria-hidden>{rankText(card)}</span>
      <Suit suit={suitOf(card)} />
    </span>
  );
});

export function CardBack({ size = "md" }: { size?: CardSize }) {
  return <span className={cx("pcard", "pcard--back", `pcard--${size}`)} role="img" aria-label="Carte cachée" />;
}

interface CardRowProps {
  cards: readonly Card[];
  size?: CardSize;
  /** Nombre d'emplacements à garder visibles, même vides. */
  slots?: number;
  label?: string;
  highlight?: readonly Card[];
}

export function CardRow({ cards, size = "md", slots = 0, label, highlight }: CardRowProps) {
  return (
    <span className="cards" role={label ? "group" : undefined} aria-label={label}>
      {cards.map((card) => (
        <PlayingCard key={card} card={card} size={size} highlight={highlight?.includes(card)} dim={highlight && !highlight.includes(card)} />
      ))}
      {Array.from({ length: Math.max(0, slots - cards.length) }, (_, i) => (
        <span key={`vide-${i}`} className={cx("pcard", "pcard--slot", `pcard--${size}`)} aria-hidden />
      ))}
    </span>
  );
}

interface CardPickerProps {
  value: readonly Card[];
  onChange: (cards: Card[]) => void;
  max: number;
  /** Cartes déjà prises ailleurs : affichées mais bloquées. */
  dead?: readonly Card[];
  label: string;
}

/** Choix de cartes dans un jeu complet : on clique pour ajouter, on reclique pour retirer. */
export function CardPicker({ value, onChange, max, dead = [], label }: CardPickerProps) {
  const full = value.length >= max;
  return (
    <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
      <div className="row row--between">
        <CardRow cards={value} slots={max} size="sm" label={label} />
        <button type="button" className="chip" onClick={() => onChange([])} disabled={value.length === 0}>
          <X size={14} aria-hidden /> Effacer
        </button>
      </div>
      <div className="deck" role="group" aria-label={`Jeu de cartes : ${label}`}>
        {[...SUITS].flatMap((_, suit) =>
          Array.from({ length: 13 }, (_, i) => {
            const card = (12 - i) * 4 + suit;
            const chosen = value.includes(card);
            const blocked = dead.includes(card) || (full && !chosen && max > 1);
            return (
              <button
                key={card}
                type="button"
                className={cx("deck__card", `pcard--${SUITS[suit]}`)}
                aria-label={cardName(card)}
                aria-pressed={chosen}
                disabled={blocked}
                onClick={() => onChange(chosen ? value.filter((other) => other !== card) : max === 1 ? [card] : [...value, card])}
              >
                {rankText(card)}
                <Suit suit={suit} />
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}
