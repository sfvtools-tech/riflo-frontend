(() => {
  let preference = "system";
  try {
    const stored = localStorage.getItem("riflo:appearance");
    if (["system", "light", "dark"].includes(stored)) preference = stored;
  } catch {}
  const theme = preference === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : preference;
  document.documentElement.dataset.appearance = preference;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.documentElement.style.backgroundColor = theme === "dark" ? "#171614" : "#F8F6F2";
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#171614" : "#F8F6F2";
})();
