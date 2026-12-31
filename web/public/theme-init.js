// Applies the saved theme before first paint (avoids a light/dark flash). Kept external for the CSP.
(function () {
  try {
    var t = localStorage.getItem("theme") || "dark";
    if (t === "system") t = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.classList.toggle("dark", t === "dark");
    document.documentElement.style.colorScheme = t;
  } catch (e) {}
})();
