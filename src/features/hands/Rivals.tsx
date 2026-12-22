import { useMemo, useState } from "react";
import { href } from "../../app/router";
import { POSITION_LABEL } from "../../core/hand/positions";
import { rivalsOf } from "../../core/hand/state";
import type { Hand } from "../../core/hand/types";
import { profileOf } from "../../core/stats/profiles";
import { countersOf } from "../../data/analyst";
import { playerKey, useLibrary } from "../../data/library";
import { cx } from "../../ui/cx";
import { fmt } from "../../ui/format";
import { Card } from "../../ui/Layout";
import { ProfileBadge, StatCells, StatHeads, type Column } from "../opponents/columns";

const SHOWN: readonly Column[] = ["vpip", "pfr", "threeBet", "af"];

/** Contre qui tu jouais : le style et les chiffres des adversaires, d'abord ceux qui ont disputé le coup. */
export function Rivals({ hand }: { hand: Hand }) {
  const players = useLibrary((state) => state.players);
  const [all, setAll] = useState(false);
  const table = useMemo(() => {
    const active = rivalsOf(hand);
    return hand.players.flatMap((player, i) => {
      const record = players.get(playerKey(hand.room, player.name));
      return i === hand.hero || !record ? [] : [{ record, counters: countersOf(record), position: player.position, active: active.includes(i) }];
    });
  }, [hand, players]);
  if (table.length === 0) return null;
  const involved = table.filter((row) => row.active);
  const partial = involved.length > 0 && involved.length < table.length;
  return (
    <Card
      title="Adversaires du coup"
      flush
      action={
        partial && (
          <button type="button" className="chip" aria-pressed={all} onClick={() => setAll(!all)}>
            Toute la table
          </button>
        )
      }
    >
      <div className="table-scroll">
        <table className="table table--dense">
          <thead>
            <tr>
              <th scope="col">Joueur</th>
              <StatHeads ids={SHOWN} />
              <th scope="col" className="r">Mains</th>
            </tr>
          </thead>
          <tbody>
            {(partial && !all ? involved : table).map(({ record, counters, position, active }) => (
              <tr key={record.key} className={cx(!active && involved.length > 0 && "table__off")}>
                <td>
                  <span className="rival">
                    <span>
                      <a className="link strong" href={href(`adversaires/${encodeURIComponent(record.key)}`)}>
                        {record.name}
                      </a>{" "}
                      <span className="small muted" title={POSITION_LABEL[position]}>
                        {position}
                      </span>
                    </span>
                    <ProfileBadge id={profileOf(counters).id} />
                  </span>
                </td>
                <StatCells ids={SHOWN} counters={counters} />
                <td className="r">{fmt(record.hands, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
