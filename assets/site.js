/* Menu, photo viewer, contour background and the drought explorer. No libraries needed. */
(function () {
  "use strict";

  /* ---- Mobile menu ---- */
  const btn = document.querySelector(".menu-btn");
  const nav = document.querySelector(".nav");
  if (btn && nav) {
    btn.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
    });
  }

  /* ---- Photo viewer ---- */
  const dlg = document.querySelector("dialog");
  if (dlg) {
    document.querySelectorAll("[data-photo]").forEach((b) => {
      b.addEventListener("click", () => {
        const img = b.querySelector("img");
        dlg.querySelector("img").src = img.src;
        dlg.querySelector("img").alt = img.alt;
        dlg.querySelector("p").textContent = b.querySelector(".cap").textContent;
        dlg.showModal();
      });
    });
    dlg.querySelector("button").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  }

  /* ---- Topographic contours behind the page titles (decorative) ---- */
  const height = (x, y) =>
    Math.sin(x * 1.1 + 0.6) * Math.cos(y * 1.4 - 0.4) +
    0.55 * Math.sin(x * 2.3 - y * 1.7 + 1.9) +
    0.3 * Math.cos(x * 3.9 + y * 3.1);

  function contours(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    const c = canvas.getContext("2d");
    c.scale(dpr, dpr);
    const s = 8, k = 1 / 210;
    for (let n = -8; n <= 8; n++) {
      const lv = n * 0.2;
      c.beginPath();
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          const a = height(x * k, y * k) - lv, b = height((x + s) * k, y * k) - lv;
          const d = height((x + s) * k, (y + s) * k) - lv, e = height(x * k, (y + s) * k) - lv;
          const p = [];
          if (a * b < 0) p.push([x + s * a / (a - b), y]);
          if (b * d < 0) p.push([x + s, y + s * b / (b - d)]);
          if (e * d < 0) p.push([x + s * e / (e - d), y + s]);
          if (a * e < 0) p.push([x, y + s * a / (a - e)]);
          for (let i = 0; i + 1 < p.length; i += 2) { c.moveTo(...p[i]); c.lineTo(...p[i + 1]); }
        }
      }
      c.strokeStyle = n % 4 === 0 ? "rgba(140,190,198,.30)" : "rgba(140,190,198,.13)";
      c.lineWidth = 1;
      c.stroke();
    }
  }
  const canvases = [...document.querySelectorAll("canvas.contours")];
  const drawAll = () => canvases.forEach(contours);
  drawAll();
  let timer;
  window.addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(drawAll, 120); });

  /* ---- Drought explorer: SPI from a gamma distribution ---- */
  const tool = document.getElementById("spi-tool");
  if (!tool) return;

  const G = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  function lnGamma(z) {
    let y = z, t = z + 5.5, sum = 1.000000000190015;
    t -= (z + 0.5) * Math.log(t);
    for (const g of G) sum += g / ++y;
    return -t + Math.log(2.5066282746310005 * sum / z);
  }
  /* Regularised lower incomplete gamma function P(a, x) */
  function gammaP(a, x) {
    if (x <= 0) return 0;
    const f = Math.exp(-x + a * Math.log(x) - lnGamma(a));
    if (x < a + 1) {
      let sum = 1 / a, del = sum, ap = a;
      for (let i = 0; i < 500; i++) { del *= x / ++ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; }
      return sum * f;
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const m = d * c; h *= m; if (Math.abs(m - 1) < 1e-12) break;
    }
    return 1 - f * h;
  }
  const normCdf = (z) => { const p = gammaP(0.5, z * z / 2) / 2; return z < 0 ? 0.5 - p : 0.5 + p; };
  function bisect(fn, target, lo, hi) {
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (fn(m) < target) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /* Classes after McKee et al. (1993) */
  const classes = [
    [-2, "Extremely dry", "#8f3405"], [-1.5, "Severely dry", "#c8641b"], [-1, "Moderately dry", "#eeb07c"],
    [1, "Near normal", "#dde6e7"], [1.5, "Moderately wet", "#9fcdd4"], [2, "Very wet", "#4c9cab"], [Infinity, "Extremely wet", "#0f6577"]
  ];
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  const svg = $("spi-chart");
  const make = (t, a, text) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, a[k]);
    if (text !== undefined) e.textContent = text;
    svg.appendChild(e);
  };

  function update() {
    const mean = +$("mean").value, cv = +$("cv").value / 100, rain = +$("rain").value;
    $("mean-out").value = mean + " mm"; $("cv-out").value = Math.round(cv * 100) + "%"; $("rain-out").value = rain + " mm";
    const shape = 1 / (cv * cv), scale = mean / shape;
    const cdf = (x) => gammaP(shape, x / scale);
    const p = cdf(rain);
    const spi = bisect(normCdf, p, -5, 5);
    const i = classes.findIndex((c, j) => j < 3 ? spi <= c[0] : spi < c[0]);
    $("verdict").textContent = classes[i][1];
    const shown = spi <= -4 ? "below \u22124" : spi >= 4 ? "above 4" : (spi < 0 ? "\u2212" : "") + Math.abs(spi).toFixed(2);
    const dep = Math.round((rain / mean - 1) * 100);
    const tail = Math.min(p, 1 - p), dry = p < 0.5;
    const yrs = 1 / tail;
    $("detail").textContent = "SPI " + shown + ". Rainfall is " +
      (dep === 0 ? "at the average" : Math.abs(dep) + "% " + (dep < 0 ? "below" : "above") + " average") +
      ". A season this " + (dry ? "dry" : "wet") + " or " + (dry ? "drier" : "wetter") + " would be expected " +
      (yrs > 1000 ? "less than once in 1,000" : "about once in " + (yrs < 10 ? yrs.toFixed(1) : Math.round(yrs))) + " years.";

    svg.textContent = "";
    const W = 620, H = 270, base = 222, max = 2000;
    const X = (r) => r / max * W;
    const pdf = (x) => x <= 0 ? 0 : Math.exp((shape - 1) * Math.log(x / scale) - x / scale - lnGamma(shape)) / scale;
    const top = pdf(Math.max(1, (shape - 1) * scale));
    const Y = (d) => base - d / top * 180;
    let lo = 0;
    classes.forEach((c) => {
      const hi = c[0] === Infinity ? max : Math.min(max, bisect(cdf, normCdf(c[0]), 0, 6000));
      if (hi > lo) {
        let path = "M" + X(lo) + " " + base;
        for (let j = 0; j <= 40; j++) { const r = lo + (hi - lo) * j / 40; path += "L" + X(r).toFixed(1) + " " + Y(pdf(r)).toFixed(1); }
        make("path", { d: path + "L" + X(hi) + " " + base + "Z", fill: c[2] });
      }
      lo = Math.max(lo, hi);
    });
    make("line", { x1: 0, x2: W, y1: base, y2: base, stroke: "#50666d" });
    [0, 500, 1000, 1500, 2000].forEach((r) => make("text", { x: X(r), y: base + 20, "text-anchor": r === 0 ? "start" : r === max ? "end" : "middle" }, r));
    make("text", { x: W / 2, y: base + 42, "text-anchor": "middle" }, "Seasonal rainfall (mm)");
    make("line", { x1: X(rain), x2: X(rain), y1: 22, y2: base, stroke: "#12262c", "stroke-width": 2 });
    make("text", { x: X(rain), y: 14, "text-anchor": rain > 1750 ? "end" : rain < 250 ? "start" : "middle" }, "This season");
  }
  ["mean", "cv", "rain"].forEach((id) => $(id).addEventListener("input", update));
  update();
})();
