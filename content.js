// Runs on callofduty.com pages. Drives the redeem loop using state kept in
// browser.storage.local, so it survives the page reload between codes.
(() => {
  const S = browser.storage.local;
  const DEFAULTS = {
    queue: [],          // codes still to redeem
    running: false,
    paused: null,       // null, or a reason string shown in the popup
    current: null,      // { code } submitted but result not yet recorded
    results: [],        // { code, status, msg, time }
    redeemUrl: null,    // learned from the first page that has the code box
    settings: { delay: 5, inputSel: "", buttonSel: "" },
  };

  // Result messages, checked in this order. Tweak these if the site's wording differs.
  const PATTERNS = [
    // The site's own success page ("JUST UNLOCKED: ... Thanks for entering your code").
    ["success", /(just unlocked|thanks for entering your code|will be available in-game)/i],
    ["limit",   /(too many (requests|attempts)|rate limit|slow down|try again later|temporarily (blocked|unavailable))/i],
    ["already", /(already (been )?(redeemed|used|claimed)|previously redeemed|has been used)/i],
    ["invalid", /(invalid|not valid|isn'?t valid|not recognized|incorrect|expired|does not exist|not found|unable to redeem|couldn'?t redeem|cannot be redeemed|not eligible)/i],
    ["success", /(success|congratulations|has been redeemed|been added to your|added to your (account|inventory)|redemption complete|you('| ha)ve (received|unlocked))/i],
  ];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const get = async () => ({ ...DEFAULTS, ...(await S.get(null)) });
  const log = (...a) => console.log("[Batch Code Redeemer]", ...a);

  function visible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return el.checkVisibility
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : true;
  }

  function captchaPresent() {
    const frames = [...document.querySelectorAll("iframe")].filter((f) => {
      const src = f.src || "";
      return /recaptcha|hcaptcha|arkoselabs|funcaptcha|captcha|challenges\.cloudflare/i.test(src)
        && !/size=invisible/i.test(src)
        && visible(f);
    });
    if (frames.length) return true;
    const el = document.querySelector("#challenge-form, .cf-turnstile, .g-recaptcha, .h-captcha");
    return visible(el);
  }

  function loginPresent() {
    return [...document.querySelectorAll('input[type="password"]')].some(visible);
  }

  function findInput(sel) {
    if (sel) {
      const el = document.querySelector(sel);
      return visible(el) ? el : null;
    }
    const inputs = [...document.querySelectorAll('input:not([type]), input[type="text"], input[type="search"]')]
      .filter((i) => visible(i) && !i.disabled && !i.readOnly);
    const hint = /code|redeem|pin|voucher/i;
    return (
      inputs.find((i) =>
        hint.test([i.name, i.id, i.placeholder, i.getAttribute("aria-label"), i.className].join(" "))
      ) || (inputs.length === 1 ? inputs[0] : null)
    );
  }

  function findButton(sel, input) {
    if (sel) {
      const b = document.querySelector(sel);
      return visible(b) ? b : null;
    }
    const scope = (input && input.closest("form")) || document;
    const label = (b) => (b.innerText || b.value || b.getAttribute("aria-label") || "").trim();
    const cands = [...scope.querySelectorAll('button, input[type="submit"], [role="button"]')]
      .filter((b) => visible(b) && !b.closest("nav, header, footer"));
    return (
      cands.find((b) => /^(redeem|submit|apply)\b/i.test(label(b))) ||
      cands.find((b) => /redeem|submit/i.test(label(b))) ||
      (scope !== document ? scope.querySelector('button[type="submit"], input[type="submit"]') : null)
    );
  }

  // Set the value so React/Vue-style forms notice it.
  function setValue(input, val) {
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, val);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const textLines = () =>
    (document.body ? document.body.innerText : "")
      .split("\n").map((s) => s.trim()).filter((s) => s && s.length < 300);

  function classify(lines) {
    for (const [status, re] of PATTERNS) {
      const hit = lines.find((l) => re.test(l));
      if (hit) {
        if (status === "success") return { status, msg: rewards(textLines()) || hit };
        return { status, msg: hit };
      }
    }
    return null;
  }

  // On the success page, list what was unlocked: the lines between "Just unlocked" and "Thanks...".
  function rewards(lines) {
    const start = lines.findIndex((l) => /just unlocked/i.test(l));
    if (start < 0) return "";
    const out = [];
    for (const l of lines.slice(start + 1)) {
      if (/thanks for entering|will be available/i.test(l)) break;
      out.push(l);
    }
    return out.slice(0, 4).join(" + ");
  }

  // Text from the places a result message usually lives: alerts, dialogs, toasts, headings.
  const keyLines = () =>
    [...document.querySelectorAll(
      '[role="alert"], [role="status"], [role="dialog"], [aria-live], dialog, h1, h2, h3, ' +
      '[class*="modal" i], [class*="toast" i], [class*="notif" i], [class*="success" i], [class*="error" i], [class*="message" i]'
    )]
      .filter(visible)
      .flatMap((e) => e.innerText.split("\n"))
      .map((s) => s.trim())
      .filter((s) => s && s.length < 300);

  // Poll for a result message. `before` = lines already on the page before clicking,
  // or null when the page navigated after submitting (then we can't diff, so look harder).
  async function waitForResult(before, ms) {
    const end = Date.now() + ms;
    let fresh = [];
    while (Date.now() < end) {
      await sleep(500);
      if (captchaPresent()) return { status: "captcha" };
      if (before) {
        fresh = textLines().filter((l) => !before.has(l));
        const r = classify(fresh);
        if (r) return r;
      } else {
        const r = classify(keyLines()) || classify(textLines());
        if (r) return r;
      }
    }
    if (before) {
      return { status: "unknown", msg: "No known message. New text: " + (fresh.slice(0, 4).join(" | ") || "(none)") };
    }
    const seen = [...new Set(keyLines())].slice(0, 5).join(" | ") || "(no headings/alerts)";
    return { status: "unknown", msg: `Page went to ${location.pathname}. It showed: ${seen}` };
  }

  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(400);
    }
    return null;
  }

  async function pause(reason) {
    log("Paused:", reason);
    await S.set({ paused: reason });
  }

  async function stillGo() {
    const s = await get();
    return s.running && !s.paused;
  }

  // Record a result, then reload the redeem page for the next code.
  async function handleResult(st, code, r) {
    if (r.status === "captcha") {
      return pause("CAPTCHA showed up. Solve it yourself (and submit if needed), then press Resume.");
    }
    if (r.status === "limit") {
      // Put the code back and stop for now.
      const s = await get();
      await S.set({ queue: [code, ...s.queue], current: null });
      return pause(`Site says to slow down: "${r.msg}". Wait a few minutes, then Resume.`);
    }
    const s = await get();
    s.results.push({ code, status: r.status, msg: r.msg || "", time: new Date().toISOString() });
    await S.set({ results: s.results, current: null });
    log(code, "→", r.status, r.msg || "");

    if (!s.queue.length) {
      await S.set({ running: false });
      log("All codes done.");
      return;
    }
    const d = Number(st.settings.delay);
    await sleep((Number.isFinite(d) ? Math.max(1, d) : 5) * 1000);
    if (!(await stillGo())) return;
    const url = s.redeemUrl || location.href;
    if (url === location.href) location.reload();
    else location.assign(url);
  }

  let busy = false;
  let again = false; // a Start/Resume arrived while busy: run once more afterwards
  async function tick() {
    if (busy) { again = true; return; }
    busy = true;
    again = false;
    try {
      let st = await get();
      if (!st.running || st.paused) return;

      // Let the site finish loading (scripts hooked up) before touching the form.
      await waitFor(() => document.readyState === "complete" && performance.now() > 1200, 15000);
      st = await get();
      if (!st.running || st.paused) return;

      if (captchaPresent()) return pause("CAPTCHA on the page. Solve it yourself, then press Resume.");
      if (loginPresent()) return pause("Login form detected. Log in yourself, go back to the redeem page, then press Resume.");

      // A code was submitted and the page changed/reloaded before we saw the result.
      if (st.current) {
        const r = await waitForResult(null, 6000);
        return handleResult(st, st.current.code, r);
      }

      if (!st.queue.length) {
        await S.set({ running: false });
        return;
      }

      const input = await waitFor(() => findInput(st.settings.inputSel), 10000);
      if (!input) {
        if (st.redeemUrl && location.href !== st.redeemUrl) {
          location.assign(st.redeemUrl);
          return;
        }
        return pause("Couldn't find the code box on this page. Open the redeem page (or set the input selector in Advanced), then Resume.");
      }
      if (!st.redeemUrl) await S.set({ redeemUrl: location.href });

      st = await get();
      if (!st.running || st.paused) return;
      const [code, ...rest] = st.queue;
      // Save before clicking so a page navigation doesn't lose the code.
      await S.set({ queue: rest, current: { code } });

      setValue(input, code);
      await sleep(400);
      const btn = await waitFor(() => {
        const b = findButton(st.settings.buttonSel, input);
        return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null;
      }, 5000);
      if (!btn) {
        await S.set({ queue: [code, ...rest], current: null });
        return pause("Couldn't find (or enable) the Redeem button. Set the button selector in Advanced, then Resume.");
      }

      const before = new Set(textLines());
      btn.click();
      const r = await waitForResult(before, 20000);
      return handleResult(st, code, r);
    } catch (e) {
      log(e);
      await pause("Error: " + (e && e.message ? e.message : e));
    } finally {
      busy = false;
      if (again) setTimeout(tick, 0);
    }
  }

  // Start / Resume from the popup flips these flags; react to that.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if ((changes.running && changes.running.newValue) ||
        (changes.paused && changes.paused.newValue === null)) {
      tick();
    }
  });

  tick();
})();
