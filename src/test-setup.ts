import "@testing-library/jest-dom";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";

// jsdom ne sait ni lire un fichier par morceaux, ni le compresser : on prend les versions de Node.
Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile });
