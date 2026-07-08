(() => {
  "use strict";

  const canvas = document.getElementById("wheel");
  const ctx = canvas.getContext("2d");
  const dotsLayer = document.getElementById("pixelDots");
  const paletteEl = document.getElementById("palette");
  const baseSwatch = document.getElementById("baseSwatch");
  const baseHexEl = document.getElementById("baseHex");
  const baseHslEl = document.getElementById("baseHsl");
  const toast = document.getElementById("toast");
  const schemeButtons = [...document.querySelectorAll(".seg-btn")];
  const root = document.documentElement;

  const SCHEMES = {
    analogous:     { label: "Analogous",     offsets: [-30, 0, 30] },
    complementary: { label: "Complementary", offsets: [0, 180] },
    triadic:       { label: "Triadic",       offsets: [0, 120, 240] },
    rectangle:     { label: "Rectangle",     offsets: [0, 60, 180, 240] },
  };

  let state = {
    hue: 200,        // 0-360
    sat: 0.7,         // 0-1
    scheme: "analogous",
  };

  // ---------- color math ----------

  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r, g, b;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255),
    ];
  }

  function rgbToHex([r, g, b]) {
    return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  // approximate HSL readout for the info line (value fixed at 1 -> lightness derived from HSV)
  function hsvToHslReadout(h, s, v) {
    const l = v * (1 - s / 2);
    const sl = (l === 0 || l === 1) ? 0 : (v - l) / Math.min(l, 1 - l);
    return { h: Math.round(h), s: Math.round(sl * 100), l: Math.round(l * 100) };
  }

  // ---------- wheel rendering ----------

  let radius, cx, cy, dpr;

  function sizeCanvas() {
    dpr = window.devicePixelRatio || 1;
    const cssSize = canvas.getBoundingClientRect().width || 320;
    canvas.width = cssSize * dpr;
    canvas.height = cssSize * dpr;
    cx = canvas.width / 2;
    cy = canvas.height / 2;
    radius = canvas.width / 2;
    drawWheel();
  }

  function drawWheel() {
    const img = ctx.createImageData(canvas.width, canvas.height);
    const data = img.data;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * canvas.width + x) * 4;
        if (dist <= radius) {
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          const hue = (angle + 360) % 360;
          const sat = Math.min(dist / radius, 1);
          const [r, g, b] = hsvToRgb(hue, sat, 1);
          data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
        } else {
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- dots on wheel ----------

  function polarToCss(hue, sat) {
    // returns css-space (unscaled) x/y percentages within the wheel element
    const rad = (hue * Math.PI) / 180;
    const r = sat * 50; // percent of half-width
    const x = 50 + r * Math.cos(rad);
    const y = 50 + r * Math.sin(rad);
    return { x, y };
  }

  function renderDots(colors) {
    dotsLayer.innerHTML = "";
    colors.forEach((c, i) => {
      const { x, y } = polarToCss(c.hue, state.sat);
      const dot = document.createElement("div");
      dot.className = "px-dot" + (i === 0 ? " is-base" : "");
      dot.style.left = x + "%";
      dot.style.top = y + "%";
      dot.style.background = c.hex;
      dotsLayer.appendChild(dot);
    });
  }

  // ---------- palette computation + render ----------

  function computePalette() {
    const scheme = SCHEMES[state.scheme];
    return scheme.offsets.map(offset => {
      const hue = (state.hue + offset + 360) % 360;
      const rgb = hsvToRgb(hue, state.sat, 1);
      return { hue, rgb, hex: rgbToHex(rgb) };
    });
  }

  function renderPalette() {
    const colors = computePalette();

    // update dynamic accent to match base color
    root.style.setProperty("--live", colors[0].hex);
    root.style.setProperty("--live-dim", colors[0].hex + "55");

    baseSwatch.style.background = colors[0].hex;
    baseHexEl.textContent = colors[0].hex.toUpperCase();
    const { h, s, l } = hsvToHslReadout(state.hue, state.sat, 1);
    baseHslEl.textContent = `H ${h} · S ${s}% · L ${l}%`;

    paletteEl.innerHTML = "";
    colors.forEach(c => {
      const btn = document.createElement("button");
      btn.className = "chip";
      btn.style.background = c.hex;
      btn.setAttribute("aria-label", `Copy ${c.hex}`);
      const label = document.createElement("span");
      label.className = "chip-label";
      label.textContent = c.hex.toUpperCase();
      btn.appendChild(label);
      btn.addEventListener("click", () => copyToClipboard(c.hex.toUpperCase()));
      paletteEl.appendChild(btn);
    });

    renderDots(colors);
  }

  function copyToClipboard(text) {
    const done = () => {
      toast.textContent = `copied ${text}`;
      toast.classList.add("is-visible");
      clearTimeout(copyToClipboard._t);
      copyToClipboard._t = setTimeout(() => toast.classList.remove("is-visible"), 1100);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      done();
    }
  }

  // ---------- pointer interaction on wheel ----------

  function setFromClientPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) - rect.width / 2;
    const y = (clientY - rect.top) - rect.height / 2;
    const dist = Math.sqrt(x * x + y * y);
    const r = rect.width / 2;
    const angle = (Math.atan2(y, x) * 180) / Math.PI;
    state.hue = (angle + 360) % 360;
    state.sat = Math.min(dist / r, 1);
    renderPalette();
  }

  let dragging = false;
  canvas.addEventListener("pointerdown", e => {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    setFromClientPoint(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointermove", e => {
    if (dragging) setFromClientPoint(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerup", () => (dragging = false));
  canvas.addEventListener("pointercancel", () => (dragging = false));

  // ---------- scheme switching ----------

  schemeButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      schemeButtons.forEach(b => {
        b.classList.remove("is-active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("is-active");
      btn.setAttribute("aria-selected", "true");
      state.scheme = btn.dataset.scheme;
      renderPalette();
    });
  });

  // ---------- init ----------

  window.addEventListener("resize", sizeCanvas);
  sizeCanvas();
  renderPalette();

  // ---------- PWA: install prompt ----------

  const installBtn = document.getElementById("installBtn");
  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });

  installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    installBtn.hidden = true;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  });

  window.addEventListener("appinstalled", () => {
    installBtn.hidden = true;
  });

  // ---------- PWA: service worker ----------

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
