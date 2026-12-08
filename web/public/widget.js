/**
 * ZeroLeak website widget: "Chat & Book" + "Get a token" buttons for a business's own site.
 *
 * Connect with ZeroLeak (recommended):
 *   1. Paste once:  <script src="https://<zeroleak-web>/widget.js" async></script>
 *   2. Open your site with ?zeroleak=connect and click "Connect with ZeroLeak". Log in (or
 *      register your business), click Allow, and you're back on your site, connected.
 *   The widget then finds your business by your website's address.
 *
 * Fixed business (older snippets keep working):
 *   <script src="https://<zeroleak-web>/widget.js" data-business="smilecare-dental" async></script>
 *
 * Chat and tokens run on ZeroLeak. To run them inside your own pages, contact the ZeroLeak team.
 */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__zeroleakWidget) return;
  window.__zeroleakWidget = true;

  var scriptEl =
    document.currentScript ||
    document.querySelector('script[src*="widget.js"][data-business]') ||
    document.querySelector('script[src*="widget.js"]');
  if (!scriptEl) return;

  var fixedSlug = (scriptEl.getAttribute("data-business") || "").trim().toLowerCase();

  var widgetOrigin = (scriptEl.getAttribute("data-origin") || "").trim();
  if (!widgetOrigin) {
    try {
      widgetOrigin = new URL(scriptEl.src).origin;
    } catch (_err) {
      widgetOrigin = window.location.origin;
    }
  }
  widgetOrigin = widgetOrigin.replace(/\/+$/, "");

  var position =
    (scriptEl.getAttribute("data-position") || "right").trim().toLowerCase() === "left"
      ? "left"
      : "right";

  var pageParams;
  try {
    pageParams = new URLSearchParams(window.location.search);
  } catch (_err) {
    pageParams = { get: function () { return null; } };
  }
  var zlParam = pageParams.get("zeroleak");

  var GREEN = "#1B4332";
  var FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  function onBody(fn) {
    if (document.body) fn();
    else document.addEventListener("DOMContentLoaded", fn, { once: true });
  }

  function style(el, css) {
    for (var k in css) if (Object.prototype.hasOwnProperty.call(css, k)) el.style[k] = css[k];
    return el;
  }

  function injectStyles() {
    if (document.getElementById("zeroleak-widget-styles") || !document.head) return;
    var styleEl = document.createElement("style");
    styleEl.id = "zeroleak-widget-styles";
    styleEl.textContent =
      "#zeroleak-widget-root button:focus-visible,#zeroleak-widget-root a:focus-visible," +
      "#zeroleak-connect button:focus-visible{outline:2px solid " + GREEN + ";outline-offset:2px}";
    document.head.appendChild(styleEl);
  }

  function pageUrlWithout(param) {
    try {
      var u = new URL(window.location.href);
      u.searchParams.delete(param);
      return u.toString();
    } catch (_err) {
      return window.location.href;
    }
  }

  function toast(text) {
    onBody(function () {
      var t = style(document.createElement("div"), {
        position: "fixed",
        left: "50%",
        top: "20px",
        transform: "translateX(-50%)",
        zIndex: "2147483002",
        background: GREEN,
        color: "#FFFFFF",
        padding: "12px 18px",
        borderRadius: "12px",
        fontFamily: FONT,
        fontSize: "14px",
        boxShadow: "0 10px 25px rgba(0,0,0,.2)",
        maxWidth: "calc(100vw - 32px)"
      });
      t.setAttribute("role", "status");
      t.textContent = text;
      document.body.appendChild(t);
      setTimeout(function () {
        if (t.parentNode) t.parentNode.removeChild(t);
      }, 5000);
    });
  }

  // ------------------------------------------------------------ launcher buttons

  function mountLauncher(info) {
    injectStyles();
    var slug = info.slug;
    var isOpen = false;

    var container = style(document.createElement("div"), {
      position: "fixed",
      bottom: "20px",
      zIndex: "2147483000",
      fontFamily: FONT,
      display: "flex",
      alignItems: "center",
      gap: "8px",
      flexDirection: position === "left" ? "row" : "row-reverse"
    });
    container.id = "zeroleak-widget-root";
    container.style[position] = "20px";

    var frameWrap = style(document.createElement("div"), {
      display: "none",
      position: "fixed",
      borderRadius: "16px",
      overflow: "hidden",
      border: "1px solid #E6DFD5",
      boxShadow: "0 20px 45px rgba(31, 28, 24, 0.16)",
      background: "#FFFFFF",
      zIndex: "2147483001"
    });
    frameWrap.id = "zeroleak-widget-dialog";
    frameWrap.setAttribute("role", "dialog");
    frameWrap.setAttribute("aria-label", (info.businessName || "ZeroLeak") + " booking assistant");
    frameWrap.setAttribute("aria-hidden", "true");
    frameWrap.tabIndex = -1;

    var loader = style(document.createElement("div"), {
      position: "absolute",
      inset: "0",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "#F6F3EE",
      color: "#6B645C",
      fontSize: "13px",
      pointerEvents: "none"
    });
    loader.textContent = "Loading assistant…";
    frameWrap.appendChild(loader);

    var iframe = style(document.createElement("iframe"), {
      position: "relative",
      width: "100%",
      height: "100%",
      border: "0",
      display: "block"
    });
    iframe.title = "ZeroLeak Booking Assistant";
    iframe.setAttribute("loading", "lazy");
    iframe.addEventListener("load", function () {
      loader.style.display = "none";
    });
    frameWrap.appendChild(iframe);

    var button = style(document.createElement("button"), {
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
      height: "48px",
      padding: "0 18px",
      borderRadius: "9999px",
      border: "1px solid #143326",
      background: GREEN,
      color: "#FFFFFF",
      fontSize: "13px",
      fontWeight: "600",
      fontFamily: FONT,
      cursor: "pointer",
      boxShadow: "0 10px 25px rgba(27, 67, 50, 0.25)"
    });
    button.type = "button";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "zeroleak-widget-dialog");

    function renderButtonLabel(open) {
      button.setAttribute("aria-label", open ? "Close booking chat" : "Open booking chat");
      button.innerHTML =
        '<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:#A7F3D0;"></span>' +
        "<span>" + (open ? "Close chat" : "Chat &amp; Book") + "</span>";
    }
    renderButtonLabel(false);

    // "Get a token" opens the business's live token page on ZeroLeak (no login there).
    var tokenLink = null;
    if (info.tokenUrl) {
      tokenLink = style(document.createElement("a"), {
        display: "inline-flex",
        alignItems: "center",
        height: "48px",
        padding: "0 16px",
        borderRadius: "9999px",
        border: "1px solid #D4E2D9",
        background: "#FFFFFF",
        color: GREEN,
        fontSize: "13px",
        fontWeight: "600",
        textDecoration: "none",
        boxShadow: "0 10px 25px rgba(27, 67, 50, 0.15)"
      });
      var t = info.tokenUrl + (info.tokenUrl.indexOf("?") >= 0 ? "&" : "?") +
        "source=" + encodeURIComponent(window.location.host);
      tokenLink.href = t;
      tokenLink.target = "_blank";
      tokenLink.rel = "noopener";
      tokenLink.textContent = "Get a token";
    }

    function updateLayout() {
      if (window.innerWidth < 440) {
        style(frameWrap, {
          left: "12px",
          right: "12px",
          width: "auto",
          maxWidth: "none",
          bottom: "76px",
          height: "calc(100dvh - 92px)",
          maxHeight: "calc(100dvh - 92px)"
        });
      } else {
        frameWrap.style[position] = "20px";
        frameWrap.style[position === "right" ? "left" : "right"] = "auto";
        style(frameWrap, {
          width: "380px",
          maxWidth: "calc(100vw - 40px)",
          bottom: "84px",
          height: "600px",
          maxHeight: "calc(100dvh - 110px)"
        });
      }
    }
    updateLayout();
    window.addEventListener("resize", updateLayout);

    function setOpen(next) {
      isOpen = next;
      if (isOpen) {
        if (!iframe.src) {
          loader.style.display = "flex";
          iframe.src = widgetOrigin + "/embed/" + encodeURIComponent(slug);
        }
        frameWrap.style.display = "block";
        frameWrap.setAttribute("aria-hidden", "false");
        button.setAttribute("aria-expanded", "true");
        renderButtonLabel(true);
        frameWrap.focus();
      } else {
        frameWrap.style.display = "none";
        frameWrap.setAttribute("aria-hidden", "true");
        button.setAttribute("aria-expanded", "false");
        renderButtonLabel(false);
        button.focus();
      }
    }

    button.addEventListener("click", function () {
      setOpen(!isOpen);
    });
    window.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isOpen) setOpen(false);
    });
    // Origin-checked postMessage handler for close events from /embed/[slug]
    window.addEventListener("message", function (event) {
      if (event.origin !== widgetOrigin) return;
      if (!event.data || typeof event.data !== "object") return;
      if (event.data.type === "zeroleak:close") setOpen(false);
    });

    container.appendChild(frameWrap);
    container.appendChild(button);
    if (tokenLink) container.appendChild(tokenLink);
    onBody(function () {
      if (!document.getElementById("zeroleak-widget-root")) document.body.appendChild(container);
    });
  }

  // ------------------------------------------------------- connect (site owner)

  function mountConnectCard(message) {
    injectStyles();
    onBody(function () {
      if (document.getElementById("zeroleak-connect")) return;
      var card = style(document.createElement("div"), {
        position: "fixed",
        bottom: "20px",
        zIndex: "2147483000",
        width: "320px",
        maxWidth: "calc(100vw - 40px)",
        background: "#FFFFFF",
        color: "#1F1C18",
        border: "1px solid #E6DFD5",
        borderRadius: "16px",
        padding: "16px",
        fontFamily: FONT,
        boxShadow: "0 20px 45px rgba(31, 28, 24, 0.16)"
      });
      card.id = "zeroleak-connect";
      card.style[position] = "20px";

      var title = style(document.createElement("div"), { fontWeight: "700", fontSize: "15px" });
      title.textContent = "Connect " + window.location.host + " to ZeroLeak";
      var text = style(document.createElement("p"), {
        margin: "6px 0 12px",
        fontSize: "13px",
        color: "#575049",
        lineHeight: "1.4"
      });
      text.textContent =
        message ||
        "For the site owner: log in to ZeroLeak (or register your business) and your chat and token buttons appear here.";
      var go = style(document.createElement("button"), {
        width: "100%",
        height: "44px",
        border: "0",
        borderRadius: "10px",
        background: GREEN,
        color: "#FFFFFF",
        fontWeight: "600",
        fontSize: "14px",
        fontFamily: FONT,
        cursor: "pointer"
      });
      go.type = "button";
      go.textContent = "Connect with ZeroLeak →";
      var err = style(document.createElement("p"), {
        margin: "8px 0 0",
        fontSize: "12px",
        color: "#A33D1E"
      });
      err.setAttribute("role", "alert");

      go.addEventListener("click", function () {
        go.disabled = true;
        go.textContent = "Opening ZeroLeak…";
        err.textContent = "";
        // text/plain keeps this a simple request (no CORS preflight).
        fetch(widgetOrigin + "/api/public/sites/connect-start", {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: JSON.stringify({ return_url: pageUrlWithout("zeroleak") })
        })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error((j && j.detail) || "Could not start connecting.");
              return j;
            });
          })
          .then(function (j) {
            window.location.assign(j.connect_url);
          })
          .catch(function (e) {
            err.textContent = (e && e.message) || "Could not reach ZeroLeak. Try again.";
            go.disabled = false;
            go.textContent = "Connect with ZeroLeak →";
          });
      });

      card.appendChild(title);
      card.appendChild(text);
      card.appendChild(go);
      card.appendChild(err);
      document.body.appendChild(card);
    });
  }

  // ------------------------------------------------------------------- start

  if (fixedSlug) {
    mountLauncher({ slug: fixedSlug, tokenUrl: null, businessName: "" });
    return;
  }

  fetch(
    widgetOrigin + "/api/public/sites/lookup?origin=" + encodeURIComponent(window.location.origin)
  )
    .then(function (r) {
      if (!r.ok) throw new Error("lookup failed");
      return r.json();
    })
    .then(function (info) {
      if (info && info.connected && info.slug) {
        mountLauncher({
          slug: info.slug,
          tokenUrl: info.booking_enabled ? info.token_url : null,
          businessName: info.business_name || ""
        });
        if (zlParam === "connected") {
          toast("Connected to ZeroLeak ✓ " + (info.business_name || "") + " is live on this site.");
          try {
            window.history.replaceState(null, "", pageUrlWithout("zeroleak"));
          } catch (_err) {}
        }
      } else if (zlParam === "connect") {
        mountConnectCard();
      }
    })
    .catch(function () {
      if (zlParam === "connect") {
        mountConnectCard("Couldn't reach ZeroLeak just now. You can still try connecting.");
      }
    });
})();
