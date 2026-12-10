/**
 * BriefReady - interface layer.
 *
 * Reads the pasted request, calls the deterministic engine, and renders the
 * review. Everything the user can edit stays editable: the brief, the checklist
 * items and the question list are all plain DOM text, copied out as they stand.
 */

import {
  reviewRequest,
  SAMPLES,
  type Review,
  type Point
} from "./engine.js";

const STORAGE_KEY = "briefready.request.v1";

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`missing element: ${sel}`);
  return el as T;
};

const input = $<HTMLTextAreaElement>("#request");
const reviewBtn = $<HTMLButtonElement>("#review");
const clearBtn = $<HTMLButtonElement>("#clear");
const results = $<HTMLElement>("#results");
const empty = $<HTMLElement>("#empty");
const statsEl = $<HTMLElement>("#stats");
const summaryEl = $<HTMLElement>("#summary");
const samplesEl = $<HTMLElement>("#samples");
const liveRegion = $<HTMLElement>("#live");
const briefEl = $<HTMLElement>("#brief-text");
const checklistEl = $<HTMLElement>("#checklist");
const questionsEl = $<HTMLElement>("#questions");
const confirmedEl = $<HTMLElement>("#confirmed");
const unclearEl = $<HTMLElement>("#unclear");
const missingEl = $<HTMLElement>("#missing");
const vagueEl = $<HTMLElement>("#vague");
const copyBriefBtn = $<HTMLButtonElement>("#copy-brief");
const copyChecklistBtn = $<HTMLButtonElement>("#copy-checklist");
const copyQuestionsBtn = $<HTMLButtonElement>("#copy-questions");

/* ------------------------------- helpers ------------------------------- */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function labelFor(p: Point): string {
  return p.label === "confirmed" ? "Confirmed" : p.label === "unclear" ? "Unclear" : "To be confirmed";
}

function categoryName(p: Point): string {
  switch (p.category) {
    case "deliverable": return "deliverable";
    case "feature": return "feature";
    case "constraint": return "constraint";
    case "responsibility": return "responsibility";
    case "deadline": return "deadline";
    case "budget": return "budget";
    case "technology": return "technology";
    default: return "note";
  }
}

/** A quoted card: the point in plain words, then the client's exact words. */
function pointCard(p: Point): HTMLElement {
  const card = el("article", `point point--${p.label}`);
  const head = el("div", "point__head");
  head.append(el("span", `badge badge--${p.label}`, labelFor(p)));
  head.append(el("span", "point__cat", categoryName(p)));
  card.append(head);
  // For an unclear point the quote is the useful part; repeating it in plain
  // words adds nothing, so only confirmed points carry a restatement.
  if (p.label === "confirmed") card.append(el("p", "point__text", p.text));
  if (p.quote) {
    const q = el("blockquote", "point__quote");
    q.append(el("span", "point__mark", "\u201c"));
    q.append(document.createTextNode(p.quote));
    card.append(q);
  }
  if (p.note) card.append(el("p", "point__note", p.note));
  return card;
}

/* ------------------------------- render ------------------------------- */

function render(review: Review): void {
  summaryEl.textContent = review.summary;
  const s = review.stats;
  statsEl.textContent =
    `${s.confirmed} confirmed \u00b7 ${s.unclear} unclear \u00b7 ${s.missing} missing \u00b7 ` +
    `${s.quotesVerified} of ${s.quotesChecked} quotes matched word for word` +
    (s.demoted > 0 ? ` (${s.demoted} demoted)` : "");

  // Confirmed
  confirmedEl.replaceChildren();
  const confirmed = review.points.filter((p) => p.label === "confirmed");
  if (confirmed.length === 0) {
    confirmedEl.append(
      el("p", "none", "Nothing yet. Nothing in this request is stated precisely enough to count as agreed.")
    );
  } else {
    for (const p of confirmed) confirmedEl.append(pointCard(p));
  }

  // Unclear
  unclearEl.replaceChildren();
  const unclear = review.points.filter((p) => p.label === "unclear");
  if (unclear.length === 0) {
    unclearEl.append(el("p", "none", "No vague wording found."));
  } else {
    for (const p of unclear) unclearEl.append(pointCard(p));
  }

  // Missing
  missingEl.replaceChildren();
  if (review.missing.length === 0) {
    missingEl.append(el("p", "none", "Every decision the review looks for is settled in the request."));
  } else {
    for (const m of review.missing) {
      const row = el("div", "missing__row");
      row.append(el("span", "badge badge--missing", "To be confirmed"));
      const body = el("div", "missing__body");
      body.append(el("h4", "missing__title", m.title));
      body.append(el("p", "missing__why", m.why));
      row.append(body);
      missingEl.append(row);
    }
  }

  // Vague terms in the request
  vagueEl.replaceChildren();
  if (review.vague.length === 0) {
    vagueEl.append(el("p", "none", "No flagged terms."));
  } else {
    const seen = new Set<string>();
    for (const v of review.vague) {
      if (seen.has(v.term)) continue;
      seen.add(v.term);
      vagueEl.append(el("span", "term", v.term));
    }
  }

  // Checklist (editable)
  checklistEl.replaceChildren();
  for (const item of review.checklist) {
    const row = el("label", "check");
    const box = el("input");
    box.type = "checkbox";
    box.checked = false;
    const span = el("span", "check__text");
    span.contentEditable = "true";
    span.textContent = item.text;
    row.append(box, span);
    if (!item.confirmed) row.append(el("span", "check__flag", "to confirm"));
    checklistEl.append(row);
  }

  // Questions (editable)
  questionsEl.replaceChildren();
  review.questions.forEach((q, i) => {
    const li = el("li", "question");
    const text = el("span", "question__text");
    text.contentEditable = "true";
    text.textContent = q.text;
    li.append(text);
    if (q.because) li.append(el("span", "question__because", q.because));
    li.dataset.index = String(i + 1);
    questionsEl.append(li);
  });

  // Brief (editable)
  briefEl.textContent = review.brief;

  empty.hidden = true;
  results.hidden = false;
  liveRegion.textContent =
    `Review ready. ${s.confirmed} confirmed requirements, ${s.unclear} unclear, ${s.missing} decisions still missing.`;
}

/* ------------------------------- actions ------------------------------- */

function run(): void {
  const text = input.value.trim();
  if (text.length === 0) {
    input.focus();
    liveRegion.textContent = "Paste a project request first.";
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, input.value);
  } catch {
    /* storage can be unavailable; the review still works */
  }
  render(reviewRequest(text));
}

function clearAll(): void {
  input.value = "";
  results.hidden = true;
  empty.hidden = false;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  input.focus();
  liveRegion.textContent = "Cleared.";
}

async function copyText(text: string, button: HTMLButtonElement, done: string): Promise<void> {
  const original = button.textContent ?? "Copy";
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = done;
  } catch {
    // Clipboard API can be blocked; fall back to a selection the user can copy.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    button.textContent = done;
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 1600);
}

function checklistText(): string {
  const rows = Array.from(checklistEl.querySelectorAll<HTMLElement>(".check"));
  return rows
    .map((row) => {
      const box = row.querySelector<HTMLInputElement>("input");
      const text = row.querySelector<HTMLElement>(".check__text")?.textContent ?? "";
      const flag = row.querySelector<HTMLElement>(".check__flag") ? "  (to be confirmed)" : "";
      return `[${box?.checked ? "x" : " "}] ${text.trim()}${flag}`;
    })
    .join("\n");
}

function questionsText(): string {
  const rows = Array.from(questionsEl.querySelectorAll<HTMLElement>(".question"));
  return rows
    .map((row, i) => {
      const text = row.querySelector<HTMLElement>(".question__text")?.textContent?.trim() ?? "";
      return `${i + 1}. ${text}`;
    })
    .join("\n");
}

/* ------------------------------- wiring ------------------------------- */

reviewBtn.addEventListener("click", run);
clearBtn.addEventListener("click", clearAll);

input.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    run();
  }
});

copyBriefBtn.addEventListener("click", () => {
  void copyText(briefEl.innerText, copyBriefBtn, "Copied");
});
copyChecklistBtn.addEventListener("click", () => {
  void copyText(checklistText(), copyChecklistBtn, "Copied");
});
copyQuestionsBtn.addEventListener("click", () => {
  void copyText(questionsText(), copyQuestionsBtn, "Copied");
});

// Sample requests
for (const sample of SAMPLES) {
  const chip = el("button", "chip", sample.name);
  chip.type = "button";
  chip.addEventListener("click", () => {
    input.value = sample.text;
    run();
  });
  samplesEl.append(chip);
}

// Restore the last request, but do not auto-run: the user decides when to review.
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) input.value = saved;
} catch {
  /* ignore */
}

// Deep link for the demo: #sample=1 reviews that example straight away.
const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
const sampleIndex = Number(hash.get("sample"));
if (Number.isInteger(sampleIndex) && sampleIndex >= 1 && sampleIndex <= SAMPLES.length) {
  input.value = SAMPLES[sampleIndex - 1].text;
  run();
}
