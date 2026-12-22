(function () {
  var theme = "systeme";
  try {
    theme = (JSON.parse(localStorage.getItem("pokboost:reglages") || localStorage.getItem("projet-pok:reglages")) || {}).theme || theme;
  } catch (error) {
    // Stockage refusé ou réglages illisibles : on suit l'appareil.
  }
  var light = theme === "clair" || (theme === "systeme" && matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
})();
