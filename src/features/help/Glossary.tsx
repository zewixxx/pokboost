import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BookX } from "lucide-react";
import { TextField } from "../../ui/Fields";
import { GLOSSARY, type GlossaryKey } from "../../ui/glossary";
import { Card, Empty } from "../../ui/Layout";
import { cx } from "../../ui/cx";

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const WORDS = (Object.keys(GLOSSARY) as GlossaryKey[]).sort((a, b) => plain(a).localeCompare(plain(b), "fr"));

/** Mots du poker. `focus` : mot visé par un lien, mis en évidence à l'arrivée. */
export function Glossary({ focus }: { focus: string | null }) {
  const [search, setSearch] = useState("");
  const query = plain(useDeferredValue(search).trim());
  const target = useRef<HTMLDivElement>(null);
  const found = useMemo(() => {
    if (!query) return WORDS;
    // Les mots qui commencent par la recherche passent avant ceux qui la citent dans leur définition.
    const rank = (word: GlossaryKey) => (plain(word).startsWith(query) ? 0 : plain(word).includes(query) ? 1 : plain(GLOSSARY[word]).includes(query) ? 2 : 3);
    return WORDS.filter((word) => rank(word) < 3).sort((a, b) => rank(a) - rank(b));
  }, [query]);
  useEffect(() => {
    target.current?.scrollIntoView?.({ block: "center" });
  }, [focus]);
  return (
    <Card title={`${WORDS.length} mots à connaître`} note="Dans l'application, les mots soulignés en pointillés affichent la même définition au survol.">
      <TextField type="search" label="Chercher un mot" placeholder="équité, 3-bet, ICM…" value={search} onChange={setSearch} />
      {found.length === 0 ? (
        <Empty icon={BookX} title="Aucun mot trouvé">
          Essaie un autre terme, ou cherche-le dans les cours avec la recherche générale.
        </Empty>
      ) : (
        <dl className="glossary">
          {found.map((word) => (
            <div key={word} ref={word === focus ? target : undefined} className={cx("glossary__item", word === focus && "glossary__item--focus")}>
              <dt>{word}</dt>
              <dd>{GLOSSARY[word]}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
