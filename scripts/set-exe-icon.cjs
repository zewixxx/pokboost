/**
 * Grave l'icône et le nom de l'application dans l'exécutable Windows.
 * electron-builder ne peut pas le faire ici : l'outil officiel exige des liens
 * symboliques que Windows refuse sans privilège administrateur.
 */
const fs = require("fs");
const path = require("path");
const ResEdit = require("resedit");

/** Windows range les textes par langue ; celle d'Electron est l'anglais des États-Unis, en Unicode. */
const LANGUAGE = { lang: 1033, codepage: 1200 };

function brand(exePath, icoPath, { name, version, author, copyright }) {
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath));
  const res = ResEdit.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  for (const group of groups.length ? groups : [{ id: 1, lang: LANGUAGE.lang }])
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      group.id,
      group.lang,
      iconFile.icons.map((item) => item.data),
    );

  // Sans cela, le gestionnaire des tâches et les propriétés du fichier affichent « Electron ».
  const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  const [major, minor, patch] = version.split(/[.-]/).map(Number);
  info.setFileVersion(major, minor, patch, 0, LANGUAGE.lang);
  info.setProductVersion(major, minor, patch, 0, LANGUAGE.lang);
  info.setStringValues(LANGUAGE, {
    ProductName: name,
    FileDescription: name,
    InternalName: name,
    OriginalFilename: path.basename(exePath),
    CompanyName: author,
    LegalCopyright: copyright,
  });
  info.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  const next = `${exePath}.tmp`;
  fs.writeFileSync(next, Buffer.from(exe.generate()));
  fs.rmSync(exePath, { force: true });
  fs.renameSync(next, exePath);
}

/** Crochet electron-builder, appelé après la construction de l'application. */
module.exports = async function afterPack({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== "win32") return;
  const { productFilename, productName, version, copyright } = packager.appInfo;
  const exe = path.join(appOutDir, `${productFilename}.exe`);
  brand(exe, path.join(__dirname, "..", "build", "icon.ico"), { name: productName, version, author: packager.appInfo.companyName ?? productName, copyright });
  console.log("Icône et nom appliqués :", exe);
};
