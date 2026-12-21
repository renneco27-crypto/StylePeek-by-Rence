/**
 * StylePeek DevTools Registration
 * Registers StylePeek both:
 * 1. Inside Elements -> Sidebar ("StylePeek") right next to Styles / Computed / Layout
 * 2. As its own DevTools tab ("StylePeek")
 */
try {
  chrome.devtools.panels.elements.createSidebarPane("StylePeek", (sidebar) => {
    sidebar.setPage("devtools-panel.html");
    sidebar.setHeight("100vh");
  });
} catch (e) {
  console.warn("StylePeek sidebar registration error:", e);
}

try {
  chrome.devtools.panels.create("StylePeek", "icons/icon48.png", "devtools-panel.html");
} catch (e) {
  console.warn("StylePeek panel registration error:", e);
}
