/* StylePeek Inert Ad Surrogate (satisfies script.onload without loading ads/trackers) */
(function () {
  try {
    window.canRunAds = true;
    window.isAdBlockActive = false;
    window.adBlockEnabled = false;
    if (!Array.isArray(window.adsbygoogle)) {
      window.adsbygoogle = [];
      window.adsbygoogle.loaded = true;
      window.adsbygoogle.push = function () { return 0; };
    }
  } catch (e) {}
})();
