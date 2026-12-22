import { setQuery } from "../../app/router";
import { SOURCE_LABEL, SOURCES, useSources, type Source } from "../../data/scope";
import { Segmented } from "../../ui/Fields";

/** Choix des mains à compter. Invisible tant qu'il n'y a qu'une seule sorte de mains. */
export function SourcePicker({ value, among = SOURCES }: { value: Source; among?: readonly Source[] }) {
  const { counts, preferred } = useSources(among);
  const available = among.filter((source) => counts[source] > 0);
  if (available.length < 2) return null;
  return (
    <Segmented
      label="Mains à afficher"
      value={value}
      options={available.map((source) => ({ value: source, label: SOURCE_LABEL[source] }))}
      onChange={(source) => setQuery({ source: source === preferred ? null : source })}
    />
  );
}

/** Source demandée par l'adresse, si elle contient des mains ; sinon la plus utile. */
export function useSource(query: URLSearchParams, among: readonly Source[] = SOURCES): Source {
  const { counts, preferred } = useSources(among);
  const wanted = query.get("source") as Source | null;
  return wanted && among.includes(wanted) && counts[wanted] > 0 ? wanted : preferred;
}
