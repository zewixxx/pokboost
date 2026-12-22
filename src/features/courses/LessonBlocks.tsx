import { useMemo } from "react";
import { Lightbulb, TriangleAlert } from "lucide-react";
import { parseCards } from "../../core/cards";
import type { Block } from "../../core/courses";
import { CHARTS } from "../../core/preflop/charts";
import { classRange } from "../../core/range";
import { CardRow } from "../../ui/poker/Cards";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { ACTION_COLOR, RangeGrid, RangeLegend } from "../../ui/poker/RangeGrid";
import { RichText } from "../../ui/RichText";

function RangeBlock({ title, notation }: { title: string; notation: string }) {
  const layers = useMemo(() => [{ id: "range", label: "Dans la range", color: ACTION_COLOR.raise, weights: classRange(notation) }], [notation]);
  return (
    <figure className="figure">
      <figcaption>{title}</figcaption>
      <RangeGrid label={title} layers={layers} />
      <RangeLegend layers={layers} rest="Hors range" />
    </figure>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.kind) {
    case "titre":
      return <h2 className="lesson__heading">{block.text}</h2>;
    case "texte":
      return (
        <p>
          <RichText text={block.text} />
        </p>
      );
    case "liste": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List className={block.ordered ? "lesson__list lesson__list--ordered" : "lesson__list"}>
          {block.items.map((item) => (
            <li key={item}>
              <RichText text={item} />
            </li>
          ))}
        </List>
      );
    }
    case "astuce":
    case "attention":
      return (
        <div className={block.kind === "astuce" ? "callout" : "callout callout--warn"}>
          {block.kind === "astuce" ? <Lightbulb size={19} aria-hidden /> : <TriangleAlert size={19} aria-hidden />}
          <p>
            <span className="sr-only">{block.kind === "astuce" ? "Astuce : " : "Attention : "}</span>
            <RichText text={block.text} />
          </p>
        </div>
      );
    case "formule":
      return (
        <div className="formula">
          <strong>{block.formula}</strong>
          <span>{block.example}</span>
        </div>
      );
    case "tableau":
      return (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                {block.head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, i) => (
                    <td key={i} className={i ? "num" : "strong"}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "cartes":
      return (
        <figure className="figure">
          <div className="showcase">
            {block.hand && (
              <div>
                <span className="small muted">Toi</span>
                <CardRow cards={parseCards(block.hand)} label="Ta main" />
              </div>
            )}
            {block.board && (
              <div>
                <span className="small muted">Board</span>
                <CardRow cards={parseCards(block.board)} label="Board" />
              </div>
            )}
            {block.versus && (
              <div>
                <span className="small muted">Adversaire</span>
                <CardRow cards={parseCards(block.versus)} label="Main adverse" />
              </div>
            )}
          </div>
          <figcaption>{block.caption}</figcaption>
        </figure>
      );
    case "range":
      return <RangeBlock title={block.title} notation={block.notation} />;
    case "preflop": {
      const chart = CHARTS.find((item) => item.id === block.chart);
      return chart ? (
        <figure className="figure">
          <figcaption>{block.title}</figcaption>
          <ChartGrid chart={chart} label={block.title} />
        </figure>
      ) : null;
    }
  }
}

export function LessonBlocks({ blocks }: { blocks: readonly Block[] }) {
  return (
    <>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} />
      ))}
    </>
  );
}
