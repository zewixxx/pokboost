/** Adresses publiques du projet, lues dans package.json : si le dépôt change de nom, rien d'autre n'est à modifier. */
import { homepage, repository } from "../../package.json";

export const SITE = homepage;
export const REPOSITORY = repository.url.replace(/^git\+|\.git$/g, "");
export const RELEASES = `${REPOSITORY}/releases/latest`;
export const ISSUES = `${REPOSITORY}/issues`;
