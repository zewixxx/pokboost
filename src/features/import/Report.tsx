/** Compte rendu d'un import : ce qui est entré, ce qui a été écarté, pourquoi, et quoi faire. */
import { useMemo } from "react";
import { href } from "../../app/router";
import { isReadError, type ImportIssue } from "../../core/parsers";
import type { ImportRecord } from "../../data/library";
import { fmt, plural } from "../../ui/format";
import { Alert, Badge, Stat } from "../../ui/Layout";

interface IssueGroup {
  message: string;
  hint: string;
  error: boolean;
  items: ImportIssue[];
}

function group(issues: readonly ImportIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  for (const issue of issues) {
    const key = `${issue.message}|${issue.hint}`;
    const known = groups.get(key);
    if (known) known.items.push(issue);
    else groups.set(key, { message: issue.message, hint: issue.hint, error: isReadError(issue), items: [issue] });
  }
  return [...groups.values()].sort((a, b) => Number(b.error) - Number(a.error) || b.items.length - a.items.length);
}

const SAMPLES = 8;

export function Report({ record }: { record: ImportRecord }) {
  const groups = useMemo(() => group(record.issues), [record.issues]);
  const refused = record.rejected + (record.errors ?? 0);
  return (
    <div className="stack">
      <div className="stats">
        <Stat label="Ajoutées" value={fmt(record.hands, 0)} tone={record.hands ? "pos" : undefined} note={record.results ? `et ${plural(record.results, "résultat de tournoi", "résultats de tournois")}` : undefined} />
        <Stat label="Déjà connues" value={fmt(record.duplicates, 0)} note="Jamais comptées deux fois" />
        <Stat label="Écartées" value={fmt(record.rejected, 0)} note="Autre variante, observées ou coupées" />
        <Stat label="En erreur" value={fmt(record.errors ?? 0, 0)} tone={record.errors ? "neg" : undefined} note="Impossibles à lire" />
      </div>
      {groups.length > 0 && (
        <ul className="issues">
          {groups.map((item) => (
            <li key={item.message + item.hint} className="issues__item">
              <div className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                <Badge tone={item.error ? "neg" : "neutral"}>{item.error ? "Erreur" : "Écartée"}</Badge>
                <strong>{item.message}</strong>
                <span className="small muted num">×{fmt(item.items.length, 0)}</span>
              </div>
              <p className="small soft">{item.hint}</p>
              {item.items.some((issue) => issue.handId || issue.excerpt || issue.file) && (
                <details className="details">
                  <summary>Où exactement ?</summary>
                  <ul className="excerpts">
                    {item.items.slice(0, SAMPLES).map((issue, i) => (
                      <li key={i}>
                        {(issue.handId || issue.file) && <span className="tiny muted">{[issue.file, issue.handId && `main ${issue.handId}`].filter(Boolean).join(", ")}</span>}
                        {issue.excerpt && <code className="mono tiny">{issue.excerpt}</code>}
                      </li>
                    ))}
                  </ul>
                  {item.items.length > SAMPLES && <p className="tiny muted">et {fmt(item.items.length - SAMPLES, 0)} autres.</p>}
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {refused > record.issues.length && <p className="small muted">La liste s'arrête aux {fmt(record.issues.length, 0)} premiers cas.</p>}
      {record.gaps.length > 0 && (
        <Alert tone="warn" title={`${plural(record.gaps.length, "main")} au pot inexact`}>
          Les mises et les gains ne tombent pas juste, sans doute à cause d'une ligne inhabituelle. Elles sont gardées, et signalées dans <a className="link" href={href("reglages/diagnostic")}>Réglages → Diagnostic</a>.
        </Alert>
      )}
    </div>
  );
}
