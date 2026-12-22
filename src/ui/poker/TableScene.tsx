import type { CSSProperties, ReactNode } from "react";
import type { Card } from "../../core/cards";
import { cx } from "../cx";
import { bb, fmt } from "../format";
import { useSize } from "../useSize";
import { CardBack, PlayingCard } from "./Cards";

export type BadgeTone = "fold" | "check" | "call" | "bet" | "raise" | "allin" | "win";

export interface SeatView {
  name: string;
  position: string;
  stack: number;
  /** Jetons posés devant le joueur sur la rue en cours. */
  bet: number;
  /** Cartes visibles, « dos » si elles sont cachées, `null` si le joueur n'en a plus. */
  cards: readonly Card[] | "dos" | null;
  folded: boolean;
  active?: boolean;
  badge?: { label: string; tone: BadgeTone };
  dealer?: boolean;
  bounty?: string;
  /** Petite étiquette sous le nom (profil de l'adversaire). */
  tag?: string;
}

interface TableSceneProps {
  /** Le premier siège est celui du bas (le héros) ; les suivants tournent dans le sens des aiguilles d'une montre. */
  seats: readonly SeatView[];
  board: readonly Card[];
  pot: number;
  caption?: string;
  /** Contenu sous le board (résultat, message). */
  message?: ReactNode;
  showBoard?: boolean;
  onSeat?: (index: number) => void;
}

/** Nombre d'unités de dessin dans la largeur : moins il y en a, plus les éléments sont gros. */
const LANDSCAPE = { ratio: 1.82, units: 100, rx: 42, ry: 39, bend: 0.78 };
const PORTRAIT = { ratio: 0.82, units: 60, rx: 38, ry: 42, bend: 0.62 };

/** Point d'un siège en % de la scène. L'exposant « bend » écarte les sièges vers les coins. */
function seatPoint(index: number, count: number, shape: typeof LANDSCAPE): [number, number] {
  const angle = Math.PI / 2 + (index / count) * 2 * Math.PI;
  const push = (value: number) => Math.sign(value) * Math.abs(value) ** shape.bend;
  let top = 50 + shape.ry * push(Math.sin(angle));
  if (shape === LANDSCAPE) {
    // À mi-hauteur, un peu plus bas : ses cartes laissent de la place à celles du voisin du dessus.
    if (Math.abs(top - 50) < 5) top = 53;
  } else {
    // À mi-hauteur, sur le côté, un siège toucherait le board : il remonte au-dessus.
    if (Math.abs(top - 50) < 5) top = 39;
    // À neuf, les sièges des côtés se rapprochent du milieu pour laisser la place aux mises et aux cartes des voisins.
    else if (count >= 9 && Math.abs(Math.cos(angle)) > 0.8) top = 50 + (top - 50) * 0.83;
  }
  return [50 + shape.rx * push(Math.cos(angle)), top];
}

/**
 * Place de la mise, en unités, par rapport au centre du siège : devant le joueur, au-delà de ses cartes.
 * Sur un petit écran, cartes et textes gardent une taille minimale en pixels : les écarts en tiennent compte (`unit` = pixels par unité).
 */
function betOffset(left: number, top: number, hero: boolean, shape: typeof LANDSCAPE, unit: number): { x: number; y: number } {
  const atLeast = (units: number, pixels: number) => (unit > 0 ? Math.max(units, pixels / unit) : units);
  if (shape === LANDSCAPE) {
    // Le héros et le joueur d'en face posent la mise à côté de leurs cartes, pour laisser le centre au board.
    if (hero) return { x: 14, y: -7 };
    if (Math.abs(left - 50) < 10) return { x: -14, y: 7 };
    const rise = ((47 - top) / 100) * (shape.units / shape.ratio) * 0.42;
    const toCenter = 50 - left;
    // Sur le côté : vers le centre, au-delà de l'étiquette du joueur.
    if (Math.abs(47 - top) <= 15) return { x: Math.sign(toCenter) * atLeast(Math.abs(toCenter) * 0.38, 88), y: rise };
    // Dans les coins : en biais vers le centre, au-delà de l'étiquette.
    if (Math.abs(47 - top) <= 27) return { x: toCenter * 0.38, y: Math.sign(rise) * atLeast(Math.abs(rise), 49) };
    // Rangées du haut et du bas : presque droit devant, au-delà des cartes, pour ne pas toucher le board.
    return { x: toCenter * (top < 47 ? 0.1 : 0.25), y: Math.sign(rise) * atLeast(Math.max(Math.abs(rise), 7.9), 49) };
  }
  // En hauteur, la place manque sur les côtés : la mise passe au-dessus ou au-dessous du siège, cartes comprises,
  // et celle du héros monte au-dessus de ses cartes pour ne pas toucher ses voisins.
  if (hero) return { x: 0, y: -atLeast(13, 71) };
  // Demi-hauteur d'un siège avec ses cartes, plus une demi-pile de jetons.
  const clear = atLeast(8.7, 47);
  // Vers le centre, mais peu quand la mise tombe à hauteur du board.
  const reach = top < 32 ? 5 : top > 80 ? 3.5 : 1.5;
  return { x: Math.max(-reach, Math.min(reach, (50 - left) * 0.25)), y: top > 58 ? -clear : clear };
}

const initials = (name: string) => (name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2) || "?").toUpperCase();

/** Du givre à la braise, sans les verts ni les violets : les teintes de l'application. */
const HUES = [186, 198, 210, 224, 238, 348, 4, 16, 28, 40] as const;

/** Teinte stable par joueur. */
function hue(name: string): number {
  let hash = 7;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return HUES[hash % HUES.length];
}

/** Chaleur du pot : 0 pour les blindes, 1 à partir d'une centaine de blindes. Chaque doublement chauffe autant. */
export const potHeat = (pot: number): number => (pot > 2 ? Math.min(1, Math.log(pot / 2) / Math.log(50)) : 0);

const chipCount = (amount: number) => (amount < 3 ? 1 : amount < 15 ? 2 : 3);
const chipTone = (amount: number) => (amount < 3 ? "cold" : amount < 10 ? "mild" : amount < 30 ? "warm" : "hot");

/** Jetons et montant. Une mise montre un seul jeton, de la couleur de son ordre de grandeur ; le pot en empile jusqu'à trois. */
export function Chips({ amount, quiet, stack }: { amount: number; quiet?: boolean; stack?: boolean }) {
  return (
    <span className={cx("chips", `chips--${chipTone(amount)}`)}>
      <span className="chips__stack" aria-hidden>
        {Array.from({ length: stack ? chipCount(amount) : 1 }, (_, i) => (
          <span key={i} className="chips__chip" />
        ))}
      </span>
      {!quiet && <span className="chips__amount num">{fmt(amount, 1)}<span className="unit"> bb</span></span>}
    </span>
  );
}

function Seat({ seat, index, count, shape, unit, onSeat }: { seat: SeatView; index: number; count: number; shape: typeof LANDSCAPE; unit: number; onSeat?: (index: number) => void }) {
  const [left, top] = seatPoint(index, count, shape);
  const hero = index === 0;
  const bet = betOffset(left, top, hero, shape, unit);
  const width = unit * shape.units;
  // Le montant est déjà sur les jetons : l'étiquette ne garde que l'action (« Relance »).
  const badge = seat.badge && seat.bet > 0.005 ? seat.badge.label.replace(/\s.*$/, "") : seat.badge?.label;
  const description = [seat.name, seat.position, bb(seat.stack), seat.folded ? "couché" : seat.active ? "doit jouer" : "", seat.badge?.label ?? ""].filter(Boolean).join(", ");
  const pod = (
    <>
      <span className="seat__avatar" style={{ "--hue": hue(seat.name) } as CSSProperties} aria-hidden>
        {initials(seat.name)}
      </span>
      <span className="seat__text">
        <span className="seat__name">
          <span className="truncate">{seat.name}</span>
          {seat.position && <span className="seat__position">{seat.position}</span>}
        </span>
        <span className="seat__stack num">
          {seat.stack <= 0.005 && !seat.folded ? (
            "Tapis"
          ) : (
            <>
              {fmt(seat.stack, 1)}
              <span className="unit"> bb</span>
            </>
          )}
          {seat.bounty && <span className="seat__bounty">{seat.bounty}</span>}
        </span>
        {seat.tag && <span className="seat__tag">{seat.tag}</span>}
      </span>
    </>
  );
  return (
    <div
      className={cx("seat", hero && "seat--hero", seat.folded && "seat--folded", seat.active && "seat--active", seat.badge?.tone === "win" && "seat--win", top < 32 && "seat--top", left < 45 && "seat--left")}
      style={{ left: `${left}%`, top: `${top}%`, "--bx": bet.x, "--by": bet.y, "--room-l": `${(left / 100) * width}px`, "--room-r": `${((100 - left) / 100) * width}px` } as CSSProperties}
    >
      {seat.cards && (
        <span className={cx("seat__cards", seat.cards !== "dos" && "seat__cards--open")}>
          {seat.cards === "dos" ? (
            <>
              <CardBack size="sm" />
              <CardBack size="sm" />
            </>
          ) : (
            seat.cards.map((card) => <PlayingCard key={card} card={card} size={hero ? "lg" : "md"} />)
          )}
        </span>
      )}
      {onSeat && !hero ? (
        <button type="button" className="seat__pod" aria-label={description} onClick={() => onSeat(index)}>
          {pod}
        </button>
      ) : (
        <div className="seat__pod" role="group" aria-label={description}>
          {pod}
        </div>
      )}
      {seat.dealer && (
        <span className="seat__dealer" role="img" aria-label="Donneur">
          D
        </span>
      )}
      {seat.badge && (
        <span key={seat.badge.label} className={`seat__badge seat__badge--${seat.badge.tone}`}>
          {badge}
        </span>
      )}
      {seat.bet > 0.005 && (
        <span className="seat__bet" key={`mise-${seat.bet}`}>
          <Chips amount={seat.bet} />
        </span>
      )}
    </div>
  );
}

/** Table de poker vue de dessus. Tout est dessiné dans une unité proportionnelle à sa largeur. */
export function TableScene({ seats, board, pot, caption, message, showBoard = true, onSeat }: TableSceneProps) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const shape = width > 0 && width < 520 ? PORTRAIT : LANDSCAPE;
  const sceneWidth = height > 0 ? Math.min(width, height * shape.ratio) : width;
  const unit = sceneWidth / shape.units;
  return (
    <div className={cx("scene", shape === PORTRAIT && "scene--portrait")} ref={ref}>
      <div className="scene__box" style={{ width: sceneWidth, height: sceneWidth / shape.ratio, "--u": `${unit}px`, "--heat": potHeat(pot), visibility: sceneWidth ? "visible" : "hidden" } as CSSProperties}>
        <div className="felt" aria-hidden>
          <span className="felt__mark" />
          <span className="felt__glow" />
          <span className="felt__rim" />
        </div>
        <div className="scene__center">
          {caption && <span className="scene__caption">{caption}</span>}
          {pot > 0.005 && (
            <span className="pot" role="status" aria-label={`Pot : ${bb(pot)}`}>
              <Chips amount={pot} quiet stack />
              <span className="pot__label">Pot</span> <strong className="num">{bb(pot)}</strong>
            </span>
          )}
          {showBoard && (
            <span className="scene__board" role="group" aria-label={board.length ? "Cartes communes" : "Pas encore de carte commune"}>
              {Array.from({ length: 5 }, (_, i) =>
                board[i] !== undefined ? (
                  <span key={board[i]} className="scene__deal" style={{ animationDelay: `${Math.max(0, i - 2) * 60}ms` }}>
                    <PlayingCard card={board[i]} size="lg" />
                  </span>
                ) : (
                  <span key={`vide-${i}`} className="pcard pcard--slot pcard--lg" aria-hidden />
                ),
              )}
            </span>
          )}
          {message}
        </div>
        {seats.map((seat, i) => (
          <Seat key={`${seat.name}-${i}`} seat={seat} index={i} count={seats.length} shape={shape} unit={unit} onSeat={onSeat} />
        ))}
      </div>
    </div>
  );
}
