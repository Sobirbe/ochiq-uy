/* Ochiq Uy — housing-price observatory (official + open sources).
   Reads ONLY data/*.csv + data/regions.geojson (see docs/DATA_CONTRACT.md).
   Missing file / empty cell = "not published" / "—", never zero.
   No external requests, no map tiles, no CDN. */
(function () {
"use strict";
var root = (typeof window !== "undefined") ? window : globalThis;

/* ---------- pure helpers (also exported for tests) ---------- */
function parseCSV(text) {
  if (!text) return [];
  text = text.replace(/^\uFEFF/, "");
  var rows = [], row = [], field = "", inQ = false, i, c;
  for (i = 0; i < text.length; i++) {
    c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  var head = rows[0].map(function (h) { return h.trim(); });
  return rows.slice(1).filter(function (r) {
    return r.some(function (v) { return v.trim() !== ""; });
  }).map(function (r) {
    var o = {};
    head.forEach(function (h, j) { o[h] = (r[j] === undefined ? "" : r[j].trim()); });
    return o;
  });
}
function num(v) {
  if (v === null || v === undefined || v === "") return null;
  var n = parseFloat(String(v).replace(/\s/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}
/* Annuity monthly payment. principal, annual rate %, term years. */
function monthlyPayment(principal, annualRatePct, termYears) {
  var n = Math.round(termYears * 12);
  if (!(principal > 0) || !(n > 0) || !(annualRatePct >= 0)) return null;
  var r = annualRatePct / 100 / 12;
  if (r === 0) return principal / n;
  return principal * r / (1 - Math.pow(1 + r, -n));
}
/* Sort key for periods like 2026Q3, 2026-09, 2026-09-01, 2026, 2026H1. */
function periodKey(p) {
  if (!p) return -1;
  var s = String(p);
  var ranges = s.match(/\d{4}-\d{1,2}/g);
  if (ranges && ranges.length > 1) s = ranges[ranges.length - 1];
  var m = s.match(/(\d{4})/);
  if (!m) return -1;
  var y = +m[1], sub = 0, q = s.match(/Q([1-4])/i), h = s.match(/H([12])/i),
      mo = s.match(/^\d{4}[-/](\d{1,2})/);
  if (q) sub = (+q[1]) * 3;
  else if (h) sub = (+h[1]) * 6;
  else if (mo) sub = +mo[1];
  var d = s.match(/^\d{4}[-/]\d{1,2}[-/](\d{1,2})/);
  return y * 10000 + sub * 100 + (d ? +d[1] : 0);
}
function latestRows(rows, periodField) {
  if (!rows || !rows.length) return { period: null, rows: [] };
  var best = null, bk = -Infinity;
  rows.forEach(function (r) {
    var k = periodKey(r[periodField]);
    if (k > bk) { bk = k; best = r[periodField]; }
  });
  return { period: best, rows: rows.filter(function (r) { return r[periodField] === best; }) };
}
/* Estimator confidence from slice size. */
function confidenceTier(n) {
  if (n === null || n === undefined || !isFinite(n)) return "caution";
  if (n >= 500) return "high";
  if (n >= 100) return "med";
  if (n >= 30) return "low";
  return "caution";
}
/* Pick the aggregate slice for an estimate. Exact slice when it has
   >=30 listings; otherwise widen rooms and/or market (largest n wins)
   and say which dimension was widened. Never invents a slice. */
function pickSlice(rows, scope, rooms, market) {
  function find(rm, mk) {
    var hit = null;
    (rows || []).forEach(function (r) {
      if (r.scope === scope && r.rooms === rm && r.market === mk) hit = r;
    });
    return hit;
  }
  var exact = find(rooms, market);
  if (!exact) return null;
  var exactN = num(exact.listings);
  if (exactN !== null && exactN >= 30)
    return { row: exact, fallback: "none", exactN: exactN };
  var single = [];
  if (rooms !== "all") single.push({ row: find("all", market), fallback: "rooms" });
  if (market !== "all") single.push({ row: find(rooms, "all"), fallback: "market" });
  function usable(c) {
    return c.row && num(c.row.listings) !== null && num(c.row.listings) >= 30;
  }
  /* widen one dimension if that suffices (largest n wins); both only last */
  var cands = single.filter(usable).sort(function (a, b) {
    return num(b.row.listings) - num(a.row.listings);
  });
  if (!cands.length && rooms !== "all" && market !== "all") {
    var both = { row: find("all", "all"), fallback: "both" };
    if (usable(both)) cands = [both];
  }
  if (cands.length)
    return { row: cands[0].row, fallback: cands[0].fallback, exactN: exactN };
  return { row: exact, fallback: "none", exactN: exactN };
}
/* Range estimate: area x per-m2 p25 / median / p75 of the slice. */
function estimateRange(row, area) {
  if (!row || !(area > 0)) return null;
  var p25 = num(row.p25_usd_per_m2), med = num(row.median_usd_per_m2),
      p75 = num(row.p75_usd_per_m2), n = num(row.listings);
  if (p25 === null || med === null || p75 === null) return null;
  return { lo: area * p25, median: area * med, hi: area * p75,
           p25: p25, perM2: med, p75: p75, n: n,
           typicalArea: num(row.median_area_m2),
           tier: confidenceTier(n) };
}
root.OU = { parseCSV: parseCSV, num: num, monthlyPayment: monthlyPayment,
            periodKey: periodKey, confidenceTier: confidenceTier,
            pickSlice: pickSlice, estimateRange: estimateRange };
if (typeof module !== "undefined" && module.exports) {
  module.exports = root.OU;
  return;
}
if (typeof document === "undefined") return;

/* ---------- state ---------- */
var I18N = root.OU_I18N || {};
var LANGS = root.OU_LANGS || [["uz", "UZ"], ["en", "EN"]];
var PAGES = ["home", "prices", "afford", "rent", "context", "estimator", "about"];
var FILES = {
  nsc: "data/nsc_index.csv", narx: "data/narxstat_regions.csv",
  areas: "data/areas35.csv", cerr: "data/cerr_levels.csv",
  rents: "data/rents.csv", context: "data/market_context.csv",
  wages: "data/wages.csv", rates: "data/mortgage_rates.csv",
  uyscan: "data/uyscan_districts.csv",
  dictionary: "data/dictionary.csv", geo: "data/regions.geojson"
};
var state = { lang: "uz", kaa: false, page: "home", data: {}, present: {}, loaded: false, segment: null,
              tashRooms: "all", tashMarket: "all",
              estScope: "city", estRooms: "all", estMarket: "all", estArea: 65 };

function parseRoute() {
  var q = new URLSearchParams(location.search);
  var lang = q.get("lang") || "uz";
  if (lang === "cy") lang = "uz-Cyrl";
  state.kaa = (lang === "kaa");
  state.lang = I18N[lang] ? lang : "uz";
  var h = (location.hash || "").replace(/^#\/?/, "");
  state.page = PAGES.indexOf(h) >= 0 ? h : "home";
}
function t(key, vars) {
  var s = (I18N[state.lang] && I18N[state.lang][key]) ||
          (I18N.en && I18N.en[key]) || key;
  if (vars) Object.keys(vars).forEach(function (k) {
    s = s.split("{" + k + "}").join(vars[k]);
  });
  return s;
}
function esc(s) {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function decSep() { return state.lang === "en" ? "." : ","; }
function fmt(v, digits) {
  if (v === null || v === undefined || !isFinite(v)) return "—";
  var d = (digits === undefined ? 0 : digits);
  var s = Math.abs(v).toFixed(d), parts = s.split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (v < 0 ? "−" : "") + parts.join(decSep());
}
function fmtPct(v, digits) {
  if (v === null || v === undefined || !isFinite(v)) return "—";
  return (v > 0 ? "+" : "") + fmt(v, digits === undefined ? 1 : digits) + "%";
}
function fmtMln(v) { /* large UZS values as mln with one decimal */
  if (v === null || v === undefined || !isFinite(v)) return "—";
  if (Math.abs(v) >= 1000000) return fmt(v / 1000000, 1) + " " + t("mln");
  return fmt(v);
}
function basisLabel(b) {
  if (!b) return "";
  var k = "basis_" + String(b).trim();
  var s = t(k);
  return s === k ? String(b) : s;
}
function shortSource(src) {
  if (!src) return "";
  var via = String(src).match(/via ([A-Za-z][A-Za-z.]*)/);
  var base = null;
  if (/NarxStat/i.test(src)) base = "NarxStat";
  else if (/SIAT/i.test(src)) base = "NSC SIAT";
  else if (/Mass Real Estate Valuation|Cadastre/i.test(src)) base = "Cadastre / Urbanization";
  else if (/CERR/i.test(src)) base = "CERR";
  else if (/Central Bank/i.test(src)) base = "Central Bank";
  else if (/UyScan/i.test(src)) base = "UyScan";
  else if (/National Statistics Committee/i.test(src)) base = "NSC";
  if (!base) return String(src).length > 64 ? String(src).slice(0, 64) + "…" : String(src);
  return via ? base + " via " + via[1] : base;
}
function unitLabel(unit) {
  var u = String(unit || "").trim();
  var map = {
    "USD per m2 per month": "USD/m²/" + t("unit_month"),
    "USD per m2": "USD/m²",
    "UZS per 100 m2 (sotka)": t("uzs") + "/" + (state.lang === "ru" ? "сотка" : "sotka"),
    "percent yoy (level not published)": t("unit_pct_yoy"),
    "percent yoy": t("unit_pct_yoy"),
    "percent qoq": "%, QoQ",
    "transactions": t("unit_transactions"),
    "loans": t("unit_loans"),
    "borrowers": t("unit_borrowers"),
    "units": t("unit_units"),
    "listings": t("unit_listings"),
    "m2": "m²",
    "UZS": t("uzs")
  };
  return map[u] || u;
}
function srcMeta(row, periodField) {
  if (!row) return "";
  var bits = [];
  if (row.source) bits.push(esc(shortSource(row.source)));
  var p = row[periodField || "period"];
  if (p) bits.push(esc(p));
  var b = basisLabel(row.basis);
  if (b) bits.push(esc(b));
  return bits.join(" · ");
}
function regionName(code, row) {
  var s = t("region_" + code);
  if (s !== "region_" + code) return s;
  if (row) return state.lang === "uz" || state.kaa ? (row.region_uz || row.region_en || code)
                                                   : (row.region_en || row.region_uz || code);
  return code;
}
function segmentName(code, row) {
  var s = t("seg_" + code);
  if (s !== "seg_" + code) return s;
  return (row && row.segment_en) || code;
}
/* Latin -> Cyrillic for area names when only area_uz exists. */
function toCyrl(s) {
  if (!s) return s;
  var map = [["sh", "ш"], ["ch", "ч"], ["o'", "ў"], ["o‘", "ў"], ["o’", "ў"],
             ["g'", "ғ"], ["g‘", "ғ"], ["g’", "ғ"], ["yo", "ё"], ["yu", "ю"], ["ya", "я"],
             ["Sh", "Ш"], ["Ch", "Ч"], ["O'", "Ў"], ["G'", "Ғ"], ["Yo", "Ё"], ["Yu", "Ю"], ["Ya", "Я"],
             ["ş", "ш"], ["ç", "ч"], ["ö", "ў"], ["ğ", "ғ"], ["Ş", "Ш"], ["Ç", "Ч"], ["Ö", "Ў"], ["Ğ", "Ғ"]];
  map.forEach(function (p) { s = s.split(p[0]).join(p[1]); });
  var one = { a:"а",b:"б",d:"д",e:"е",f:"ф",g:"г",h:"ҳ",i:"и",j:"ж",k:"к",l:"л",m:"м",n:"н",
              o:"о",p:"п",q:"қ",r:"р",s:"с",t:"т",u:"у",v:"в",x:"х",y:"й",z:"з",
              A:"А",B:"Б",D:"Д",E:"Е",F:"Ф",G:"Г",H:"Ҳ",I:"И",J:"Ж",K:"К",L:"Л",M:"М",N:"Н",
              O:"О",P:"П",Q:"Қ",R:"Р",S:"С",T:"Т",U:"У",V:"В",X:"Х",Y:"Й",Z:"З" };
  return s.split("").map(function (c) { return one[c] || c; }).join("");
}
function areaName(row) {
  if (state.lang === "uz" || state.kaa) return row.area_uz || row.area_en || "—";
  if (state.lang === "uz-Cyrl") return row.area_uz ? toCyrl(row.area_uz) : (row.area_en || "—");
  return row.area_en || row.area_uz || "—";
}
function geoLabel(geo) {
  var code = wageRegionCode(geo);
  if (code) return regionName(code);
  var m = String(geo || "").match(/^(.+?) district, Tashkent city$/);
  if (m) {
    var name = state.lang === "uz-Cyrl" ? toCyrl(m[1]) : m[1];
    return t("district_suffix", { a: name });
  }
  return geo || "—";
}
function cerrSegmentLabel(seg) {
  var s = String(seg || "").toLowerCase();
  if (/primary/.test(s)) return t("cerrseg_primary");
  if (/secondary/.test(s)) return t("cerrseg_secondary");
  return seg || "—";
}
function indicatorName(code, row) {
  var name = t("ind_" + code);
  if (name !== "ind_" + code) return name;
  var m = String(code || "").match(/^transactions_(cbu|cerr)_(.+)$/);
  if (m) return t("ind_transactions_" + m[1]) + ": " + regionName(m[2]);
  return (row && row.indicator_en) || code;
}
function fmtBig(v) {
  if (v === null || v === undefined || !isFinite(v)) return "—";
  if (Math.abs(v) >= 1e12) return fmt(v / 1e12, 1) + " " + t("trln");
  if (Math.abs(v) >= 1e9) return fmt(v / 1e9, 1) + " " + t("mlrd");
  return fmt(v, Math.abs(v) < 100 && v % 1 !== 0 ? 1 : 0);
}
function notPublished() {
  return '<p class="note">' + esc(t("section_not_published")) + "</p>";
}

/* ---------- chrome ---------- */
function langParam() { return state.kaa ? "kaa" : state.lang; }
function pageHref(page) {
  return "?lang=" + encodeURIComponent(langParam()) + "#/" + page;
}
function renderChrome() {
  document.documentElement.lang = state.kaa ? "uz" : state.lang;
  var nav = PAGES.map(function (p) {
    return '<a href="' + pageHref(p) + '"' +
      (p === state.page ? ' aria-current="page"' : "") + ">" +
      esc(t("nav_" + p)) + "</a>";
  }).join("");
  var langs = LANGS.map(function (l) {
    var active = state.kaa ? l[0] === "kaa" : l[0] === state.lang;
    return '<button type="button" data-lang="' + l[0] + '" aria-pressed="' +
      active + '">' + esc(l[1]) + "</button>";
  }).join("");
  document.getElementById("chrome").innerHTML =
    '<header class="top"><a class="brand" href="' + pageHref("home") + '">Ochiq Uy</a>' +
    "<nav>" + nav + '</nav><span class="langbar">' + langs + "</span></header>";
  document.getElementById("foot").innerHTML =
    "<footer>" + esc(t("footer_text")) + " · v0.3.0</footer>";
  Array.prototype.forEach.call(document.querySelectorAll("[data-lang]"), function (b) {
    b.addEventListener("click", function () {
      var url = "?lang=" + encodeURIComponent(b.getAttribute("data-lang")) +
                "#/" + state.page;
      history.pushState(null, "", url);
      parseRoute(); render();
    });
  });
}

/* ---------- chart helpers (inline SVG) ---------- */
function lineChart(points, opts) {
  /* points: [{x:label, y:number}] sorted; opts:{h, fmtY} */
  var pts = points.filter(function (p) { return p.y !== null && isFinite(p.y); });
  if (pts.length < 2) return "";
  var W = 860, H = (opts && opts.h) || 300, L = 64, R = 44, T = 18, B = 38;
  var ys = pts.map(function (p) { return p.y; });
  var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
  if (hi === lo) { hi += 1; lo -= 1; }
  var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  var fmtY = (opts && opts.fmtY) || function (v) { return fmt(v, 1); };
  function X(i) { return L + (W - L - R) * (pts.length === 1 ? 0.5 : i / (pts.length - 1)); }
  function Y(v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); }
  var s = '<div class="chart"><svg viewBox="0 0 ' + W + " " + H +
          '" role="img" aria-label="' + esc((opts && opts.label) || "") + '">';
  [lo + pad, (lo + hi) / 2, hi - pad].forEach(function (v) {
    s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) +
         '" y2="' + Y(v) + '"/><text x="' + (L - 8) + '" y="' + (Y(v) + 4) +
         '" text-anchor="end">' + esc(fmtY(v)) + "</text>";
  });
  s += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) +
       '" y2="' + (H - B) + '"/>';
  s += '<polyline class="line" points="' + pts.map(function (p, i) {
    return X(i).toFixed(1) + "," + Y(p.y).toFixed(1);
  }).join(" ") + '"/>';
  pts.forEach(function (p, i) {
    s += '<circle class="pt" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) +
         '" r="4"><title>' + esc(p.x) + ": " + esc(fmtY(p.y)) + "</title></circle>";
  });
  var step = Math.max(1, Math.ceil(pts.length / 8));
  pts.forEach(function (p, i) {
    if (i % step === 0 || i === pts.length - 1)
      s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - B + 20) +
           '" text-anchor="middle">' + esc(p.x) + "</text>";
  });
  return s + "</svg></div>";
}
function sparkline(points) {
  var pts = points.filter(function (p) { return p.y !== null && isFinite(p.y); });
  if (pts.length < 3) return "";
  var W = 190, H = 52, ys = pts.map(function (p) { return p.y; });
  var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
  if (hi === lo) { hi += 1; lo -= 1; }
  function X(i) { return 4 + (W - 8) * i / (pts.length - 1); }
  function Y(v) { return 4 + (H - 8) * (1 - (v - lo) / (hi - lo)); }
  return '<svg viewBox="0 0 ' + W + " " + H + '" aria-hidden="true">' +
    '<polyline fill="none" stroke="#1c6b7d" stroke-width="2" points="' +
    pts.map(function (p, i) { return X(i).toFixed(1) + "," + Y(p.y).toFixed(1); }).join(" ") +
    '"/></svg>';
}
function bars(items) {
  /* items: [{name, value, valLabel, national}] sorted by caller */
  var vals = items.map(function (i) { return i.value; })
                  .filter(function (v) { return v !== null && isFinite(v); });
  if (!vals.length) return "";
  var max = Math.max.apply(null, vals);
  return '<div class="bars">' + items.map(function (i) {
    var w = (i.value !== null && max > 0) ? Math.max(1, i.value / max * 100) : 0;
    return '<div class="bar-row"><span class="bname">' + esc(i.name) + '</span>' +
      '<span class="btrack"><span class="bfill' + (i.national ? " national" : "") +
      '" style="display:block;width:' + w.toFixed(1) + '%"></span></span>' +
      '<span class="bval">' + esc(i.valLabel) + "</span></div>";
  }).join("") + "</div>";
}
function table(headers, rowsHtml) {
  return '<div class="tablewrap"><table><thead><tr>' + headers.map(function (h) {
    return "<th" + (h.num ? ' class="num"' : "") + ">" + esc(h.label) + "</th>";
  }).join("") + "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>";
}
function hlBlock(label, valueHtml, meta) {
  return '<div class="hl"><span class="lab">' + esc(label) + "</span><strong>" +
         valueHtml + '</strong><span class="meta">' + meta + "</span></div>";
}

/* ---------- home ---------- */
function narxLatest() {
  var rows = state.data.narx || [];
  return latestRows(rows.filter(function (r) { return num(r.median_uzs_per_m2) !== null; }), "period");
}
function mapOrBars() {
  var lat = narxLatest();
  if (!lat.rows.length) return "<h2>" + esc(t("map_title")) + "</h2>" + notPublished();
  var byCode = {};
  lat.rows.forEach(function (r) { byCode[r.region_code] = r; });
  var geo = state.data.geo;
  var head = "<h2>" + esc(t("map_title")) + "</h2>" +
             '<p class="note">' + esc(t("map_caption")) + "</p>";
  var srcRow = lat.rows[0];
  var caption = '<p class="legend">' + esc(srcMeta(srcRow)) + "</p>";
  if (geo && geo.features && geo.features.length) {
    var vals = lat.rows.filter(function (r) { return r.region_code !== "uz"; })
                       .map(function (r) { return num(r.median_uzs_per_m2); });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var scale = ["#dcebe8", "#a8cdc4", "#6fae9f", "#3d8577", "#175c4e"];
    var sortedVals = vals.slice().sort(function (a, b) { return a - b; });
    function fill(v) {
      if (v === null || !isFinite(v)) return "#e3e3e3";
      if (hi === lo) return scale[2];
      /* quantile scale: Tashkent city is an outlier, a linear scale
         would wash out every other region */
      var rank = sortedVals.filter(function (x) { return x < v; }).length;
      var i = Math.min(4, Math.floor(rank / sortedVals.length * 5));
      return scale[i];
    }
    /* project lon/lat, correct x by cos(mean latitude) */
    var coords = [];
    function collect(g) {
      if (!g) return;
      if (g.type === "Polygon") g.coordinates.forEach(function (ring) {
        ring.forEach(function (c) { coords.push(c); });
      });
      else if (g.type === "MultiPolygon") g.coordinates.forEach(function (poly) {
        poly.forEach(function (ring) { ring.forEach(function (c) { coords.push(c); }); });
      });
    }
    geo.features.forEach(function (f) { collect(f.geometry); });
    if (!coords.length) return head + barsFallback(lat) + caption;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    coords.forEach(function (c) {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    });
    var kx = Math.cos((minY + maxY) / 2 * Math.PI / 180);
    var W = 960, H = Math.max(280, Math.min(620,
      W * (maxY - minY) / Math.max(0.001, (maxX - minX) * kx)));
    function px(c) { return ((c[0] - minX) * kx / ((maxX - minX) * kx) * (W - 16) + 8).toFixed(1); }
    function py(c) { return ((maxY - c[1]) / (maxY - minY) * (H - 16) + 8).toFixed(1); }
    function ringPath(ring) {
      return ring.map(function (c, i) {
        return (i ? "L" : "M") + px(c) + " " + py(c);
      }).join("") + "Z";
    }
    var paths = "", dots = "";
    geo.features.forEach(function (f) {
      var code = f.properties && f.properties.region_code;
      var row = byCode[code];
      var v = row ? num(row.median_uzs_per_m2) : null;
      var name = regionName(code, row || f.properties);
      var tip = name + "|" + (v === null ? t("map_nodata")
        : fmtMln(v) + " " + t("per_m2")) + "|" + (row ? srcMeta(row) : "");
      var d = "";
      var g = f.geometry || {};
      if (g.type === "Polygon") d = g.coordinates.map(ringPath).join("");
      else if (g.type === "MultiPolygon")
        d = g.coordinates.map(function (poly) { return poly.map(ringPath).join(""); }).join("");
      if (d) paths += '<path class="region" tabindex="0" data-tip="' + esc(tip) +
        '" fill="' + fill(v) + '" fill-rule="evenodd" stroke="' + fill(v) +
        '" stroke-width="1.6" stroke-linejoin="round" d="' + d +
        '"><title>' + esc(name) + "</title></path>";
      /* tiny polygons (Tashkent city) get a visible dot at centroid */
      var fc = [];
      (function walk(x) {
        if (Array.isArray(x) && typeof x[0] === "number") fc.push(x);
        else if (Array.isArray(x)) x.forEach(walk);
      })(g.coordinates);
      if (fc.length) {
        var xs = fc.map(function (c) { return +px(c); }),
            ys = fc.map(function (c) { return +py(c); });
        var bw = Math.max.apply(null, xs) - Math.min.apply(null, xs),
            bh = Math.max.apply(null, ys) - Math.min.apply(null, ys);
        if (bw < 14 && bh < 14) {
          var cx = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length,
              cy = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length;
          dots += '<circle class="citydot" tabindex="0" data-tip="' + esc(tip) +
            '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="8" fill="' +
            fill(v) + '"><title>' + esc(name) + "</title></circle>";
        }
      }
    });
    var legend = '<p class="legend">' + esc(fmtMln(lo)) + " " +
      scale.map(function (c) {
        return '<span class="sw" style="background:' + c + '"></span>';
      }).join("") + " " + esc(fmtMln(hi)) + " " + esc(t("per_m2")) +
      ' &nbsp;<span class="sw" style="background:#e3e3e3"></span> ' +
      esc(t("map_nodata")) + "</p>";
    return head + '<div class="mapframe" id="mapframe"><svg viewBox="0 0 ' + W +
      " " + H.toFixed(0) + '" role="img" aria-label="' + esc(t("map_title")) + '">' +
      paths + dots +
      '</svg><div class="tooltip" id="maptip" hidden></div></div>' +
      legend + caption;
  }
  return head + '<p class="note">' + esc(t("map_fallback_note")) + "</p>" +
         barsFallback(lat) + caption;
}
function barsFallback(lat) {
  var items = lat.rows.slice().sort(function (a, b) {
    return num(b.median_uzs_per_m2) - num(a.median_uzs_per_m2);
  }).map(function (r) {
    return { name: regionName(r.region_code, r), value: num(r.median_uzs_per_m2),
             valLabel: fmtMln(num(r.median_uzs_per_m2)) + " " + t("per_m2"),
             national: r.region_code === "uz" };
  });
  return bars(items);
}
function bindMap() {
  var frame = document.getElementById("mapframe");
  if (!frame) return;
  var tip = document.getElementById("maptip");
  function show(el, x, y) {
    var parts = (el.getAttribute("data-tip") || "").split("|");
    tip.innerHTML = "<b>" + esc(parts[0] || "") + "</b>" + esc(parts[1] || "") +
      (parts[2] ? "<small>" + esc(parts[2]) + "</small>" : "");
    var r = frame.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(x - r.left, 90), r.width - 90) + "px";
    tip.style.top = (y - r.top) + "px";
    tip.hidden = false;
  }
  Array.prototype.forEach.call(frame.querySelectorAll("[data-tip]"), function (el) {
    el.addEventListener("pointermove", function (e) { show(el, e.clientX, e.clientY); });
    el.addEventListener("pointerleave", function () { tip.hidden = true; });
    el.addEventListener("click", function (e) { show(el, e.clientX, e.clientY); });
    el.addEventListener("focus", function () {
      var b = el.getBoundingClientRect();
      show(el, b.left + b.width / 2, b.top);
    });
    el.addEventListener("blur", function () { tip.hidden = true; });
  });
}
function pageHome() {
  var nsc = state.data.nsc || [];
  var natRows = nsc.filter(function (r) {
    return r.segment_code === "national" && num(r.yoy_pct) !== null;
  });
  if (!natRows.length) natRows = nsc.filter(function (r) {
    return r.segment_code === "apartments_all" && num(r.yoy_pct) !== null;
  });
  natRows.sort(function (a, b) { return periodKey(a.period) - periodKey(b.period); });
  var nat = natRows.length ? natRows[natRows.length - 1] : null;
  var lat = narxLatest(), byCode = {};
  lat.rows.forEach(function (r) { byCode[r.region_code] = r; });
  var areasLat = latestRows((state.data.areas || []).filter(function (r) {
    return num(r.apt_mean_uzs_per_m2) !== null;
  }), "as_of");
  var sortedAreas = areasLat.rows.slice().sort(function (a, b) {
    return num(b.apt_mean_uzs_per_m2) - num(a.apt_mean_uzs_per_m2);
  });
  var priciest = sortedAreas[0], cheapest = sortedAreas[sortedAreas.length - 1];
  function medianBlock(label, row) {
    if (!row) return hlBlock(label, "—", esc(t("not_published")));
    return hlBlock(label, esc(fmtMln(num(row.median_uzs_per_m2))) +
      " <small>" + esc(t("per_m2")) + "</small>", esc(srcMeta(row)));
  }
  function areaBlock(label, row) {
    if (!row) return hlBlock(label, "—", esc(t("not_published")));
    return hlBlock(label + ": " + areaName(row),
      esc(fmtMln(num(row.apt_mean_uzs_per_m2))) + " <small>" + esc(t("per_m2")) +
      "</small>", esc(srcMeta(row, "as_of")));
  }
  var h = "<h1>Ochiq Uy</h1><div class=\"rule\"></div>" +
    '<p class="tagline">' + esc(t("tagline")) + "</p>";
  if (state.kaa) h += '<p class="notice">' + esc(t("kaa_notice")) + "</p>";
  h += '<div class="headlines">' +
    (nat ? hlBlock(t("hl_index"), esc(fmtPct(num(nat.yoy_pct))),
                   esc(segmentName(nat.segment_code, nat)) + " · " + esc(srcMeta(nat)))
         : hlBlock(t("hl_index"), "—", esc(t("not_published")))) +
    medianBlock(t("hl_national_median"), byCode.uz) +
    medianBlock(t("hl_tashkent_median"), byCode.tashkent_city) +
    areaBlock(t("hl_priciest"), priciest) +
    (cheapest && cheapest !== priciest ? areaBlock(t("hl_cheapest"), cheapest) : "") +
    "</div>";
  h += mapOrBars();
  h += '<div class="two-col"><div><h3>' + esc(t("is_title")) + "</h3><ul>" +
    ["is_1", "is_2", "is_3"].map(function (k) {
      return "<li>" + esc(t(k)) + "</li>";
    }).join("") + '</ul></div><div><h3>' + esc(t("isnot_title")) + "</h3><ul>" +
    ["isnot_1", "isnot_2", "isnot_3"].map(function (k) {
      return "<li>" + esc(t(k)) + "</li>";
    }).join("") + "</ul></div></div>";
  return h;
}

/* ---------- prices ---------- */
function pagePrices() {
  var h = "<h2>" + esc(t("prices_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("prices_intro")) + "</p>";
  /* NSC index */
  h += "<h3>" + esc(t("nsc_title")) + "</h3>" +
       '<p class="note">' + esc(t("nsc_note")) + "</p>";
  var nsc = (state.data.nsc || []).filter(function (r) {
    return num(r.index_level_2024eq100) !== null;
  });
  if (!nsc.length) h += notPublished();
  else {
    var segs = [];
    nsc.forEach(function (r) {
      if (segs.indexOf(r.segment_code) < 0) segs.push(r.segment_code);
    });
    if (!state.segment || segs.indexOf(state.segment) < 0)
      state.segment = segs.indexOf("national") >= 0 ? "national" : segs[0];
    h += '<div class="controls"><label>' + esc(t("choose_segment")) +
      '<select id="seg-select">' + segs.map(function (s) {
        var row = nsc.filter(function (r) { return r.segment_code === s; })[0];
        return '<option value="' + esc(s) + '"' +
          (s === state.segment ? " selected" : "") + ">" +
          esc(segmentName(s, row)) + "</option>";
      }).join("") + "</select></label></div>";
    var rows = nsc.filter(function (r) { return r.segment_code === state.segment; })
      .sort(function (a, b) { return periodKey(a.period) - periodKey(b.period); });
    h += lineChart(rows.map(function (r) {
      return { x: r.period, y: num(r.index_level_2024eq100) };
    }), { label: t("nsc_title") });
    var last = rows[rows.length - 1];
    if (last) h += '<div class="headlines">' +
      hlBlock(t("index_level"), esc(fmt(num(last.index_level_2024eq100), 1)),
              esc(srcMeta(last))) +
      hlBlock(t("yoy"), esc(fmtPct(num(last.yoy_pct))), esc(last.period)) +
      hlBlock(t("qoq"), esc(fmtPct(num(last.qoq_pct))), esc(last.period)) +
      "</div>";
  }
  /* NarxStat regions */
  h += "<h3>" + esc(t("narx_title")) + "</h3>" +
       '<p class="note">' + esc(t("narx_note")) + "</p>";
  var lat = narxLatest();
  if (!lat.rows.length) h += notPublished();
  else {
    h += barsFallback(lat);
    var sorted = lat.rows.slice().sort(function (a, b) {
      return num(b.median_uzs_per_m2) - num(a.median_uzs_per_m2);
    });
    h += table([
      { label: t("col_region") }, { label: t("col_median_m2"), num: true },
      { label: t("col_yoy"), num: true }, { label: t("col_qoq"), num: true },
      { label: t("col_houses_sotka"), num: true }
    ], sorted.map(function (r) {
      return "<tr><td>" + esc(regionName(r.region_code, r)) + "</td>" +
        '<td class="num">' + fmt(num(r.median_uzs_per_m2)) + "</td>" +
        '<td class="num">' + fmtPct(num(r.yoy_pct)) + "</td>" +
        '<td class="num">' + fmtPct(num(r.qoq_pct)) + "</td>" +
        '<td class="num">' + fmt(num(r.median_uzs_per_sotka_houses)) + "</td></tr>";
    }).join(""));
    h += '<p class="note">' + esc(srcMeta(lat.rows[0])) + "</p>";
  }
  /* 35 areas */
  h += "<h3>" + esc(t("areas_title")) + "</h3>" +
       '<p class="note">' + esc(t("areas_note")) + "</p>";
  var areasLat = latestRows(state.data.areas || [], "as_of");
  if (!areasLat.rows.length) h += notPublished();
  else {
    var asorted = areasLat.rows.slice().sort(function (a, b) {
      var va = num(a.apt_mean_uzs_per_m2), vb = num(b.apt_mean_uzs_per_m2);
      if (va === null) return 1;
      if (vb === null) return -1;
      return vb - va;
    });
    h += table([
      { label: t("col_area") }, { label: t("col_agglomeration") },
      { label: t("col_apt_mean"), num: true },
      { label: t("col_house_sotka"), num: true },
      { label: t("col_nonres"), num: true }
    ], asorted.map(function (r) {
      var agg = state.lang === "uz" || state.kaa || state.lang === "uz-Cyrl"
        ? (state.lang === "uz-Cyrl" ? toCyrl(r.agglomeration_en || "") : (r.agglomeration_en || ""))
        : (r.agglomeration_en || "");
      return "<tr><td>" + esc(areaName(r)) + "</td><td>" + esc(agg || "—") + "</td>" +
        '<td class="num">' + fmt(num(r.apt_mean_uzs_per_m2)) + "</td>" +
        '<td class="num">' + fmt(num(r.house_mean_uzs_per_sotka)) + "</td>" +
        '<td class="num">' + fmt(num(r.nonres_mean_uzs_per_m2)) + "</td></tr>";
    }).join(""));
    h += '<p class="note">' + esc(srcMeta(areasLat.rows[0], "as_of")) + "</p>";
  }
  /* Tashkent districts (UyScan) */
  h += tashkentBlock();
  /* CERR */
  h += "<h3>" + esc(t("cerr_title")) + "</h3>" +
       '<p class="note">' + esc(t("cerr_note")) + "</p>";
  var cerr = (state.data.cerr || []).slice().sort(function (a, b) {
    return periodKey(b.period) - periodKey(a.period) ||
           String(a.geography_en).localeCompare(String(b.geography_en));
  });
  if (!cerr.length) h += notPublished();
  else h += table([
      { label: t("col_period") }, { label: t("col_geography") },
      { label: t("col_segment") }, { label: t("col_value"), num: true },
      { label: t("col_yoy"), num: true }, { label: t("col_source") }
    ], cerr.map(function (r) {
      return "<tr><td>" + esc(r.period) + "</td><td>" + esc(geoLabel(r.geography_en)) +
        "</td><td>" + esc(cerrSegmentLabel(r.segment)) + '</td><td class="num">' +
        fmt(num(r.value), num(r.value) !== null && Math.abs(num(r.value)) < 100 ? 1 : 0) +
        ' <span class="meta">' + esc(unitLabel(r.unit)) + '</span></td><td class="num">' +
        fmtPct(num(r.yoy_pct)) + "</td><td>" + esc(shortSource(r.source)) +
        (r.basis ? '<div class="meta">' + esc(basisLabel(r.basis)) + "</div>" : "") +
        "</td></tr>";
    }).join(""));
  return h;
}
function bindPrices() {
  var sel = document.getElementById("seg-select");
  if (sel) sel.addEventListener("change", function () {
    state.segment = sel.value; render(false);
  });
  var rooms = document.getElementById("tash-rooms");
  if (rooms) rooms.addEventListener("change", function () {
    state.tashRooms = rooms.value; render(false);
  });
  var market = document.getElementById("tash-market");
  if (market) market.addEventListener("change", function () {
    state.tashMarket = market.value; render(false);
  });
}


/* ---------- Tashkent districts (UyScan aggregates) ---------- */
var MONTHS = {
  "uz": ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul",
         "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  "uz-Cyrl": ["январ", "феврал", "март", "апрел", "май", "июн", "июл",
              "август", "сентябр", "октябр", "ноябр", "декабр"],
  "ru": ["января", "февраля", "марта", "апреля", "мая", "июня", "июля",
         "августа", "сентября", "октября", "ноября", "декабря"],
  "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul",
         "Aug", "Sep", "Oct", "Nov", "Dec"]
};
function fmtDate(iso) {
  var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || "—");
  var mon = (MONTHS[state.lang] || MONTHS.en)[+m[2] - 1];
  var d = +m[3];
  if (state.lang === "uz") return m[1] + "-yil " + d + "-" + mon;
  if (state.lang === "uz-Cyrl") return m[1] + "-йил " + d + "-" + mon;
  if (state.lang === "ru") return d + " " + mon + " " + m[1] + " г.";
  return d + " " + mon + " " + m[1];
}
function districtName(row) {
  var key = "dist_" + String(row.scope || "").replace(/-/g, "_");
  var s = t(key);
  if (s !== key) return s;
  if (state.lang === "ru") return row.district_ru || row.district_en || row.scope;
  if (state.lang === "uz" || state.kaa) return row.district_uz || row.district_en || row.scope;
  return row.district_en || row.scope;
}
function tashkentBlock() {
  var h = "<h3>" + esc(t("tash_title")) + "</h3>" +
          '<p class="note">' + esc(t("tash_note")) + "</p>";
  var rows = state.data.uyscan || [];
  if (!rows.length) return h + notPublished();
  var lat = latestRows(rows, "date");
  var date = lat.period, dateLabel = fmtDate(date);
  var ageDays = Math.floor((Date.now() - Date.parse(date + "T00:00:00Z")) / 86400000);
  h += '<p class="asof">' + esc(t("tash_asof", { a: dateLabel })) +
       (ageDays > 14 ? "<br>" + esc(t("tash_stale")) : "") + "</p>";
  var roomOpts = [["all", "room_all"], ["1", "room_1"], ["2", "room_2"],
                  ["3", "room_3"], ["4+", "room_4p"]];
  var marketOpts = [["all", "market_all"], ["new", "market_new"],
                    ["secondary", "market_secondary"]];
  function opts(list, cur) {
    return list.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' +
        (o[0] === cur ? " selected" : "") + ">" + esc(t(o[1])) + "</option>";
    }).join("");
  }
  h += '<div class="controls"><label>' + esc(t("tash_rooms")) +
       '<select id="tash-rooms">' + opts(roomOpts, state.tashRooms) +
       "</select></label><label>" + esc(t("tash_market")) +
       '<select id="tash-market">' + opts(marketOpts, state.tashMarket) +
       "</select></label></div>";
  var slice = lat.rows.filter(function (r) {
    return r.rooms === state.tashRooms && r.market === state.tashMarket;
  });
  var city = slice.filter(function (r) { return r.scope === "city"; });
  var districts = slice.filter(function (r) { return r.scope !== "city"; })
    .sort(function (a, b) {
      return num(b.median_usd_per_m2) - num(a.median_usd_per_m2);
    });
  var ordered = city.concat(districts);
  var anySmall = ordered.some(function (r) { return num(r.listings) < 50; });
  h += table([
      { label: t("col_district") },
      { label: t("col_median_price_usd"), num: true },
      { label: t("col_median_m2_usd"), num: true },
      { label: t("col_band_m2"), num: true },
      { label: t("col_listings_n"), num: true }
    ], ordered.map(function (r) {
      var n = num(r.listings);
      var cls = (r.scope === "city" ? "city-row" : "") +
                (n !== null && n < 30 ? " smalln" : "");
      return "<tr" + (cls ? ' class="' + cls.trim() + '"' : "") + "><td>" +
        esc(districtName(r)) + '</td><td class="num">$' +
        fmt(num(r.median_price_usd)) + '</td><td class="num">$' +
        fmt(num(r.median_usd_per_m2)) + '</td><td class="num">$' +
        fmt(num(r.p25_usd_per_m2)) + "–$" + fmt(num(r.p75_usd_per_m2)) +
        '</td><td class="num">' + fmt(n) +
        (n !== null && n < 50 ? " *" : "") + "</td></tr>";
    }).join("")).replace('class="tablewrap"', 'class="tablewrap tashwrap"');
  if (anySmall) h += '<p class="note">' + esc(t("tash_smalln")) + "</p>";
  var cityAll = lat.rows.filter(function (r) {
    return r.scope === "city" && r.rooms === "all" && r.market === "all";
  })[0];
  var roomsSum = lat.rows.filter(function (r) {
    return r.scope === "city" && r.rooms !== "all" && r.market === "all";
  }).reduce(function (a, r) { return a + (num(r.listings) || 0); }, 0);
  var unknown = cityAll ? num(cityAll.listings) - roomsSum : 0;
  h += '<p class="note">' +
       esc(t("tash_attribution", { a: dateLabel })) + "<br>" +
       esc(t("tash_yangihayot")) +
       (unknown > 0 ? "<br>" + esc(t("tash_unknown_rooms", { a: fmt(unknown) })) : "") +
       "</p>";
  return h;
}

/* ---------- affordability ---------- */
function wageRegionCode(geo) {
  var g = String(geo || "").toLowerCase();
  if (/district/.test(g)) return null;
  if (/uzbekistan|national|republic of uzbekistan|country/.test(g) &&
      !/karakalpak/.test(g)) return "uz";
  if (/tashkent city|city of tashkent|^tashkent$/.test(g)) return "tashkent_city";
  if (/tashkent region/.test(g)) return "tashkent_region";
  if (/karakalpak/.test(g)) return "karakalpakstan";
  var codes = ["andijan", "bukhara", "jizzakh", "kashkadarya", "navoi",
               "namangan", "samarkand", "surkhandarya", "syrdarya", "fergana", "khorezm"];
  for (var i = 0; i < codes.length; i++)
    if (g.indexOf(codes[i]) >= 0) return codes[i];
  return null;
}
function latestWageByCode() {
  var out = {};
  (state.data.wages || []).forEach(function (r) {
    var code = wageRegionCode(r.geography_en);
    if (!code || num(r.mean_wage_uzs) === null) return;
    if (!out[code] || periodKey(r.period) > periodKey(out[code].period)) out[code] = r;
  });
  return out;
}
function pageAfford() {
  var h = "<h2>" + esc(t("afford_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("afford_intro")) + "</p>" +
          "<h3>" + esc(t("years_title")) + "</h3>" +
          '<p class="note">' + esc(t("years_note")) + "</p>";
  var lat = narxLatest(), byCode = {};
  lat.rows.forEach(function (r) { byCode[r.region_code] = r; });
  var wages = latestWageByCode();
  var codes = Object.keys(wages).filter(function (c) { return byCode[c]; });
  codes.sort(function (a, b) { return a === "uz" ? -1 : b === "uz" ? 1 : a.localeCompare(b); });
  if (!codes.length) h += notPublished();
  else {
    var anyMedian = codes.some(function (c) { return num(wages[c].median_wage_uzs) !== null; });
    var heads = [{ label: t("col_wage_geo") },
                 { label: t("col_mean_wage"), num: true }];
    if (anyMedian) heads.push({ label: t("col_median_wage"), num: true });
    heads.push({ label: t("col_years40"), num: true },
               { label: t("col_years60"), num: true });
    if (anyMedian) heads.push({ label: t("col_years40_med"), num: true },
                              { label: t("col_years60_med"), num: true });
    h += table(heads, codes.map(function (c) {
      var w = wages[c], price = num(byCode[c].median_uzs_per_m2);
      var mean = num(w.mean_wage_uzs), med = num(w.median_wage_uzs);
      function years(area, wage) {
        return (price !== null && wage) ? fmt(price * area / (12 * wage), 1) : "—";
      }
      var row = "<tr><td>" + esc(regionName(c, byCode[c])) +
        '<div class="meta">' + esc(t("wage_period")) + ": " + esc(w.period) +
        " · " + esc(t("price_period")) + ": " + esc(byCode[c].period) + "</div></td>" +
        '<td class="num">' + fmt(mean) + "</td>";
      if (anyMedian) row += '<td class="num">' + fmt(med) + "</td>";
      row += '<td class="num">' + years(40, mean) + '</td><td class="num">' +
             years(60, mean) + "</td>";
      if (anyMedian) row += '<td class="num">' + years(40, med) +
                            '</td><td class="num">' + years(60, med) + "</td>";
      return row + "</tr>";
    }).join(""));
    var w0 = wages[codes[0]];
    h += '<p class="note">' + esc(t("source")) + ": " + esc(shortSource(w0.source)) +
         " (" + esc(t("col_mean_wage")) + ") · " + esc(srcMeta(lat.rows[0])) + "</p>";
  }
  /* mortgage calculator */
  h += "<h3>" + esc(t("calc_title")) + "</h3>" +
       '<p class="note">' + esc(t("calc_note")) + "</p>";
  var rates = (state.data.rates || []).filter(function (r) {
    return num(r.rate_pct) !== null;
  }).sort(function (a, b) { return periodKey(a.period) - periodKey(b.period); });
  var bankRate = null;
  rates.forEach(function (r) {
    if (/own funds/i.test(r.funding_source_en || "")) bankRate = r;
  });
  if (!bankRate) rates.forEach(function (r) {
    if (/bank/i.test(r.funding_source_en || "") &&
        !/policy/i.test(r.funding_source_en || "")) bankRate = r;
  });
  if (!bankRate && rates.length) bankRate = rates[rates.length - 1];
  var defRate = bankRate ? num(bankRate.rate_pct) : 20;
  var tash = byCode.tashkent_city || byCode.uz;
  var defPrice = tash ? Math.round(num(tash.median_uzs_per_m2) * 60) : "";
  h += '<div class="calc"><div class="controls">' +
    '<label>' + esc(t("calc_price")) +
      '<input type="number" id="calc-price" min="0" step="1000000" value="' + defPrice + '"></label>' +
    '<label>' + esc(t("calc_down")) +
      '<input type="number" id="calc-down" min="0" max="95" step="1" value="20"></label>' +
    '<label>' + esc(t("calc_rate")) +
      '<input type="number" id="calc-rate" min="0" max="100" step="0.1" value="' + defRate + '"></label>' +
    '<label>' + esc(t("calc_term")) +
      '<input type="number" id="calc-term" min="1" max="40" step="1" value="15"></label>' +
    "</div>";
  if (tash) h += '<p class="note">' + esc(t("calc_price_hint", {
    a: regionName(tash.region_code, tash), b: tash.period })) + "</p>";
  h += '<p class="note">' + esc(bankRate
    ? t("calc_rate_from", { a: (bankRate.funding_source_en || "") + ", " +
        shortSource(bankRate.source), b: bankRate.period })
    : t("calc_rate_example")) + "</p>";
  h += '<div class="calc-out" id="calc-out"></div></div>';
  return h;
}
function bindCalc() {
  var ids = ["calc-price", "calc-down", "calc-rate", "calc-term"];
  var els = ids.map(function (id) { return document.getElementById(id); });
  if (!els[0]) return;
  var wages = latestWageByCode();
  var wageRow = wages.uz || wages.tashkent_city || null;
  function out(label, valueHtml, meta) {
    return '<div><span class="lab">' + esc(label) + "</span><strong>" +
           valueHtml + "</strong>" +
           (meta ? '<span class="meta">' + meta + "</span>" : "") + "</div>";
  }
  function update() {
    var price = num(els[0].value), downPct = num(els[1].value),
        rate = num(els[2].value), term = num(els[3].value);
    var box = document.getElementById("calc-out");
    if (price === null || downPct === null || rate === null || term === null ||
        price <= 0 || downPct < 0 || downPct >= 100 || term <= 0) {
      box.innerHTML = '<p class="note">' + esc(t("calc_enter")) + "</p>";
      return;
    }
    var loan = price * (1 - downPct / 100);
    var monthly = monthlyPayment(loan, rate, term);
    if (monthly === null) {
      box.innerHTML = '<p class="note">' + esc(t("calc_enter")) + "</p>";
      return;
    }
    var total = monthly * Math.round(term * 12);
    var h = out(t("calc_monthly"), esc(fmt(monthly)) +
                " <small>" + esc(t("per_month")) + "</small>") +
            out(t("calc_loan"), esc(fmt(loan)) + " <small>" + esc(t("uzs")) + "</small>") +
            out(t("calc_interest"), esc(fmt(total - loan)) +
                " <small>" + esc(t("uzs")) + "</small>") +
            out(t("calc_total"), esc(fmt(total)) + " <small>" + esc(t("uzs")) + "</small>");
    if (wageRow && num(wageRow.mean_wage_uzs)) {
      var share = monthly / num(wageRow.mean_wage_uzs) * 100;
      h += out(t("calc_wage_share"), esc(fmt(share, 1)) + "%",
               esc(regionName(wageRegionCode(wageRow.geography_en))) + " · " +
               esc(wageRow.period) + " · " + esc(shortSource(wageRow.source)));
    }
    box.innerHTML = h;
  }
  els.forEach(function (el) { el.addEventListener("input", update); });
  update();
}

/* ---------- rent & yield ---------- */
function currencyOf(unit) {
  var u = String(unit || "").toLowerCase();
  if (/usd|\$|dollar/.test(u)) return "USD";
  if (/uzs|so'?m|сум|сўм/.test(u)) return "UZS";
  return null;
}
function perM2(unit) { return /m2|m²|кв\.?\s*м|м²/.test(String(unit || "").toLowerCase()); }
function geoKey(geo) {
  var code = wageRegionCode(geo);
  if (code) return code;
  return String(geo || "").toLowerCase().trim();
}
function periodGapQuarters(a, b) {
  function months(p) {
    var k = periodKey(p);
    return Math.floor(k / 10000) * 12 + Math.floor((k % 10000) / 100);
  }
  return Math.abs(months(a) - months(b)) / 3;
}
function pageRent() {
  var h = "<h2>" + esc(t("rent_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("rent_intro")) + "</p>" +
          "<h3>" + esc(t("rent_levels")) + "</h3>";
  var rents = (state.data.rents || []).slice().sort(function (a, b) {
    return periodKey(b.period) - periodKey(a.period);
  });
  var cerrRent = (state.data.cerr || []).filter(function (r) {
    return /rent|arenda|ijara/i.test(r.segment || "");
  });
  if (!rents.length && !cerrRent.length) h += notPublished();
  else if (rents.length) {
    h += table([
      { label: t("col_period") }, { label: t("col_geography") },
      { label: t("col_rent"), num: true }, { label: t("col_yoy"), num: true },
      { label: t("col_source") }
    ], rents.map(function (r) {
      return "<tr><td>" + esc(r.period) + "</td><td>" + esc(geoLabel(r.geography_en)) +
        '</td><td class="num">' + fmt(num(r.rent_value),
          num(r.rent_value) !== null && Math.abs(num(r.rent_value)) < 100 ? 1 : 0) +
        ' <span class="meta">' + esc(unitLabel(r.unit)) + '</span></td><td class="num">' +
        fmtPct(num(r.yoy_pct)) + "</td><td>" + esc(shortSource(r.source)) +
        (r.basis ? '<div class="meta">' + esc(basisLabel(r.basis)) + "</div>" : "") +
        "</td></tr>";
    }).join(""));
  }
  /* yield: match rent per m2 with price per m2, same geography+currency,
     periods within 4 quarters. Otherwise levels only, with the reason. */
  h += "<h3>" + esc(t("yield_title")) + "</h3>" +
       '<p class="note">' + esc(t("yield_note")) + "</p>";
  var rentCands = rents.filter(function (r) {
    return num(r.rent_value) !== null && perM2(r.unit) && currencyOf(r.unit);
  }).map(function (r) {
    return { geo: geoKey(r.geography_en), geoLabel: geoLabel(r.geography_en),
             value: num(r.rent_value), unit: r.unit, period: r.period,
             source: r.source };
  }).concat(cerrRent.filter(function (r) {
    return num(r.value) !== null && perM2(r.unit) && currencyOf(r.unit);
  }).map(function (r) {
    return { geo: geoKey(r.geography_en), geoLabel: geoLabel(r.geography_en),
             value: num(r.value), unit: r.unit, period: r.period, source: r.source };
  }));
  var lat = narxLatest();
  var priceCands = lat.rows.map(function (r) {
    return { geo: r.region_code, geoLabel: regionName(r.region_code, r),
             value: num(r.median_uzs_per_m2), unit: "UZS/m2",
             period: r.period, source: r.source };
  }).concat((state.data.cerr || []).filter(function (r) {
    return !/rent|arenda|ijara/i.test(r.segment || "") &&
           num(r.value) !== null && perM2(r.unit) && currencyOf(r.unit);
  }).map(function (r) {
    return { geo: geoKey(r.geography_en), geoLabel: geoLabel(r.geography_en),
             value: num(r.value), unit: r.unit, period: r.period, source: r.source };
  }));
  var yields = [];
  rentCands.forEach(function (rc) {
    var best = null, bestGap = Infinity;
    priceCands.forEach(function (pc) {
      if (pc.geo !== rc.geo || currencyOf(pc.unit) !== currencyOf(rc.unit)) return;
      var gap = periodGapQuarters(rc.period, pc.period);
      if (gap < bestGap) { bestGap = gap; best = pc; }
    });
    if (best && bestGap <= 4 && best.value > 0) {
      yields.push({ rent: rc, price: best,
                    y: 12 * rc.value / best.value * 100 });
    }
  });
  yields.sort(function (a, b) {
    return periodKey(b.rent.period) - periodKey(a.rent.period);
  });
  var seenGeo = {};
  yields = yields.filter(function (y) {
    if (seenGeo[y.rent.geo]) return false;
    seenGeo[y.rent.geo] = true;
    return true;
  });
  if (!yields.length) h += '<p class="note">' + esc(t("yield_none")) + "</p>";
  else h += table([
      { label: t("col_geography") }, { label: t("col_yield"), num: true },
      { label: t("col_source") }
    ], yields.map(function (y) {
      return "<tr><td>" + esc(y.price.geoLabel) + '</td><td class="num">' +
        fmt(y.y, 1) + '%</td><td><span class="meta">' +
        esc(t("yield_inputs", {
          a: fmt(y.rent.value, Math.abs(y.rent.value) < 100 ? 1 : 0) + " " + unitLabel(y.rent.unit),
          b: y.rent.period + ", " + shortSource(y.rent.source),
          c: fmt(y.price.value, Math.abs(y.price.value) < 10000 ? 0 : 0) + " " + unitLabel(y.price.unit),
          d: y.price.period + ", " + shortSource(y.price.source)
        })) + "</span></td></tr>";
    }).join(""));
  return h;
}

/* ---------- market context ---------- */
function pageContext() {
  var h = "<h2>" + esc(t("context_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("context_intro")) + "</p>";
  var rows = state.data.context || [];
  if (!rows.length) return h + notPublished();
  var groups = {}, order = [];
  rows.forEach(function (r) {
    var k = r.indicator_code || r.indicator_en;
    if (!groups[k]) { groups[k] = []; order.push(k); }
    groups[k].push(r);
  });
  var headline = order.filter(function (k) {
    return !/^transactions_(cbu|cerr)_/.test(k);
  });
  h += '<div class="statgrid">' + headline.map(function (k) {
    var g = groups[k].slice().sort(function (a, b) {
      return periodKey(a.period) - periodKey(b.period);
    });
    var last = g[g.length - 1];
    var name = indicatorName(k, last);
    var v = num(last.value);
    var valHtml = v !== null
      ? esc(fmtBig(v)) + " <small>" + esc(unitLabel(last.unit)) + "</small>"
      : esc(fmtPct(num(last.yoy_pct)));
    var gran = function (p) {
      return /Q[1-4]/i.test(p) ? "q" : /^\d{4}-\d{2}$/.test(p) ? "m"
        : /^\d{4}$/.test(p) ? "y" : "x";
    };
    var sameGran = g.every(function (r) { return gran(r.period) === gran(g[0].period); });
    return '<div class="stat"><span class="lab">' + esc(name) + "</span>" +
      "<strong>" + valHtml + "</strong>" +
      '<span class="meta">' + esc(t("latest_value")) + ": " + esc(last.period) +
      (num(last.yoy_pct) !== null ? " · " + fmtPct(num(last.yoy_pct)) + " " + esc(t("yoy")) : "") +
      "<br>" + esc(shortSource(last.source)) +
      (last.basis ? " · " + esc(basisLabel(last.basis)) : "") + "</span>" +
      (sameGran ? sparkline(g.map(function (r) {
        return { x: r.period, y: num(r.value) };
      })) : "") +
      "</div>";
  }).join("") + "</div>";
  h += table([
    { label: t("col_indicator") }, { label: t("col_period") },
    { label: t("col_value"), num: true }, { label: t("col_yoy"), num: true },
    { label: t("col_source") }
  ], rows.slice().sort(function (a, b) {
    return String(a.indicator_code).localeCompare(String(b.indicator_code)) ||
           periodKey(b.period) - periodKey(a.period);
  }).map(function (r) {
    var name = indicatorName(r.indicator_code, r);
    var v = num(r.value);
    return "<tr><td>" + esc(name) + "</td><td>" + esc(r.period) +
      '</td><td class="num">' + esc(fmtBig(v)) +
      ' <span class="meta">' + esc(unitLabel(r.unit)) + '</span></td><td class="num">' +
      fmtPct(num(r.yoy_pct)) + "</td><td>" + esc(r.source || "") +
      (r.basis ? '<div class="meta">' + esc(basisLabel(r.basis)) + "</div>" : "") +
      "</td></tr>";
  }).join(""));
  return h;
}

/* ---------- estimator (Tashkent range, from UyScan aggregates) ---------- */
function roomLabel(rooms) {
  var map = { "all": "room_all", "1": "room_1", "2": "room_2",
              "3": "room_3", "4+": "room_4p" };
  return t(map[rooms] || "room_all");
}
function marketLabel(market) {
  var map = { "all": "market_all", "new": "market_new",
              "secondary": "market_secondary" };
  return t(map[market] || "market_all");
}
function pageEstimator() {
  var h = "<h2>" + esc(t("est_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("est_intro")) + "</p>";
  var rows = state.data.uyscan || [];
  if (!rows.length) return h + notPublished();
  var lat = latestRows(rows, "date");
  var date = lat.period, dateLabel = fmtDate(date);
  var ageDays = Math.floor((Date.now() - Date.parse(date + "T00:00:00Z")) / 86400000);
  h += '<p class="asof">' + esc(t("tash_asof", { a: dateLabel })) +
       (ageDays > 14 ? "<br>" + esc(t("tash_stale")) : "") + "</p>";
  /* district options: city first, then districts by median $/m2 desc */
  var allAll = lat.rows.filter(function (r) {
    return r.rooms === "all" && r.market === "all";
  });
  var cityRow = allAll.filter(function (r) { return r.scope === "city"; })[0];
  var districtRows = allAll.filter(function (r) { return r.scope !== "city"; })
    .sort(function (a, b) {
      return num(b.median_usd_per_m2) - num(a.median_usd_per_m2);
    });
  var scopeRows = (cityRow ? [cityRow] : []).concat(districtRows);
  if (!scopeRows.some(function (r) { return r.scope === state.estScope; }))
    state.estScope = scopeRows.length ? scopeRows[0].scope : "city";
  function opts(list, cur) {
    return list.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' +
        (o[0] === cur ? " selected" : "") + ">" + esc(o[1]) + "</option>";
    }).join("");
  }
  var area = Math.min(200, Math.max(20, num(state.estArea) || 65));
  h += '<div class="calc"><div class="controls">' +
    "<label>" + esc(t("est_district")) + '<select id="est-scope">' +
      opts(scopeRows.map(function (r) {
        return [r.scope, districtName(r)];
      }), state.estScope) + "</select></label>" +
    "<label>" + esc(t("tash_rooms")) + '<select id="est-rooms">' +
      opts([["all", roomLabel("all")], ["1", roomLabel("1")],
            ["2", roomLabel("2")], ["3", roomLabel("3")],
            ["4+", roomLabel("4+")]], state.estRooms) + "</select></label>" +
    "<label>" + esc(t("tash_market")) + '<select id="est-market">' +
      opts([["all", marketLabel("all")], ["new", marketLabel("new")],
            ["secondary", marketLabel("secondary")]],
           state.estMarket) + "</select></label>" +
    "<label>" + esc(t("est_area")) +
      '<span class="area-inputs">' +
      '<input type="range" id="est-area-range" min="20" max="200" step="1" value="' +
        area + '" aria-label="' + esc(t("est_area")) + '">' +
      '<input type="number" id="est-area-num" min="20" max="200" step="1" value="' +
        area + '" aria-label="' + esc(t("est_area")) + '">' +
      "</span></label>" +
    "</div>" +
    '<div class="est-out" id="est-out"></div></div>';
  h += "<h3>" + esc(t("est_how_title")) + '</h3><div class="prose"><p>' +
       esc(t("est_how_1")) + "</p><p>" + esc(t("est_how_2")) + "</p></div>";
  h += "<h3>" + esc(t("est_limits_title")) + '</h3><div class="prose"><p>' +
       esc(t("est_limits")) + "</p></div>";
  h += "<h3>" + esc(t("est_next_title")) + '</h3><div class="prose"><p>' +
       esc(t("est_next")) + "</p></div>";
  h += '<p class="note">' + esc(t("tash_attribution", { a: dateLabel })) + "</p>";
  return h;
}
function bindEstimator() {
  var scope = document.getElementById("est-scope");
  if (!scope) return;
  var rooms = document.getElementById("est-rooms"),
      market = document.getElementById("est-market"),
      range = document.getElementById("est-area-range"),
      numEl = document.getElementById("est-area-num"),
      box = document.getElementById("est-out");
  var rows = latestRows(state.data.uyscan || [], "date").rows;
  function update() {
    state.estScope = scope.value;
    state.estRooms = rooms.value;
    state.estMarket = market.value;
    var area = num(numEl.value);
    if (area === null) area = num(range.value) || 65;
    area = Math.min(200, Math.max(20, area));
    state.estArea = area;
    var picked = pickSlice(rows, state.estScope, state.estRooms, state.estMarket);
    var est = picked ? estimateRange(picked.row, area) : null;
    if (!est) {
      box.innerHTML = '<p class="note">' + esc(t("section_not_published")) + "</p>";
      return;
    }
    var row = picked.row;
    var sliceName = districtName(row) + " · " + roomLabel(row.rooms) +
                    " · " + marketLabel(row.market);
    var grey = est.tier === "caution" ? " est-caution" : "";
    var h = '<div class="est-range' + grey + '">' +
      '<span class="lab">' + esc(t("est_range_label")) + "</span>" +
      "<strong>$" + fmt(est.lo) + " – $" + fmt(est.hi) + "</strong>" +
      '<span class="meta">' + esc(t("est_median_label")) + ": $" +
        fmt(est.median) + " · $" + fmt(est.p25) + "–$" + fmt(est.p75) +
        "/m²</span></div>";
    h += '<div class="calc-out' + grey + '">' +
      "<div><span class=\"lab\">" + esc(t("est_conf_label")) + "</span><strong>" +
        esc(t("est_conf_" + est.tier)) + "</strong></div>" +
      "<div><span class=\"lab\">" + esc(t("col_listings_n")) + "</span><strong>" +
        fmt(est.n) + "</strong></div>" +
      "</div>";
    h += '<p class="note">' + esc(t("est_slice", { a: sliceName })) +
         " · " + esc(t("est_listings", { a: fmt(est.n) })) +
         (est.typicalArea !== null
           ? " · " + esc(t("est_typical_area",
               { a: fmt(est.typicalArea, est.typicalArea % 1 ? 1 : 0) }))
           : "") + "</p>";
    if (picked.fallback !== "none")
      h += '<p class="notice">' +
           esc(t("est_fallback_" + picked.fallback,
                 { a: fmt(picked.exactN) })) + "</p>";
    if (est.tier === "caution")
      h += '<p class="notice">' + esc(t("est_caution")) + "</p>";
    box.innerHTML = h;
  }
  [scope, rooms, market].forEach(function (el) {
    el.addEventListener("change", update);
  });
  range.addEventListener("input", function () {
    numEl.value = range.value; update();
  });
  numEl.addEventListener("input", function () {
    var v = num(numEl.value);
    if (v !== null) range.value = Math.min(200, Math.max(20, v));
    update();
  });
  numEl.addEventListener("change", function () {
    numEl.value = state.estArea; range.value = state.estArea; update();
  });
  update();
}

/* ---------- about / methodology ---------- */
function pageAbout() {
  var h = "<h2>" + esc(t("about_title")) + '</h2><div class="rule"></div>' +
          '<p class="intro">' + esc(t("about_intro")) + "</p>";
  h += "<h3>" + esc(t("caveat_title")) + '</h3><div class="prose"><p>' +
       esc(t("caveat_asking")) + "</p><p>" + esc(t("caveat_geo")) +
       "</p><p>" + esc(t("caveat_missing")) + "</p></div>";
  h += "<h3>" + esc(t("sources_title")) + "</h3>";
  var srcs = [
    ["NSC SIAT 4724 / 4726", "src_nsc", "https://siat.stat.uz/data/4724/?lang=en"],
    ["NarxStat", "src_narx", "https://narx.stat.uz/"],
    ["CBU", "src_cbu", "https://cbu.uz/en/press_center/calendar-publications/"],
    ["CERR", "src_cerr", "https://review.uz/"],
    ["Cadastre / Urbanization", "src_cadastre", null],
    ["UyScan", "src_uyscan", "https://uyscan.uz/en/data/"],
    ["NSC wages", "src_wages", "https://siat.stat.uz/"],
    ["CBU mortgage rates", "src_mortgage", "https://cbu.uz/en/"]
  ];
  h += srcs.map(function (s) {
    return '<div class="srcitem"><h3>' +
      (s[2] ? '<a href="' + s[2] + '" rel="noopener">' + esc(s[0]) + "</a>" : esc(s[0])) +
      "</h3><p>" + esc(t(s[1])) + "</p></div>";
  }).join("");
  h += "<h3>" + esc(t("licence_title")) + '</h3><div class="prose"><p>' +
       esc(t("licence_text")) + "</p></div>";
  h += "<h3>" + esc(t("downloads_title")) + "</h3>" +
       '<p class="note">' + esc(t("downloads_note")) + "</p>";
  var labels = {
    nsc: "nsc_index.csv", narx: "narxstat_regions.csv", areas: "areas35.csv",
    cerr: "cerr_levels.csv", rents: "rents.csv", context: "market_context.csv",
    wages: "wages.csv", rates: "mortgage_rates.csv",
    uyscan: "uyscan_districts.csv",
    dictionary: t("dictionary") + " (dictionary.csv)", geo: "regions.geojson"
  };
  var links = Object.keys(FILES).map(function (k) {
    if (state.present[k])
      return '<a href="' + FILES[k] + '" download>' + esc(labels[k]) + "</a>";
    return '<span class="meta">' + esc(labels[k]) + " — " +
           esc(t("not_published")) + "</span>";
  });
  h += '<p class="downloads">' + links.join(" · ") + "</p>";
  return h;
}

/* ---------- render + load ---------- */
var PAGES_FN = { home: pageHome, prices: pagePrices, afford: pageAfford,
                 rent: pageRent, context: pageContext,
                 estimator: pageEstimator, about: pageAbout };
function render(scrollTop) {
  renderChrome();
  var app = document.getElementById("app");
  if (!state.loaded) {
    app.innerHTML = "<h1>Ochiq Uy</h1><div class=\"rule\"></div>" +
      '<p class="tagline">' + esc(t("tagline")) + "</p>" +
      '<p class="note">' + esc(t("loading")) + "</p>";
    return;
  }
  var titles = { home: "Ochiq Uy" };
  document.title = titles[state.page] ||
    (t("nav_" + state.page) + " — Ochiq Uy");
  app.innerHTML = PAGES_FN[state.page]();
  if (state.page === "home") bindMap();
  if (state.page === "prices") bindPrices();
  if (state.page === "afford") bindCalc();
  if (state.page === "estimator") bindEstimator();
  if (scrollTop !== false) window.scrollTo(0, 0);
}
function load() {
  parseRoute();
  render();
  var jobs = Object.keys(FILES).map(function (k) {
    return fetch(FILES[k]).then(function (res) {
      if (!res.ok) throw new Error(res.status);
      return res.text();
    }).then(function (text) {
      state.present[k] = true;
      state.data[k] = (k === "geo") ? JSON.parse(text) : parseCSV(text);
    }).catch(function () {
      state.present[k] = false;
      state.data[k] = (k === "geo") ? null : [];
    });
  });
  Promise.all(jobs).then(function () {
    state.loaded = true;
    render(false);
  });
}
window.addEventListener("hashchange", function () { parseRoute(); render(); });
window.addEventListener("popstate", function () { parseRoute(); render(); });
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", load);
else load();
})();
