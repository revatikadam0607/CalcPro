/**
 * ═══════════════════════════════════════════════════════════
 * CALCPRO — script.js  (Mobile-Fixed Edition)
 * All bugs fixed:
 *  1. touchstart preventDefault removed — was blocking ALL touch clicks
 *  2. Expression building rewritten — single source of truth
 *  3. Ripple now uses touch coordinates on mobile
 *  4. Operator chaining correctly continues from last result
 *  5. Display/expression stay in sync at all times
 * ═══════════════════════════════════════════════════════════
 */

"use strict";

/* ═══════════════════════════════════════════════════════════
   MODULE 1 — STATE
   Single source of truth for all calculator state.
═══════════════════════════════════════════════════════════ */
const State = (() => {
  const data = {
    // The full expression being built e.g. "12+34"
    expression:       "",
    // What the main display shows (current operand or result)
    display:          "0",
    // Last computed result — used to chain operations after =
    lastResult:       null,
    // True immediately after pressing an operator
    waitingForOperand: false,
    // True when the display shows an error message
    isError:          false,
    // Memory register value
    memory:           0,
    // Whether memory holds a meaningful value
    hasMemory:        false,
    // Calculation history array
    history:          [],
    // Scientific mode on/off
    isScientific:     false,
    // History panel open/closed
    isHistoryOpen:    false,
    // True right after = was pressed (next digit starts fresh)
    justEvaluated:    false,
  };

  return {
    get:   (key)      => data[key],
    set:   (key, val) => { data[key] = val; },
    reset: ()         => {
      data.expression        = "";
      data.display           = "0";
      data.lastResult        = null;
      data.waitingForOperand = false;
      data.isError           = false;
      data.justEvaluated     = false;
    },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 2 — DOM REFS  (cached once at boot)
═══════════════════════════════════════════════════════════ */
const DOM = (() => {
  const $ = (id) => document.getElementById(id);
  return {
    loadingScreen:     $("loadingScreen"),
    themeToggleBtn:    $("themeToggleBtn"),
    themeIcon:         $("themeIcon"),
    sciToggleBtn:      $("sciToggleBtn"),
    historyToggleBtn:  $("historyToggleBtn"),
    historyPanel:      $("historyPanel"),
    historyList:       $("historyList"),
    historyEmpty:      $("historyEmpty"),
    historyClearBtn:   $("historyClearBtn"),
    mainDisplay:       $("mainDisplay"),
    expressionDisplay: $("expressionDisplay"),
    memIndicator:      $("memIndicator"),
    modeIndicator:     $("modeIndicator"),
    copyBtn:           $("copyBtn"),
    sciRow:            $("sciRow"),
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 3 — DISPLAY  (all UI rendering)
═══════════════════════════════════════════════════════════ */
const Display = (() => {

  /** Format a JS number for human display */
  const fmt = (num) => {
    if (typeof num !== "number" || isNaN(num)) return "Error";
    if (!isFinite(num)) return num > 0 ? "∞" : "-∞";
    if (Number.isInteger(num) && Math.abs(num) < 1e15) {
      return num.toString(); // No locale commas — avoids parse confusion
    }
    return parseFloat(num.toPrecision(10)).toString();
  };

  /** Shrink font when display text is long */
  const resizeFont = (text) => {
    const el  = DOM.mainDisplay;
    const len = String(text).length;
    el.classList.remove("shrink-1", "shrink-2", "shrink-3");
    if      (len > 16) el.classList.add("shrink-3");
    else if (len > 12) el.classList.add("shrink-2");
    else if (len > 9)  el.classList.add("shrink-1");
  };

  return {
    /** Show a computed result (gradient colour) */
    setResult: (num) => {
      const text = fmt(num);
      DOM.mainDisplay.textContent = text;
      DOM.mainDisplay.className   = "main-display result-state";
      resizeFont(text);
    },

    /** Show raw input string (white, no gradient) */
    setInput: (str) => {
      const text = str || "0";
      DOM.mainDisplay.textContent = text;
      DOM.mainDisplay.className   = "main-display";
      resizeFont(text);
    },

    /** Show an error message (red) */
    setError: (msg) => {
      DOM.mainDisplay.textContent = msg;
      DOM.mainDisplay.className   = "main-display error-state";
      resizeFont(msg);
    },

    /** Update the small expression hint above the display */
    setExpr: (expr) => {
      DOM.expressionDisplay.textContent = expr || "\u00A0";
    },

    /** Brief opacity flash after = */
    flash: () => {
      const el = DOM.mainDisplay;
      el.style.opacity = "0.45";
      requestAnimationFrame(() => {
        el.style.transition = "opacity 0.18s ease";
        el.style.opacity    = "1";
        setTimeout(() => { el.style.transition = ""; }, 200);
      });
    },

    /** Show/hide the M badge */
    syncMemBadge: () => {
      if (State.get("hasMemory")) {
        DOM.memIndicator.removeAttribute("hidden");
      } else {
        DOM.memIndicator.setAttribute("hidden", "");
      }
    },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 4 — MATH ENGINE  (pure computation, no DOM)
═══════════════════════════════════════════════════════════ */
const MathEngine = (() => {

  // Map display symbols → JS operators before eval
  const SYM = { "×": "*", "÷": "/", "−": "-" };

  /**
   * Evaluate expression string safely.
   * Replaces display symbols, validates character whitelist,
   * then uses Function() in strict mode (no direct eval).
   */
  const evaluate = (expr) => {
    let js = expr;
    for (const [k, v] of Object.entries(SYM)) js = js.replaceAll(k, v);
    js = js.replace(/π/g, String(Math.PI));

    // Strict whitelist — only digits, operators, parens, dot, e/E
    if (!/^[\d+\-*/.()%eE\s]+$/.test(js)) throw new Error("Syntax error");

    // eslint-disable-next-line no-new-func
    const result = new Function('"use strict"; return (' + js + ')')();
    if (typeof result !== "number") throw new Error("Syntax error");
    return result;
  };

  return {
    compute: (expr) => {
      if (!expr || !expr.trim()) return null;
      try {
        const r = evaluate(expr.trim());
        if (isNaN(r))      throw new TypeError("Syntax error");
        if (!isFinite(r))  throw new TypeError("Cannot divide by 0");
        return r;
      } catch (e) {
        throw new TypeError(
          e.message.includes("divide") ? "Cannot divide by 0" : "Syntax error"
        );
      }
    },

    scientific: (fn, val) => {
      const n = parseFloat(val);
      if (isNaN(n)) throw new TypeError("Invalid input");
      switch (fn) {
        case "sin":    return Math.sin(n * Math.PI / 180);
        case "cos":    return Math.cos(n * Math.PI / 180);
        case "tan":    return Math.tan(n * Math.PI / 180);
        case "log":    if (n <= 0) throw new TypeError("Domain error"); return Math.log10(n);
        case "ln":     if (n <= 0) throw new TypeError("Domain error"); return Math.log(n);
        case "sqrt":   if (n < 0)  throw new TypeError("Domain error"); return Math.sqrt(n);
        case "square": return n * n;
        default:       throw new TypeError("Unknown fn");
      }
    },

    clean: (n) => parseFloat(n.toPrecision(12)),
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 5 — HISTORY
═══════════════════════════════════════════════════════════ */
const History = (() => {
  const KEY     = "calcpro-history";
  const MAX     = 50;
  const load    = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save    = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };
  const esc     = (s) => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const timeFmt = (ts) => new Date(ts).toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"});

  const renderAll = () => {
    const items = State.get("history");
    DOM.historyList.querySelectorAll(".history-item").forEach(el => el.remove());
    DOM.historyEmpty.style.display = items.length ? "none" : "";
    items.forEach(item => {
      const el = document.createElement("div");
      el.className   = "history-item";
      el.setAttribute("role","listitem");
      el.setAttribute("tabindex","0");
      el.innerHTML   = `
        <div class="history-expr">${esc(item.expr)}</div>
        <div class="history-result">= ${esc(item.result)}</div>
        <div class="history-time">${timeFmt(item.time)}</div>`;
      const recall = () => Calculator.recallFromHistory(item.result);
      el.addEventListener("click",   recall);
      el.addEventListener("keydown", (e) => { if (e.key==="Enter"||e.key===" ") { e.preventDefault(); recall(); }});
      DOM.historyList.prepend(el);
    });
  };

  return {
    init:  () => { State.set("history", load()); renderAll(); },
    add:   (expr, result) => {
      const items = State.get("history");
      items.unshift({ expr, result, time: Date.now() });
      if (items.length > MAX) items.pop();
      save(items);
      renderAll();
    },
    clear: () => { State.set("history",[]); save([]); renderAll(); Toast.show("History cleared","info"); },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 6 — THEME
═══════════════════════════════════════════════════════════ */
const Theme = (() => {
  const KEY   = "calcpro-theme";
  const apply = (t) => {
    document.documentElement.setAttribute("data-theme", t);
    DOM.themeIcon.textContent = t === "dark" ? "☀" : "☾";
    try { localStorage.setItem(KEY, t); } catch {}
  };
  return {
    init:   () => {
      const saved     = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
      const preferred = saved || (window.matchMedia("(prefers-color-scheme:light)").matches ? "light" : "dark");
      apply(preferred);
    },
    toggle: () => apply(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"),
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 7 — TOAST NOTIFICATIONS
═══════════════════════════════════════════════════════════ */
const Toast = (() => {
  const ICONS = { success: "✓", error: "✕", info: "ℹ" };
  return {
    show: (msg, type = "info") => {
      const tc    = document.getElementById("toastContainer");
      const toast = document.createElement("div");
      toast.className = `toast ${type}`;
      toast.setAttribute("role","alert");
      toast.innerHTML = `<span class="toast-icon" aria-hidden="true">${ICONS[type]||ICONS.info}</span><span>${msg}</span>`;
      tc.appendChild(toast);
      const remove = () => {
        toast.classList.add("toast-out");
        toast.addEventListener("animationend", () => toast.remove(), { once: true });
      };
      const timer = setTimeout(remove, 2800);
      toast.addEventListener("click", () => { clearTimeout(timer); remove(); });
    },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 8 — RIPPLE  (works with both mouse and touch)
═══════════════════════════════════════════════════════════ */
const Ripple = (() => ({
  create: (btn, clientX, clientY) => {
    btn.querySelectorAll(".ripple").forEach(r => r.remove());
    const rect   = btn.getBoundingClientRect();
    const size   = Math.max(rect.width, rect.height);
    const span   = document.createElement("span");
    span.className = "ripple";
    Object.assign(span.style, {
      width:  size + "px",
      height: size + "px",
      left:   (clientX - rect.left  - size / 2) + "px",
      top:    (clientY - rect.top   - size / 2) + "px",
    });
    btn.appendChild(span);
    span.addEventListener("animationend", () => span.remove(), { once: true });
  },
}))();

/* ═══════════════════════════════════════════════════════════
   MODULE 9 — MEMORY
═══════════════════════════════════════════════════════════ */
const Memory = (() => ({
  clear:    () => { State.set("memory",0); State.set("hasMemory",false); Display.syncMemBadge(); Toast.show("Memory cleared","info"); },
  recall:   () => {
    if (!State.get("hasMemory")) { Toast.show("Memory is empty","info"); return; }
    const v = State.get("memory");
    State.set("display", String(v));
    State.set("expression", String(v));
    State.set("justEvaluated", true);
    Display.setInput(String(v));
    Display.setExpr("MR");
  },
  add:      () => {
    const n = parseFloat(State.get("display")); if (isNaN(n)) return;
    const m = (State.get("memory")||0) + n;
    State.set("memory", m); State.set("hasMemory", true); Display.syncMemBadge();
    Toast.show("M+ = " + m, "success");
  },
  subtract: () => {
    const n = parseFloat(State.get("display")); if (isNaN(n)) return;
    const m = (State.get("memory")||0) - n;
    State.set("memory", m); State.set("hasMemory", true); Display.syncMemBadge();
    Toast.show("M− = " + m, "info");
  },
  store:    () => {
    const n = parseFloat(State.get("display")); if (isNaN(n)) return;
    State.set("memory", n); State.set("hasMemory", true); Display.syncMemBadge();
    Toast.show("MS = " + n, "success");
  },
}))();

/* ═══════════════════════════════════════════════════════════
   MODULE 10 — CLIPBOARD
═══════════════════════════════════════════════════════════ */
const Clipboard = (() => ({
  copy: async (text) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;top:-9999px;opacity:0";
        document.body.appendChild(ta); ta.select();
        document.execCommand("copy"); ta.remove();
      }
      Toast.show("Copied!", "success");
    } catch { Toast.show("Copy failed", "error"); }
  },
}))();

/* ═══════════════════════════════════════════════════════════
   MODULE 11 — CALCULATOR CORE
   
   Expression model:
   • State.expression  = the full string fed to MathEngine e.g. "12+34"
   • State.display     = what the large display shows
   • When waitingForOperand=true, next digit replaces current operand slot
   • justEvaluated=true means next digit clears everything and starts fresh
═══════════════════════════════════════════════════════════ */
const Calculator = (() => {

  const OPS = new Set(["+", "−", "×", "÷"]);

  /* ─────────────────────────────────────────
     DIGIT INPUT
  ───────────────────────────────────────── */
  const inputDigit = (d) => {
    if (State.get("isError")) return;

    // After = → fresh start
    if (State.get("justEvaluated")) {
      State.set("expression", d);
      State.set("display",    d);
      State.set("justEvaluated",     false);
      State.set("waitingForOperand", false);
      Display.setInput(d);
      Display.setExpr(d);
      return;
    }

    // After operator → begin new operand
    if (State.get("waitingForOperand")) {
      const expr = State.get("expression") + d;
      State.set("expression",        expr);
      State.set("display",           d);
      State.set("waitingForOperand", false);
      Display.setInput(d);
      Display.setExpr(expr);
      return;
    }

    // Cap at 16 significant digits
    const cur = State.get("display");
    if (cur.replace(/[.\-]/g,"").length >= 16) return;

    const newDisplay = (cur === "0") ? d : cur + d;
    const newExpr    = State.get("expression") === ""
                     ? newDisplay
                     : State.get("expression").slice(0, State.get("expression").length - cur.length) + newDisplay;

    State.set("display",    newDisplay);
    State.set("expression", State.get("expression") === "" ? newDisplay : State.get("expression") + d);
    Display.setInput(newDisplay);
    Display.setExpr(State.get("expression"));
  };

  /* ─────────────────────────────────────────
     DECIMAL POINT
  ───────────────────────────────────────── */
  const inputDecimal = () => {
    if (State.get("isError")) return;

    if (State.get("justEvaluated") || State.get("waitingForOperand")) {
      // Start a new "0." operand
      const expr = (State.get("waitingForOperand") ? State.get("expression") : "") + "0.";
      State.set("expression",        expr);
      State.set("display",           "0.");
      State.set("justEvaluated",     false);
      State.set("waitingForOperand", false);
      Display.setInput("0.");
      Display.setExpr(expr);
      return;
    }

    // Already has a dot in current operand → ignore
    if (State.get("display").includes(".")) return;

    const newDisplay = State.get("display") + ".";
    const newExpr    = State.get("expression") + ".";
    State.set("display",    newDisplay);
    State.set("expression", newExpr);
    Display.setInput(newDisplay);
    Display.setExpr(newExpr);
  };

  /* ─────────────────────────────────────────
     OPERATOR INPUT  (+  −  ×  ÷)
  ───────────────────────────────────────── */
  const inputOperator = (op) => {
    if (State.get("isError")) return;

    let expr = State.get("expression");

    // If already waiting for operand, just swap the operator
    if (State.get("waitingForOperand")) {
      if (OPS.has(expr.slice(-1))) {
        expr = expr.slice(0, -1) + op;
        State.set("expression", expr);
        Display.setExpr(expr);
      }
      return;
    }

    // Chain from result of last =
    if (State.get("justEvaluated")) {
      expr = String(State.get("lastResult") ?? State.get("display")) + op;
    } else {
      // Auto-evaluate chained  e.g. 3+4× → compute 3+4 first, then chain ×
      if (expr && !State.get("waitingForOperand")) {
        try {
          const mid = MathEngine.compute(expr);
          if (mid !== null) {
            const clean = MathEngine.clean(mid);
            State.set("lastResult", clean);
            expr = String(clean) + op;
          } else {
            expr = expr + op;
          }
        } catch {
          expr = expr + op;
        }
      } else {
        expr = expr + op;
      }
    }

    State.set("expression",        expr);
    State.set("display",           expr.slice(0, -1)); // show value before operator
    State.set("waitingForOperand", true);
    State.set("justEvaluated",     false);
    Display.setExpr(expr);
  };

  /* ─────────────────────────────────────────
     PARENTHESES
  ───────────────────────────────────────── */
  const inputParen = (p) => {
    if (State.get("isError")) return;
    let expr = State.get("expression");
    if (State.get("justEvaluated")) { expr = ""; State.set("justEvaluated", false); }
    expr += p;
    State.set("expression", expr);
    State.set("display",    expr);
    State.set("waitingForOperand", p === "(");
    Display.setInput(expr);
    Display.setExpr(expr);
  };

  /* ─────────────────────────────────────────
     EQUALS
  ───────────────────────────────────────── */
  const pressEquals = () => {
    if (State.get("isError")) { allClear(); return; }

    let expr = State.get("expression");
    if (!expr) return;

    // Strip trailing operator
    while (expr && OPS.has(expr.slice(-1))) expr = expr.slice(0, -1);
    if (!expr) return;

    const exprLabel = expr;
    try {
      const result = MathEngine.compute(expr);
      const clean  = MathEngine.clean(result);

      History.add(exprLabel + " =", clean);
      Display.setResult(clean);
      Display.setExpr(exprLabel + " =");
      Display.flash();

      State.set("lastResult",        clean);
      State.set("display",           String(clean));
      State.set("expression",        String(clean));
      State.set("justEvaluated",     true);
      State.set("waitingForOperand", false);
      State.set("isError",           false);

    } catch (err) {
      Display.setError(err.message);
      Display.setExpr(exprLabel);
      State.set("isError",       true);
      State.set("justEvaluated", false);
      Toast.show(err.message, "error");
    }
  };

  /* ─────────────────────────────────────────
     ALL CLEAR
  ───────────────────────────────────────── */
  const allClear = () => {
    State.reset();
    Display.setInput("0");
    Display.setExpr("");
  };

  /* ─────────────────────────────────────────
     BACKSPACE
  ───────────────────────────────────────── */
  const backspace = () => {
    if (State.get("isError"))      { allClear(); return; }
    if (State.get("justEvaluated")) return;

    const expr = State.get("expression");
    if (!expr) return;

    const next     = expr.slice(0, -1);
    const lastChar = next.slice(-1);
    const isOp     = OPS.has(lastChar);

    State.set("expression",        next);
    State.set("waitingForOperand", isOp);

    // Re-derive display from the tail of the new expression
    // Find last operand by scanning backwards past the last operator
    let dispVal = "0";
    if (next) {
      let i = next.length - 1;
      while (i >= 0 && !OPS.has(next[i])) i--;
      dispVal = next.slice(i + 1) || "0";
    }
    State.set("display", dispVal);
    Display.setInput(dispVal);
    Display.setExpr(next);
  };

  /* ─────────────────────────────────────────
     TOGGLE SIGN  (+/−)
  ───────────────────────────────────────── */
  const toggleSign = () => {
    if (State.get("isError")) return;
    const cur = State.get("display");
    const n   = parseFloat(cur);
    if (isNaN(n)) return;
    const neg = String(-n);

    // Replace the current operand in the expression
    const expr    = State.get("expression");
    const newExpr = expr.endsWith(cur) ? expr.slice(0, -cur.length) + neg : neg;

    State.set("display",    neg);
    State.set("expression", newExpr);
    Display.setInput(neg);
    Display.setExpr(newExpr);
  };

  /* ─────────────────────────────────────────
     PERCENTAGE
  ───────────────────────────────────────── */
  const percent = () => {
    if (State.get("isError")) return;
    const n = parseFloat(State.get("display"));
    if (isNaN(n)) return;
    const p = parseFloat((n / 100).toPrecision(12));
    State.set("display", String(p));
    // Also patch the expression so chained maths still work
    const expr    = State.get("expression");
    const cur     = State.get("display");
    const newExpr = expr.endsWith(cur) ? expr.slice(0, -cur.length) + String(p) : String(p);
    State.set("expression", newExpr);
    Display.setInput(String(p));
    Display.setExpr(newExpr);
  };

  /* ─────────────────────────────────────────
     SCIENTIFIC FUNCTIONS
  ───────────────────────────────────────── */
  const scientific = (fn) => {
    if (State.get("isError")) return;

    // Pi constant
    if (fn === "pi") {
      const pi = String(Math.PI);
      State.set("display",    pi);
      State.set("expression", pi);
      State.set("justEvaluated", false);
      Display.setInput(pi);
      Display.setExpr("π");
      return;
    }

    // xʸ — insert ** operator and wait for exponent
    if (fn === "power") {
      const base = State.get("display");
      const expr = base + "**";
      State.set("expression",        expr);
      State.set("waitingForOperand", true);
      State.set("justEvaluated",     false);
      Display.setExpr(base + " ^ ");
      Toast.show("Enter exponent, then =", "info");
      return;
    }

    // Modulus — treat like an operator
    if (fn === "mod") {
      inputOperator("%");
      return;
    }

    const cur = State.get("display");
    try {
      const result = MathEngine.scientific(fn, cur);
      const clean  = MathEngine.clean(result);

      Display.setResult(clean);
      Display.setExpr(fn + "(" + cur + ") =");
      Display.flash();

      History.add(fn + "(" + cur + ")", clean);

      State.set("display",       String(clean));
      State.set("expression",    String(clean));
      State.set("lastResult",    clean);
      State.set("justEvaluated", true);

    } catch (err) {
      Display.setError(err.message);
      State.set("isError", true);
      Toast.show(err.message, "error");
    }
  };

  /* ─────────────────────────────────────────
     RECALL FROM HISTORY
  ───────────────────────────────────────── */
  const recallFromHistory = (result) => {
    State.set("display",       String(result));
    State.set("expression",    String(result));
    State.set("lastResult",    result);
    State.set("justEvaluated", true);
    State.set("isError",       false);
    Display.setInput(String(result));
    Display.setExpr("History recall");
    Toast.show("Result restored", "success");
  };

  /* ─────────────────────────────────────────
     ACTION ROUTER
  ───────────────────────────────────────── */
  const handleAction = (action) => {
    switch (action) {
      // Digits 0-9
      case "0": case "1": case "2": case "3": case "4":
      case "5": case "6": case "7": case "8": case "9":
        inputDigit(action); break;
      case ".":          inputDecimal();    break;

      // Operators
      case "+": case "−": case "×": case "÷":
        inputOperator(action); break;

      // Parens
      case "(": case ")": inputParen(action); break;

      // Control
      case "=":           pressEquals();    break;
      case "ac":          allClear();        break;
      case "backspace":   backspace();       break;
      case "toggle-sign": toggleSign();      break;
      case "percent":     percent();         break;

      // Scientific
      case "sin": case "cos": case "tan":
      case "log": case "ln":  case "sqrt":
      case "square": case "power": case "mod": case "pi":
        scientific(action); break;

      // Memory
      case "mc":     Memory.clear();    break;
      case "mr":     Memory.recall();   break;
      case "mplus":  Memory.add();      break;
      case "mminus": Memory.subtract(); break;
      case "ms":     Memory.store();    break;

      default: break;
    }
  };

  return { handleAction, recallFromHistory, allClear, pressEquals };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 12 — KEYBOARD SUPPORT
═══════════════════════════════════════════════════════════ */
const Keyboard = (() => {
  const MAP = {
    "0":"0","1":"1","2":"2","3":"3","4":"4",
    "5":"5","6":"6","7":"7","8":"8","9":"9",
    ".":".", ",":".",
    "+":"+", "-":"−", "*":"×", "/":"÷",
    "%":"percent",
    "Enter":"=", "=":"=",
    "Backspace":"backspace", "Delete":"ac", "Escape":"ac",
    "(":"(", ")":")",
  };

  const flash = (action) => {
    const btn = document.querySelector(`.btn[data-action="${CSS.escape(action)}"]`);
    if (!btn) return;
    btn.classList.add("key-active");
    setTimeout(() => btn.classList.remove("key-active"), 140);
  };

  return {
    init: () => {
      document.addEventListener("keydown", (e) => {
        // Alt shortcuts
        if (e.altKey) {
          if (e.key==="s"||e.key==="S") { e.preventDefault(); UI.toggleScientific(); return; }
          if (e.key==="h"||e.key==="H") { e.preventDefault(); UI.toggleHistory();    return; }
          if (e.key==="t"||e.key==="T") { e.preventDefault(); Theme.toggle();        return; }
        }
        if (e.ctrlKey && e.key==="c") { Clipboard.copy(State.get("display")); return; }
        if (e.ctrlKey || e.metaKey)   return;

        const action = MAP[e.key];
        if (action) { e.preventDefault(); Calculator.handleAction(action); flash(action); }
      });
    },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 13 — UI CONTROLS
═══════════════════════════════════════════════════════════ */
const UI = (() => ({
  toggleScientific: () => {
    const on = !State.get("isScientific");
    State.set("isScientific", on);
    DOM.sciRow.hidden = !on;
    DOM.sciToggleBtn.setAttribute("aria-pressed", on);
    DOM.sciToggleBtn.classList.toggle("active", on);
    DOM.modeIndicator.textContent = on ? "SCI" : "STD";
    Toast.show(on ? "Scientific mode on" : "Standard mode", "info");
  },
  toggleHistory: () => {
    const on = !State.get("isHistoryOpen");
    State.set("isHistoryOpen", on);
    DOM.historyPanel.hidden = !on;
    DOM.historyToggleBtn.setAttribute("aria-pressed", on);
    DOM.historyToggleBtn.classList.toggle("active", on);
  },
}))();

/* ═══════════════════════════════════════════════════════════
   MODULE 14 — EVENTS
   
   KEY FIX: We listen for BOTH click and touchend on the
   calculator. touchend fires reliably on mobile even when
   the browser suppresses the synthetic click (e.g. because
   of a 300ms delay or gesture conflicts).
   We use a flag to avoid double-firing when click also fires.
═══════════════════════════════════════════════════════════ */
const Events = (() => {

  /**
   * Handle a button press from any input source.
   * clientX/Y used for ripple positioning; fall back to
   * button centre if coordinates are unavailable (keyboard).
   */
  const pressBtn = (btn, clientX, clientY) => {
    const action = btn.dataset.action;
    if (!action) return;

    // Ripple — use centre of button if no coordinates given
    const rect = btn.getBoundingClientRect();
    const rx = (clientX != null) ? clientX : rect.left + rect.width  / 2;
    const ry = (clientY != null) ? clientY : rect.top  + rect.height / 2;
    Ripple.create(btn, rx, ry);

    Calculator.handleAction(action);
  };

  return {
    init: () => {
      const calcEl = document.getElementById("calculator");

      /* ── CLICK (desktop + mobile synthetic click) ── */
      calcEl.addEventListener("click", (e) => {
        const btn = e.target.closest(".btn");
        if (!btn) return;
        // If this click came from touch, the touchend handler
        // already ran — skip to avoid double-action.
        if (btn._touchHandled) { btn._touchHandled = false; return; }
        pressBtn(btn, e.clientX, e.clientY);
      });

      /* ── TOUCHEND (primary mobile trigger) ──
         We use touchend instead of touchstart so:
         1. Scroll gestures are not interrupted.
         2. We get the final touch position for ripple.
         3. We can call preventDefault() here to stop the
            300ms-delayed synthetic click WITHOUT blocking
            the calculator from working (we handle it ourselves).
      */
      calcEl.addEventListener("touchend", (e) => {
        const btn = e.target.closest(".btn");
        if (!btn) return;

        // Use the last touch point for ripple coordinates
        const touch = e.changedTouches[0];
        const cx = touch ? touch.clientX : null;
        const cy = touch ? touch.clientY : null;

        // Mark so the follow-up synthetic click is ignored
        btn._touchHandled = true;

        // Prevent the 300ms ghost click
        e.preventDefault();

        pressBtn(btn, cx, cy);
      }, { passive: false });

      /* ── Header buttons ── */
      DOM.themeToggleBtn.addEventListener("click",    () => Theme.toggle());
      DOM.sciToggleBtn.addEventListener("click",      () => UI.toggleScientific());
      DOM.historyToggleBtn.addEventListener("click",  () => UI.toggleHistory());
      DOM.copyBtn.addEventListener("click",           () => Clipboard.copy(State.get("display")));
      DOM.historyClearBtn.addEventListener("click",   () => History.clear());
    },
  };
})();

/* ═══════════════════════════════════════════════════════════
   MODULE 15 — APP BOOT
═══════════════════════════════════════════════════════════ */
const App = {
  init: () => {
    Theme.init();
    History.init();
    Events.init();
    Keyboard.init();
    setTimeout(() => DOM.loadingScreen.classList.add("hidden"), 900);
  },
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", App.init);
} else {
  App.init();
}