import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { href } from "../../app/router";
import { parseCards } from "../../core/cards";
import { POSITION_LABEL } from "../../core/hand/positions";
import { STREET_LABEL } from "../../core/hand/types";
import type { HandRow } from "../../core/stats/rows";
import { useLibrary } from "../../data/library";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { bb, fmt, shortDate, signedBb, time } from "../../ui/format";
import { CardRow } from "../../ui/poker/Cards";
import { QualityMark } from "../../ui/poker/QualityMark";
import { setHandList } from "./filters";

const PAGE = 60;

/** Liste de mains : une ligne par main, lisible sur mobile comme sur grand écran. */
export function HandList({ rows, showDate = true }: { rows: readonly HandRow[]; showDate?: boolean }) {
  const [count, setCount] = useState(PAGE);
  const { decisions, marks } = useLibrary();
  useEffect(() => {
    setCount(PAGE);
    setHandList(rows.map((row) => row.id));
  }, [rows]);
  return (
    <>
      <ul className="hands">
        {rows.slice(0, count).map((row) => {
          const record = decisions.get(row.id);
          const mark = marks.get(row.id);
          return (
            <li key={row.id}>
              <a className="hand" href={href(`mains/${encodeURIComponent(row.id)}`)}>
                <span className="hand__cards">{row.cards ? <CardRow cards={parseCards(row.cards)} size="sm" /> : <span className="muted small">Cartes inconnues</span>}</span>
                <span className="hand__place">
                  <span className="strong small" title={POSITION_LABEL[row.position]}>
                    {row.position}
                  </span>
                  <span className="tiny muted num">{bb(row.stack, 0)}</span>
                </span>
                <span className="hand__board">
                  {row.board ? <CardRow cards={parseCards(row.board)} size="xs" /> : <span className="small muted">{STREET_LABEL[row.lastStreet]}</span>}
                </span>
                <span className="hand__pot small muted num">Pot {bb(row.pot, row.pot < 20 ? 1 : 0)}</span>
                <span className="hand__verdict">
                  {mark && <Star size={15} fill={mark.starred ? "var(--accent)" : "none"} color="var(--accent)" aria-label={mark.starred ? "Marquée" : "Annotée"} />}
                  {record && record.worst !== "non-evalue" && <QualityMark quality={record.worst} />}
                  {record && record.evLoss >= 0.1 && <span className="tiny muted num">{signedBb(-record.evLoss)}</span>}
                </span>
                <span className={cx("hand__net num strong", row.net > 0.005 && "pos", row.net < -0.005 && "neg")}>{signedBb(row.net)}</span>
                <span className="hand__date tiny muted num">
                  {showDate && `${shortDate(row.playedAt)} `}
                  {time(row.playedAt)}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {rows.length > count && (
        <div className="center">
          <Button onClick={() => setCount((value) => value + PAGE * 2)}>Afficher plus ({fmt(rows.length - count, 0)} restantes)</Button>
        </div>
      )}
    </>
  );
}
