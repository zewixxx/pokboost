import { DIAMONDS, diamondPath, spadePath } from "../../app/mark";

const BOTH = ["left", "right"] as const;
const spade = BOTH.map(spadePath).join("");
const stem = BOTH.map((side) => diamondPath(DIAMONDS[0], side)).join("");
const lobe = (x: number, y: number) => `M${x - 12.4} ${y}a12.4 12.4 0 1 0 24.8 0a12.4 12.4 0 1 0 -24.8 0Z`;

/** Les quatre enseignes, dans l'ordre pique, cœur, carreau, trèfle. Le pique est celui de l'emblème ; le cœur, son reflet. */
const SHAPES = [
  <path d={spade + stem} />,
  <path d={spade} transform="translate(-9.6 65.6) scale(1.3 -1.36)" />,
  <path d="M32 3 52 31 32 61 12 31Z" />,
  <path d={lobe(32, 15.6) + lobe(18.4, 33.4) + lobe(45.6, 33.4) + "M32 24 40.4 47 32 61 23.6 47Z"} />,
] as const;

/** Enseigne d'une carte (0 à 3), de la couleur du texte. */
export const Suit = ({ suit }: { suit: number }) => (
  <svg className="pcard__suit" viewBox="6 0 52 64" aria-hidden>
    {SHAPES[suit]}
  </svg>
);
