/** Enregistre sur l'appareil un fichier produit par l'application. */
export function download(name: string, content: BlobPart, type = "text/plain;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Tableau lisible par Excel et LibreOffice en français : point-virgule et marque d'encodage. */
export function toCsv(head: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const cell = (value: string | number) => {
    const text = typeof value === "number" ? String(Math.round(value * 100) / 100).replace(".", ",") : value;
    // Une cellule qui commence par = + - @ serait exécutée comme une formule : on la neutralise.
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `﻿${[head, ...rows].map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}
