// Script de rastreio que vai no <head> das páginas do funil. Servido em /t.js.
// Escrito em JavaScript antigo (ES5) pra rodar em qualquer navegador e construtor de página.
export const TRACKER_JS = String.raw`/* UTMs Labs · rastreio de origem · v1 */
(function () {
  if (window.__utmLabs) return;
  var STORE = "_utmlabs";
  var MAX_AGE = 30 * 24 * 3600; // 30 dias
  var KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "ttclid"];
  var me = document.currentScript;
  var extra = ((me && me.getAttribute("data-domains")) || "").split(",").map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);

  function now() { return new Date().getTime(); }
  function digits(v) { return v && /^\d{5,}$/.test(String(v)); }
  // "AD 08|1202..." (Nome|ID) → "1202..."
  function idOf(v) {
    if (!v) return null;
    var s = String(v);
    try { s = decodeURIComponent(s); } catch (e) {}
    s = s.replace(/^\s+|\s+$/g, "");
    if (/^\d{5,}$/.test(s)) return s;
    var m = s.match(/\|\s*(\d{5,})\s*$/);
    return m ? m[1] : null;
  }

  // ---------- guardar e ler (cookie no domínio principal + localStorage) ----------
  function readCookie() {
    var m = document.cookie.match(new RegExp("(?:^|; )" + STORE + "=([^;]*)"));
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
  }
  function writeCookie(val) {
    var v = encodeURIComponent(JSON.stringify(val));
    var parts = location.hostname.split(".");
    // tenta o domínio mais alto possível (ex.: .seusite.com.br) pra valer em todos os subdomínios
    for (var i = parts.length - 2; i >= 0; i--) {
      var d = parts.slice(i).join(".");
      document.cookie = STORE + "=" + v + "; max-age=" + MAX_AGE + "; path=/; domain=." + d + "; SameSite=Lax";
      if (readCookie()) return;
    }
    document.cookie = STORE + "=" + v + "; max-age=" + MAX_AGE + "; path=/; SameSite=Lax";
  }
  function read() {
    var a = readCookie();
    var b = null;
    try { b = JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) {}
    var o = a && b ? (a.ts >= b.ts ? a : b) : a || b;
    if (!o || !o.ts || now() - o.ts > MAX_AGE * 1000) return null;
    return o;
  }
  function save(o) {
    o.ts = now();
    writeCookie(o);
    try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {}
  }

  // ---------- captura na chegada ----------
  var q;
  try { q = new URLSearchParams(location.search); } catch (e) { q = null; }
  var got = {};
  var any = false;
  if (q) {
    KEYS.forEach(function (k) { var v = q.get(k); if (v) { got[k] = v; any = true; } });
    // parâmetros que o próprio Meta pode acrescentar sozinho
    if (!got.utm_content && digits(q.get("ad_id"))) { got.utm_content = q.get("ad_id"); any = true; }
    if (!got.utm_medium && digits(q.get("adset_id"))) got.utm_medium = q.get("adset_id");
    if (!got.utm_campaign && digits(q.get("campaign_id"))) got.utm_campaign = q.get("campaign_id");
    // origem que veio de uma página anterior do funil em outro domínio
    var sck = q.get("sck");
    var m = sck && sck.match(/^(fb|tt)-(\d{5,})$/);
    if (m && !got.utm_content) { got.utm_content = m[2]; got.utm_source = got.utm_source || m[1]; any = true; }
  }
  var current = read();
  // último clique vale: chegou com anúncio novo, substitui; sem anúncio, só guarda se não houver nada
  if (any && (idOf(got.utm_content) || got.fbclid || got.ttclid || !current)) {
    save(got);
    current = got;
  }

  // ---------- passar a origem pros links ----------
  function compact(o) {
    var ad = o && idOf(o.utm_content);
    if (!ad) return null;
    var tag = /tik|^tt/i.test(o.utm_source || "") || (o.ttclid && !o.fbclid) ? "tt" : "fb";
    return tag + "-" + ad; // cabe nos 30 caracteres da Hotmart
  }
  function isHotmart(h) { return /(^|\.)hotmart\.com$/.test(h); }
  function isCartpanda(h) { return /(^|\.)(mycartpanda\.com|cartpanda\.com)$/.test(h) || /checkout/.test(h); }
  function isFunnel(h) {
    if (h === location.hostname) return true;
    for (var i = 0; i < extra.length; i++) if (h === extra[i] || h.slice(-(extra[i].length + 1)) === "." + extra[i]) return true;
    return false;
  }
  function decorate(href) {
    var o = read() || current;
    if (!href || (!o && !quizAtivo)) return href;
    o = o || {};
    var u;
    try { u = new URL(href, location.href); } catch (e) { return href; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return href;
    var h = u.hostname.toLowerCase();
    var hot = isHotmart(h), cp = isCartpanda(h), fun = isFunnel(h);
    if (!hot && !cp && !fun) return href;
    var changed = false;
    function put(k, v) { if (v && !u.searchParams.get(k)) { u.searchParams.set(k, v); changed = true; } }
    KEYS.forEach(function (k) { put(k, o[k]); });
    var c = compact(o);
    if (hot || cp) {
      put("sck", c);
      put("src", c);
    }
    if (fun && h !== location.hostname) put("sck", c);
    // página com quiz: o checkout leva o código da pessoa no fim do utm_term, pra ligar a venda ao quiz
    if (quizAtivo && (hot || cp)) {
      var tm = u.searchParams.get("utm_term") || "";
      if (tm.indexOf("qz-") < 0) { u.searchParams.set("utm_term", (tm ? tm + "|" : "") + "qz-" + visitor()); changed = true; }
    }
    return changed ? u.toString() : href;
  }
  function patch(a) {
    if (!a || !a.getAttribute) return;
    var href = a.getAttribute("href");
    if (!href || href.charAt(0) === "#" || /^(mailto|tel|javascript):/i.test(href)) return;
    var n = decorate(a.href);
    if (n !== a.href) a.href = n;
  }
  function patchForm(f) {
    if (!f || !f.getAttribute || !f.getAttribute("action")) return;
    var n = decorate(f.action);
    if (n !== f.action) f.action = n;
  }
  function patchAll(root) {
    if (!root || !root.querySelectorAll) return;
    var as = root.querySelectorAll("a[href]");
    for (var i = 0; i < as.length; i++) patch(as[i]);
    var fs = root.querySelectorAll("form[action]");
    for (var j = 0; j < fs.length; j++) patchForm(fs[j]);
    if (root.tagName === "A") patch(root);
  }

  // no clique, de novo (pega links que mudaram depois)
  document.addEventListener("click", function (e) {
    var t = e.target;
    while (t && t !== document) { if (t.tagName === "A") { patch(t); break; } t = t.parentNode; }
  }, true);

  // botões que aparecem depois (ex.: botão da VSL com atraso)
  if (window.MutationObserver) {
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === "attributes") { if (r.target.tagName === "A") patch(r.target); else if (r.target.tagName === "FORM") patchForm(r.target); }
        for (var j = 0; j < (r.addedNodes || []).length; j++) patchAll(r.addedNodes[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "action"] });
  }

  // botões que abrem o checkout por JavaScript
  var open = window.open;
  window.open = function (url) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof url === "string") args[0] = decorate(url);
    return open.apply(window, args);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { patchAll(document); });
  else patchAll(document);

  // ---------- quizzes: cada tela, resposta e evento vão pra aba Quizzes ----------
  // No quiz: utmLabs.etapa("meu-quiz", "nome-da-tela", 3) · utmLabs.resposta("meu-quiz", "area", "vendas")
  //          utmLabs.evento("meu-quiz", "lead", { email: "..." }) · utmLabs.evento("meu-quiz", "checkout")
  var BASE = me && me.src ? me.src.replace(/\/t\.js(\?.*)?$/, "") : "";
  var VID = "_utmlabs_vid";
  var vid = null;
  var quizAtivo = false;
  function visitor() {
    if (vid) return vid;
    try { vid = localStorage.getItem(VID); } catch (e) {}
    if (!vid || !/^[A-Za-z0-9]{8,40}$/.test(vid)) {
      var abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", s = "", r = null, i;
      try { r = new Uint8Array(20); (window.crypto || window.msCrypto).getRandomValues(r); } catch (e) { r = null; }
      for (i = 0; i < 20; i++) s += abc.charAt((r ? r[i] : Math.floor(Math.random() * 256)) % abc.length);
      vid = s;
      try { localStorage.setItem(VID, vid); } catch (e) {}
    }
    return vid;
  }
  function slug(v) {
    return String(v == null ? "" : v).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|-+$/g, "").slice(0, 60);
  }
  var fila = {}, emails = {}, enviados = {}, timer = null;
  function por(quiz, kind, name, ordem, value) {
    var q = slug(quiz), n = slug(name);
    if (!BASE || !q || !n) return;
    if (!quizAtivo) { quizAtivo = true; patchAll(document); }
    if (value && value.join) value = value.join(",");
    value = value == null ? null : String(value).slice(0, 300);
    var chave = q + "|" + kind + "|" + n + "|" + (value || "");
    if (enviados[chave]) return;
    enviados[chave] = 1;
    (fila[q] = fila[q] || []).push({ kind: kind, name: n, ordem: typeof ordem === "number" ? ordem : null, value: value });
    if (!timer) timer = setTimeout(enviar, 400);
  }
  function enviar() {
    timer = null;
    for (var q in fila) {
      if (!fila.hasOwnProperty(q) || !fila[q].length) continue;
      var o = read() || current || {};
      var body = JSON.stringify({
        quiz: q, visitor: visitor(), email: emails[q] || null, events: fila[q].splice(0, 40),
        origem: { utm_source: o.utm_source, utm_medium: o.utm_medium, utm_campaign: o.utm_campaign, utm_content: o.utm_content },
      });
      emails[q] = null;
      var url = BASE + "/api/quiz-events", ok = false;
      try { ok = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "text/plain" })); } catch (e) { ok = false; }
      if (!ok) { try { fetch(url, { method: "POST", body: body, keepalive: true, mode: "no-cors", headers: { "Content-Type": "text/plain" } }); } catch (e) {} }
      if (fila[q].length) timer = setTimeout(enviar, 50);
    }
  }
  window.addEventListener("pagehide", enviar);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") enviar(); });
  var quiz = {
    etapa: function (q, nome, ordem) { por(q, "etapa", nome, ordem, null); },
    resposta: function (q, pergunta, valor) { por(q, "resposta", pergunta, null, valor); },
    evento: function (q, nome, dados) {
      if (dados && dados.email) emails[slug(q)] = String(dados.email).slice(0, 200);
      por(q, "evento", nome, null, dados && dados.valor != null ? dados.valor : null);
    },
  };

  window.__utmLabs = { origin: function () { return read(); }, decorate: decorate, etapa: quiz.etapa, resposta: quiz.resposta, evento: quiz.evento, visitante: visitor, version: 2 };
  window.utmLabs = window.__utmLabs;
})();
`;
