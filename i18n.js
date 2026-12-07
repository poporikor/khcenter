/* ==========================================================================
   khcenter.co.kr — 다국어(ko·en·ja·vi·tl) 지원 코어
   - 우선순위: URL ?lang= > localStorage(직접 선택) > 브라우저/OS 언어 > ko
   - 한국어는 index.html의 원문을 그대로 쓰고, 처음 상태를 캐시해 두었다가 되돌린다.
   - 언어팩(i18n/en.js 등)은 그 언어를 처음 쓸 때만 불러온다.
   - 선택기는 헤더(데스크톱)와 하단 고정 바(모바일) 두 곳에 있고 상태를 공유한다.
   ========================================================================== */
(function () {
  "use strict";

  var SUPPORTED = ["ko", "en", "ja", "vi", "tl"];
  var STORAGE_KEY = "khc_lang";
  var packs = (window.KHC_I18N_PACKS = window.KHC_I18N_PACKS || {});

  var current = "ko";
  var entries = [];
  var switchers = [];
  var booted = false;

  /* ---------- 언어 코드 ---------- */
  function normLang(value) {
    if (!value) return "";
    var v = String(value).toLowerCase().replace(/_/g, "-");
    if (v === "fil" || v === "filipino" || v === "tagalog" || v.indexOf("tl-") === 0) return "tl";
    if (v === "kr" || v.indexOf("ko-") === 0) return "ko";
    if (v.indexOf("en-") === 0) return "en";
    if (v.indexOf("ja-") === 0) return "ja";
    if (v.indexOf("vi-") === 0) return "vi";
    return SUPPORTED.indexOf(v) >= 0 ? v : "";
  }

  function mapTag(tag) {
    if (!tag) return "";
    var primary = String(tag).toLowerCase().replace(/_/g, "-").split("-")[0];
    if (primary === "ko") return "ko";
    if (primary === "en") return "en";
    if (primary === "ja") return "ja";
    if (primary === "vi") return "vi";
    if (primary === "tl" || primary === "fil") return "tl";
    return "";
  }

  function queryLang() {
    try {
      return normLang(new URL(window.location.href).searchParams.get("lang"));
    } catch (e) {
      return "";
    }
  }

  function storedLang() {
    try {
      return normLang(window.localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      return "";
    }
  }

  function systemLang() {
    var list = [];
    try {
      if (navigator.languages && navigator.languages.length) {
        list = Array.prototype.slice.call(navigator.languages);
      } else if (navigator.language) {
        list = [navigator.language];
      }
    } catch (e) {
      list = [];
    }
    if (!list.length) {
      try {
        if (navigator.userLanguage) list = [navigator.userLanguage];
      } catch (e2) {
        list = [];
      }
    }
    for (var i = 0; i < list.length; i++) {
      var mapped = mapTag(list[i]);
      if (mapped) return mapped;
    }
    return "";
  }

  function preferredLang() {
    return queryLang() || storedLang() || systemLang() || "ko";
  }

  /* ---------- 사전 접근 ---------- */
  function pack(lang) {
    if (lang === "ko") return null;
    return packs[lang] || null;
  }

  function dict(lang) {
    var p = pack(lang);
    return (p && p.s) || {};
  }

  function t(key) {
    var value = dict(current)[key];
    return typeof value === "string" ? value : "";
  }

  function tOr(key, fallback) {
    var value = t(key);
    return value || fallback;
  }

  function fill(template, values) {
    return String(template).replace(/\{(\w+)\}/g, function (m, name) {
      return values && values[name] != null ? values[name] : m;
    });
  }

  /* 제목처럼 textContent로 넣는 곳에서 &amp; 같은 엔티티를 풀어 준다 */
  function decodeEntities(text) {
    if (!text || text.indexOf("&") < 0) return text;
    var ta = document.createElement("textarea");
    ta.innerHTML = text;
    return ta.value;
  }

  var LANG_NAMES = { ko: "한국어", en: "English", ja: "日本語", vi: "Tiếng Việt", tl: "Filipino" };
  var LANG_CODES = { ko: "KO", en: "EN", ja: "JA", vi: "VI", tl: "TL" };

  function langLabel(lang) {
    var p = pack(lang);
    return (p && p.label) || LANG_NAMES[lang] || LANG_NAMES.ko;
  }

  function langCode(lang) {
    var p = pack(lang);
    return (p && p.code) || LANG_CODES[lang] || LANG_CODES.ko;
  }

  /* ---------- 언어팩 로딩 ---------- */
  var pending = {};

  function loadPack(lang, done) {
    if (lang === "ko" || packs[lang]) {
      done();
      return;
    }
    if (pending[lang]) {
      pending[lang].push(done);
      return;
    }
    pending[lang] = [done];

    var finish = function () {
      var queue = pending[lang] || [];
      delete pending[lang];
      queue.forEach(function (fn) {
        try {
          fn();
        } catch (e) {
          /* 한 콜백의 오류가 나머지를 막지 않게 */
        }
      });
    };

    var script = document.createElement("script");
    script.src = "i18n/" + lang + ".js";
    script.async = true;
    script.onload = finish;
    script.onerror = finish;
    document.head.appendChild(script);
  }

  var loadedFonts = {};

  function ensureFonts(lang) {
    var p = pack(lang);
    if (!p || !p.fonts || loadedFonts[lang]) return;
    loadedFonts[lang] = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = p.fonts;
    link.setAttribute("data-i18n-font", lang);
    document.head.appendChild(link);
  }

  /* ---------- 원문 캐시 ---------- */
  function cacheOriginals() {
    var nodes = document.querySelectorAll("[data-i18n]");
    var i;
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      entries.push({
        el: el,
        key: el.getAttribute("data-i18n"),
        attr: null,
        orig: el.tagName === "TITLE" ? el.textContent : el.innerHTML
      });
    }

    var attrMap = [
      ["data-i18n-aria", "aria-label"],
      ["data-i18n-alt", "alt"],
      ["data-i18n-content", "content"]
    ];

    attrMap.forEach(function (pair) {
      var list = document.querySelectorAll("[" + pair[0] + "]");
      for (var n = 0; n < list.length; n++) {
        var node = list[n];
        entries.push({
          el: node,
          key: node.getAttribute(pair[0]),
          attr: pair[1],
          orig: node.getAttribute(pair[1]) || ""
        });
      }
    });
  }

  /* ---------- 적용 ---------- */
  function apply(lang) {
    current = lang;
    var d = dict(lang);
    var root = document.documentElement;

    root.setAttribute("lang", lang);
    root.setAttribute("data-lang", lang);

    entries.forEach(function (entry) {
      var value = d[entry.key];
      if (typeof value !== "string") value = null;

      if (entry.attr) {
        entry.el.setAttribute(entry.attr, value == null ? entry.orig : value);
        return;
      }
      if (entry.el.tagName === "TITLE") {
        entry.el.textContent = value == null ? entry.orig : decodeEntities(value);
        return;
      }
      entry.el.innerHTML = value == null ? entry.orig : value;
    });

    var p = pack(lang);
    var locale = (p && p.ogLocale) || "ko_KR";
    var ogLocale = document.querySelector('meta[property="og:locale"]');
    if (ogLocale) ogLocale.setAttribute("content", locale);

    updateSwitchers();
  }

  function announce(lang) {
    var status = document.getElementById("lang-status");
    if (!status) return;
    var template = tOr("lang.changed", "{name}(으)로 언어를 바꿨습니다.");
    status.textContent = fill(template, { name: langLabel(lang) });
  }

  function updateUrl(lang) {
    try {
      var url = new URL(window.location.href);
      if (lang === "ko") url.searchParams.delete("lang");
      else url.searchParams.set("lang", lang);
      var next = url.pathname + (url.search ? url.search : "") + (url.hash ? url.hash : "");
      window.history.replaceState(null, "", next);
    } catch (e) {
      /* history를 쓸 수 없는 환경이면 주소만 그대로 둔다 */
    }
  }

  function setLang(lang, options) {
    var next = normLang(lang) || "ko";
    var opts = options || {};

    loadPack(next, function () {
      apply(next);
      ensureFonts(next);
      if (opts.persist !== false) {
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch (e) {
          /* 저장이 막혀 있으면 세션 안에서만 유지 */
        }
      }
      if (opts.url !== false) updateUrl(next);
      if (opts.announce !== false) announce(next);
      document.documentElement.classList.remove("i18n-pending");
      document.dispatchEvent(new CustomEvent("khc:langchange", { detail: { lang: next } }));
    });
  }

  /* ---------- 언어 선택기 ---------- */
  function updateSwitchers() {
    switchers.forEach(function (sw) {
      var codeEl = sw.btn.querySelector(".lang-code");
      var nameEl = sw.btn.querySelector(".lang-name");
      if (codeEl) codeEl.textContent = langCode(current);
      if (nameEl) nameEl.textContent = langLabel(current);

      sw.options.forEach(function (option, index) {
        var selected = option.getAttribute("data-lang-value") === current;
        option.setAttribute("aria-selected", selected ? "true" : "false");
        option.classList.toggle("is-selected", selected);
        if (selected) sw.active = index;
      });

      sw.btn.setAttribute("aria-label", tOr("lang.button", "언어 선택") + ": " + langLabel(current));
    });
  }

  function focusOption(sw, index) {
    if (!sw.options.length) return;
    var len = sw.options.length;
    sw.active = ((index % len) + len) % len;
    sw.options[sw.active].focus({ preventScroll: true });
  }

  function closeOtherMenus(except) {
    switchers.forEach(function (sw) {
      if (sw !== except && !sw.menu.hidden) {
        sw.menu.hidden = true;
        sw.btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function openMenu(sw, focusIndex) {
    closeOtherMenus(sw);
    if (sw.menu.hidden) {
      sw.menu.hidden = false;
      sw.btn.setAttribute("aria-expanded", "true");
    }
    focusOption(sw, focusIndex == null ? sw.active : focusIndex);
  }

  function closeMenu(sw, returnFocus) {
    if (!sw || sw.menu.hidden) return;
    sw.menu.hidden = true;
    sw.btn.setAttribute("aria-expanded", "false");
    if (returnFocus) sw.btn.focus({ preventScroll: true });
  }

  function chooseOption(sw, option) {
    var lang = option.getAttribute("data-lang-value");
    closeMenu(sw, true);
    if (normLang(lang) === current) return;
    setLang(lang);
  }

  function setupSwitchers() {
    var wraps = document.querySelectorAll("[data-lang]");

    Array.prototype.forEach.call(wraps, function (wrap) {
      var btn = wrap.querySelector(".lang-btn");
      var menu = wrap.querySelector(".lang-menu");
      if (!btn || !menu) return;

      var sw = {
        wrap: wrap,
        btn: btn,
        menu: menu,
        options: Array.prototype.slice.call(menu.querySelectorAll("[data-lang-value]")),
        active: 0
      };
      switchers.push(sw);

      btn.addEventListener("click", function () {
        if (menu.hidden) openMenu(sw);
        else closeMenu(sw, true);
      });

      btn.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          openMenu(sw, e.key === "ArrowUp" ? sw.active - 1 : sw.active);
        } else if (e.key === "Escape") {
          closeMenu(sw, false);
        }
      });

      menu.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          focusOption(sw, sw.active + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          focusOption(sw, sw.active - 1);
        } else if (e.key === "Home") {
          e.preventDefault();
          focusOption(sw, 0);
        } else if (e.key === "End") {
          e.preventDefault();
          focusOption(sw, sw.options.length - 1);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          var option = sw.options[sw.active];
          if (option) chooseOption(sw, option);
        } else if (e.key === "Escape") {
          e.preventDefault();
          closeMenu(sw, true);
        } else if (e.key === "Tab") {
          closeMenu(sw, false);
        }
      });

      sw.options.forEach(function (option, index) {
        option.addEventListener("click", function () {
          chooseOption(sw, option);
        });
        option.addEventListener("focus", function () {
          sw.active = index;
        });
        option.addEventListener("mouseenter", function () {
          sw.active = index;
        });
      });

      wrap.addEventListener("focusout", function (e) {
        if (menu.hidden) return;
        if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
        window.setTimeout(function () {
          if (document.activeElement && wrap.contains(document.activeElement)) return;
          closeMenu(sw, false);
        }, 0);
      });
    });

    document.addEventListener("click", function (e) {
      switchers.forEach(function (sw) {
        if (sw.menu.hidden) return;
        if (sw.wrap.contains(e.target)) return;
        closeMenu(sw, false);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      switchers.forEach(function (sw) {
        if (!sw.menu.hidden) closeMenu(sw, true);
      });
    });
  }

  /* ---------- 시작 ---------- */
  function boot() {
    if (booted) return;
    booted = true;

    cacheOriginals();
    setupSwitchers();

    var want = preferredLang();
    if (want === "ko") {
      apply("ko");
      document.documentElement.classList.remove("i18n-pending");
      return;
    }

    loadPack(want, function () {
      apply(want);
      ensureFonts(want);
      document.documentElement.classList.remove("i18n-pending");
      announce(want);
      document.dispatchEvent(new CustomEvent("khc:langchange", { detail: { lang: want } }));
    });
  }

  window.KHC_I18N = {
    t: t,
    tOr: tOr,
    fill: fill,
    set: setLang,
    lang: function () {
      return current;
    },
    pack: function () {
      return pack(current);
    },
    label: langLabel,
    code: langCode,
    supported: SUPPORTED.slice()
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
