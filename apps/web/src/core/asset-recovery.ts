// Runs inline, before anything else on the page. When the stylesheet or a
// script fails to load, the page is unstyled or dead, so reload it - at most
// once a minute, or a browser that can't load the file would loop.
export const ASSET_RECOVERY_SCRIPT = `(function () {
  var KEY = "asset-recovery-at";
  var loaded = false;
  function recover() {
    try {
      var last = Number(sessionStorage.getItem(KEY)) || 0;
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {
      return;
    }
    location.reload();
  }
  addEventListener("error", function (event) {
    var el = event.target;
    if (loaded || !el || !el.tagName) return;
    var url = el.tagName === "SCRIPT" ? el.src : el.rel === "stylesheet" ? el.href : "";
    if (url && url.indexOf(location.origin + "/assets/") === 0) recover();
  }, true);
  addEventListener("DOMContentLoaded", function () {
    var styles = getComputedStyle(document.documentElement);
    if (!styles.getPropertyValue("--background")) recover();
  });
  addEventListener("load", function () { loaded = true; });
})();`;
