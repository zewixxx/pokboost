import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { registerOffline, watchInstall } from "./data/install";
import { applyAppearance } from "./data/settings";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import "./styles/shell.css";
import "./styles/boost.css";
import "./styles/poker.css";
import "./styles/charts.css";
import "./styles/views.css";

// Thème appliqué avant le premier rendu : pas d'éclair blanc.
applyAppearance();
watchInstall();
registerOffline();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
