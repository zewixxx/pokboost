// Vérifie que rien ne se chevauche sur la table : mises, cartes, étiquettes, actions, board.
// Dessine la table de 2 à 9 joueurs, en préflop, après le flop et à l'abattage, à toutes les largeurs utiles
// (téléphone en hauteur ou en largeur, tablette, ordinateur), puis liste chaque recouvrement.
// Lancement : npm run table:verifier   — sortie 0 si tout est propre, 1 sinon.
import { app, BrowserWindow } from "electron";
import { createServer } from "vite";

/** Largeur du conteneur de la table, et hauteur imposée pour le téléphone tenu en largeur. */
const SIZES = [
  { width: 326, label: "téléphone 360 px" },
  { width: 343, label: "téléphone 375 px" },
  { width: 375, label: "téléphone 412 px" },
  { width: 469, label: "grand téléphone" },
  { width: 519, label: "petite tablette" },
  { width: 520, label: "fenêtre étroite, petit portable" },
  { width: 600, label: "ordinateur, relecture" },
  { width: 700, label: "tablette" },
  { width: 1000, label: "grand écran" },
  { width: 800, height: "218px", label: "téléphone en largeur" },
];
const MODES = ["preflop", "flop", "abattage"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// La fenêtre de mesure se dessine même hors de l'écran.
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");

// Pas d'attente au niveau du module : Electron attend la fin du script avant d'être prêt.
app.whenReady().then(main);

/** Mesure les tables d'une étape du coup, dans sa propre fenêtre. */
async function measure(page, mode) {
  // Fenêtre posée hors de l'écran : elle se dessine sans gêner.
  const win = new BrowserWindow({ x: -4000, y: 0, width: 1100, height: 900, show: true, webPreferences: { backgroundThrottling: false } });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  await win.loadURL(page);
  for (let i = 0; i < 300 && !(await js("window.pret === true")); i++) await sleep(100);
  if (!(await js("window.pret === true"))) throw new Error("Le banc d'essai ne s'est pas chargé.");
  await js("document.fonts.ready.then(() => true)");
  const found = [];
  for (const size of SIZES) {
    for (let n = 2; n <= 9; n++) {
      await js(`dessiner(${n}, ${size.width}, "${mode}", ${JSON.stringify(size.height ?? null)})`);
      // Quelques images forcées : la table lit sa propre taille avant de placer les sièges.
      let last = "";
      for (let k = 0; k < 30; k++) {
        await Promise.race([win.webContents.capturePage({ x: 0, y: 0, width: 4, height: 4 }), sleep(1500)]);
        const now = await js("taille()");
        if (now && now === last && k > 2) break;
        last = now;
      }
      found.push(...(await js(`mesurer(${JSON.stringify(`${mode}, ${size.label} (${size.width} px), ${n} joueurs`)})`)));
    }
    process.stderr.write(`${mode} ${size.width} px ✓  `);
  }
  return found;
}

async function main() {
  const server = await createServer({ server: { port: 5199, strictPort: false, hmr: false }, logLevel: "error" });
  await server.listen();
  const page = new URL("scripts/table/verifier.html", server.resolvedUrls.local[0]).href;
  let failed = false;
  try {
    // Les trois étapes en même temps : trois fois moins d'attente.
    const found = (await Promise.all(MODES.map((mode) => measure(page, mode)))).flat();
    process.stderr.write("\n");
    if (found.length) {
      failed = true;
      console.log(found.join("\n"));
      console.log(`\n${found.length} recouvrement${found.length > 1 ? "s" : ""}.`);
    } else console.log(`Aucun recouvrement : ${MODES.length * SIZES.length * 8} tables vérifiées.`);
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    await server.close();
    app.exit(failed ? 1 : 0);
  }
}
