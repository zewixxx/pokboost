import { Check, CircleSlash, Minus, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { QUALITY_LABEL, type Quality } from "../../core/analysis/types";
import { cx } from "../cx";

const ICON: Record<Quality, LucideIcon> = { bon: Check, correct: Minus, erreur: TriangleAlert, "grosse-erreur": X, "non-evalue": CircleSlash };

/** Pastille de verdict : forme et couleur, jamais la couleur seule. */
export function QualityMark({ quality, label = true }: { quality: Quality; label?: boolean }) {
  const Icon = ICON[quality];
  return (
    <span className={cx("quality", `quality--${quality}`)} title={QUALITY_LABEL[quality]}>
      <Icon size={13} strokeWidth={2.8} aria-hidden />
      {label ? QUALITY_LABEL[quality] : <span className="sr-only">{QUALITY_LABEL[quality]}</span>}
    </span>
  );
}
