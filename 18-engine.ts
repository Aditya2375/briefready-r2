/**
 * BriefReady - deterministic review engine.
 *
 * The rule layer is the product's spine: it reads one pasted project request and
 * separates what the client actually said from what they did not say. It never
 * invents a requirement. Every Confirmed or Unclear point carries a verbatim
 * quote from the request, and `verifyQuotes` demotes any point whose quote is not
 * an exact substring of the original text.
 *
 * No network, no model, no storage. Pure functions over a string.
 */

export type Label = "confirmed" | "unclear" | "missing";

export type Category =
  | "deliverable"
  | "feature"
  | "constraint"
  | "responsibility"
  | "deadline"
  | "budget"
  | "technology"
  | "other";

export interface Point {
  id: string;
  label: Label;
  category: Category;
  text: string;
  /** Verbatim substring of the original request. Empty only for missing items. */
  quote: string;
  /** Why this is unclear, or what the quote does not settle. */
  note: string;
}

export interface VagueHit {
  term: string;
  quote: string;
  index: number;
}

export interface MissingDecision {
  key: string;
  title: string;
  why: string;
  question: string;
  /** 1 blocks the most work. */
  priority: number;
}

export interface ChecklistItem {
  text: string;
  quote: string;
  confirmed: boolean;
}

export interface Question {
  priority: number;
  text: string;
  because: string;
}

export interface Review {
  original: string;
  summary: string;
  points: Point[];
  vague: VagueHit[];
  missing: MissingDecision[];
  checklist: ChecklistItem[];
  questions: Question[];
  stats: {
    sentences: number;
    confirmed: number;
    unclear: number;
    missing: number;
    quotesChecked: number;
    quotesVerified: number;
    demoted: number;
  };
  brief: string;
}

/* ------------------------------------------------------------------ */
/* Lexicons. Hand-maintained, small, and readable on purpose.          */
/* ------------------------------------------------------------------ */

const VAGUE_TERMS: string[] = [
  "modern", "simple", "clean", "fast", "quick", "quickly", "asap",
  "user-friendly", "user friendly", "professional", "scalable", "responsive",
  "high quality", "high-quality", "state of the art", "cutting edge",
  "sleek", "minimal", "robust", "powerful", "seamless", "intuitive",
  "engaging", "appealing", "nice", "good", "proper", "best", "optimized",
  "secure", "affordable", "reasonable", "flexible", "some", "several",
  "a few", "etc", "and more", "as needed", "tbd", "to be decided",
  "soon", "later", "roughly", "around", "approximately", "maybe",
  "possibly", "probably", "if possible", "ideally", "would be nice",
  "something like", "similar to", "stuff", "things"
];

const FEATURE_NOUNS: string[] = [
  "page", "pages", "homepage", "home page", "about page", "contact page",
  "menu", "blog", "post", "posts", "dashboard", "admin", "panel", "login",
  "log in", "sign up", "signup", "register", "account", "profile", "checkout",
  "cart", "payment", "order", "booking", "form", "search", "filter",
  "notification", "email", "report", "reports", "chart", "charts", "graph",
  "export", "upload", "download", "gallery", "calendar", "chat", "comment",
  "review", "rating", "map", "api", "database", "integration", "subscription",
  "invoice", "quiz", "leaderboard", "tracking", "progress", "analytics",
  "settings", "feed", "list", "table", "badge", "certificate", "scheduler",
  "reminder", "transcript", "summary", "editor", "preview"
];

const DELIVERABLE_NOUNS: string[] = [
  "website", "web site", "site", "web app", "webapp", "app", "application",
  "platform", "tool", "product", "portal", "landing page", "prototype",
  "mvp", "design", "logo", "deck", "document", "mobile app", "extension",
  "plugin", "bot", "script"
];

const TECH_TERMS: string[] = [
  "react", "next.js", "nextjs", "vue", "angular", "svelte", "wordpress",
  "shopify", "webflow", "flutter", "react native", "swift", "kotlin", "node",
  "express", "django", "flask", "fastapi", "laravel", "php", "python", "java",
  "typescript", "javascript", "tailwind", "bootstrap", "firebase", "supabase",
  "mongodb", "postgres", "postgresql", "mysql", "stripe", "razorpay", "paypal",
  "openai", "gemini", "claude", "figma", "aws", "vercel", "netlify", "github",
  "rest", "graphql", "webhook", "sqlite", "redis", "docker"
];

const MONTHS = [
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct",
  "nov", "dec"
];

const WEEKDAYS = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"
];

const REQUIREMENT_VERBS = [
  "need", "needs", "want", "wants", "must", "should", "require", "requires",
  "build", "create", "add", "include", "includes", "support", "integrate",
  "use", "make", "deliver", "provide", "show", "track", "allow", "let",
  "enable", "handle", "launch", "ship", "design", "write", "implement",
  "connect", "sync", "send", "store", "display", "calculate", "generate"
];

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive whole-word/phrase test that tolerates plurals. */
function hasTerm(sentence: string, term: string): boolean {
  const t = escapeRegExp(term).replace(/\\ /g, "\\s+");
  const re = new RegExp(`(^|[^a-z0-9])${t}(s|es)?([^a-z0-9]|$)`, "i");
  return re.test(sentence);
}

function anyTerm(sentence: string, terms: string[]): string | null {
  for (const t of terms) {
    if (hasTerm(sentence, t)) return t;
  }
  return null;
}

export interface Sentence {
  text: string;
  start: number;
}

/**
 * Split the request into sentences while remembering each one's offset in the
 * original string, so every later quote can be proved a substring.
 */
export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  const push = (from: number, to: number) => {
    const raw = text.slice(from, to);
    const trimmed = raw.trim();
    if (trimmed.length === 0) return;
    const offset = from + raw.indexOf(trimmed);
    out.push({ text: trimmed, start: offset });
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? "";
    const isBreak =
      ch === "\n" ||
      ((ch === "." || ch === "!" || ch === "?" || ch === ";") &&
        (next === "" || /\s/.test(next)));
    if (isBreak) {
      push(start, i + 1);
      start = i + 1;
    }
  }
  push(start, text.length);
  return out;
}

/** Strip a leading bullet or list marker from a sentence. */
function stripBullet(s: string): string {
  return s.replace(/^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+/, "").trim();
}

/* ------------------------------------------------------------------ */
/* Detection                                                           */
/* ------------------------------------------------------------------ */

export function findVagueTerms(original: string): VagueHit[] {
  const hits: VagueHit[] = [];
  const seen = new Set<string>();
  for (const term of VAGUE_TERMS) {
    const re = new RegExp(
      `(^|[^a-z0-9-])(${escapeRegExp(term).replace(/\\ /g, "\\s+")})(s|es)?([^a-z0-9-]|$)`,
      "gi"
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(original)) !== null) {
      const quote = m[0].trim();
      const key = `${term}@${m.index}`;
      if (!seen.has(key)) {
        seen.add(key);
        hits.push({ term, quote, index: m.index });
      }
      if (re.lastIndex === m.index) re.lastIndex++;
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

interface Signals {
  feature: string | null;
  deliverable: string | null;
  tech: string | null;
  deadline: string | null;
  budget: string | null;
  responsibility: string | null;
  hasNumber: boolean;
  hasRequirementVerb: boolean;
  hasDoneDefinition: boolean;
}

export function readSignals(sentence: string): Signals {
  const lower = sentence.toLowerCase();

  const deadline =
    MONTHS.find((m) => hasTerm(lower, m)) ??
    WEEKDAYS.find((w) => hasTerm(lower, w)) ??
    (/\b(by|before|due|deadline|end of|within|next)\b/.test(lower)
      ? "deadline-word"
      : null) ??
    (/\b\d{4}-\d{2}-\d{2}\b/.test(lower) ? "date" : null) ??
    (/\b\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\b/.test(lower) ? "date" : null);

  const budget =
    /(\u20b9|rs\.?|inr|\$|usd|eur|gbp)\s?[\d,]+/i.test(sentence) ||
    /\b(budget|pay|cost|price|quote|fee|per hour|per month)\b/i.test(lower)
      ? "money"
      : null;

  const responsibility =
    /\b(i|we)(?:'ll| will| can| shall| are going to)?\s+(send|provide|share|give|supply|handle|take care of|manage)\b/i.test(sentence) ||
    /\b(client|you|your team|customer)\s+(will|can|should|is going to)\s+(provide|send|share|supply|handle)\b/i.test(sentence) ||
    /\bprovided by\b/i.test(lower) ||
    /\b(you|we) (handle|own|take care of)\b/i.test(lower)
      ? "responsibility"
      : null;

  const hasDoneDefinition =
    /\b(done when|definition of done|sign.?off|signed off|acceptance|handover|hand over|approved by|final approval|revisions?|round of changes)\b/i.test(
      lower
    );

  const hasNumber =
    /\b\d+\b/.test(sentence) ||
    /(\u20b9|rs\.?|inr|\$|usd|eur)\s?[\d,]+/i.test(sentence);

  const hasRequirementVerb = anyTerm(lower, REQUIREMENT_VERBS) !== null;

  return {
    feature: anyTerm(lower, FEATURE_NOUNS),
    deliverable: anyTerm(lower, DELIVERABLE_NOUNS),
    tech: anyTerm(lower, TECH_TERMS),
    deadline,
    budget,
    responsibility,
    hasNumber,
    hasRequirementVerb,
    hasDoneDefinition
  };
}

/* ------------------------------------------------------------------ */
/* Point extraction                                                    */
/* ------------------------------------------------------------------ */

function categoryFor(s: Signals): Category {
  if (s.deadline) return "deadline";
  if (s.budget) return "budget";
  if (s.responsibility) return "responsibility";
  if (s.deliverable) return "deliverable";
  if (s.feature) return "feature";
  if (s.tech) return "technology";
  return "other";
}

/**
 * The same sentence with the vague words taken out. Shown to the user as a
 * reading aid, never as a quote, so it stays clear which part came from the client.
 */
function stripVague(sentence: string, vagueTerms: string[]): string {
  let s = sentence;
  for (const term of vagueTerms) {
    const re = new RegExp(
      `(^|[^a-z0-9-])${escapeRegExp(term).replace(/\\ /g, "\\s+")}(s|es)?([^a-z0-9-]|$)`,
      "gi"
    );
    s = s.replace(re, "$1$3");
  }
  s = s.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").replace(/,\s*,/g, ",").trim();
  s = s.replace(/[.!?;]+$/, "");
  if (s.split(" ").length < 4) return "";
  // A reading that ends on a conjunction or a bare "is," is not a reading.
  if (/(^|\s)(and|or|but|to|for|with|of|a|an|the|is|are|was|were|it)\s*$/i.test(s)) return "";
  if (/\b(is|are|was|were|should|would|will)\s*,/i.test(s)) return "";
  return s;
}

/**
 * A short restatement that reads as a requirement rather than as the client's
 * question. Only the framing words are removed; the substance stays untouched.
 */
function restate(sentence: string): string {
  let s = stripBullet(sentence).replace(/\s+/g, " ");
  s = s.replace(/^(can|could|would|will)\s+you\s+(please\s+)?/i, "");
  s = s.replace(/^(please\s+)/i, "");
  s = s.replace(/^(we|i)\s+(need|want|would like)\s+/i, "");
  s = s.replace(/^(make|build|create|do|give)\s+(us|me)\s+/i, "");
  s = s.replace(/[.!?;]+$/, "").trim();
  if (s.length > 0) s = s.charAt(0).toUpperCase() + s.slice(1);
  if (s.length > 140) s = s.slice(0, 137).trimEnd() + "\u2026";
  return s;
}

export function extractPoints(original: string): Point[] {
  const sentences = splitSentences(original);
  const points: Point[] = [];
  let n = 0;

  for (const sentence of sentences) {
    const signals = readSignals(sentence.text);
    const vagueHere = findVagueTerms(sentence.text);

    const interesting =
      signals.hasRequirementVerb ||
      signals.feature !== null ||
      signals.deliverable !== null ||
      signals.tech !== null ||
      signals.deadline !== null ||
      signals.budget !== null ||
      signals.responsibility !== null;

    if (!interesting) continue;

    // A sentence counts as confirmed when it names something checkable and
    // carries no vague wording: a number, a named technology, an assigned
    // responsibility, a named deliverable or feature, a date, or a stated
    // budget. Anything else is kept as unclear rather than quietly resolved.
    const checkable =
      signals.hasNumber ||
      signals.tech !== null ||
      signals.responsibility !== null ||
      signals.feature !== null ||
      signals.deliverable !== null ||
      signals.deadline !== null ||
      signals.budget !== null;

    const vagueOnly = vagueHere.length > 0;
    const label: Label = checkable && !vagueOnly ? "confirmed" : "unclear";

    const vagueList = unique(vagueHere.map((v) => v.term));
    const settled = stripVague(sentence.text, vagueList);
    const note = vagueOnly
      ? `Vague wording: ${vagueList.join(", ")}.` +
        (settled.length > 0
          ? ` Read without those words it says: "${settled}". What is missing is what they mean here.`
          : " The request does not say what this means here.")
      : label === "unclear"
        ? "Stated, but without a number, a name or a date that would make it checkable."
        : "";

    n += 1;
    points.push({
      id: `p${n}`,
      label,
      category: categoryFor(signals),
      text: restate(sentence.text),
      quote: sentence.text,
      note
    });
  }
  return points;
}

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

/* ------------------------------------------------------------------ */
/* Missing decisions                                                   */
/* ------------------------------------------------------------------ */

interface MissingRule {
  key: string;
  title: string;
  priority: number;
  why: string;
  question: string;
  present: (points: Point[], original: string) => boolean;
}

const MISSING_RULES: MissingRule[] = [
  {
    key: "deadline",
    title: "Deadline",
    priority: 1,
    why: "Without a date nothing can be sequenced, and a late delivery is the most common way a project turns into a dispute.",
    question:
      "What is the date you need this live by, and is that a hard date or a target? If there is an event or launch behind it, what is that date?",
    present: (points) =>
      points.some((p) => p.category === "deadline" && p.label === "confirmed")
  },
  {
    key: "definition-of-done",
    title: "Definition of done",
    priority: 2,
    why: "The request does not say what counts as finished, so there is no shared test for the last day of work.",
    question:
      "What has to be true for you to call this finished? Who signs it off, and how many rounds of changes are included before it counts as delivered?",
    present: (_points, original) =>
      /\b(done when|definition of done|sign.?off|acceptance|approved by|final approval|handover)\b/i.test(
        original
      )
  },
  {
    key: "pages",
    title: "Pages, screens or routes",
    priority: 3,
    why: "The scope of what gets built is not listed, so the size of the job is unknown to both sides.",
    question:
      "Which pages or screens must exist in the first version, and which ones are definitely out of scope?",
    present: (points) =>
      points.some(
        (p) =>
          (p.category === "feature" || p.category === "deliverable") &&
          /\b(page|pages|screen|screens|route|routes|section|sections)\b/i.test(p.quote)
      )
  },
  {
    key: "features",
    title: "Feature list",
    priority: 4,
    why: "The features are described in general terms rather than as a list that can be checked off.",
    question:
      "Can you list the features this must have on day one, in the order you would miss them if they were not there?",
    present: (_points, original) =>
      FEATURE_NOUNS.filter((n) => hasTerm(original.toLowerCase(), n)).length >= 2
  },
  {
    key: "content",
    title: "Content ownership",
    priority: 5,
    why: "The request does not say who supplies the words, images, product data or copy, which is a common cause of delay.",
    question:
      "Who is providing the content, images and text, in what format, and by when? What happens if it arrives late?",
    present: (points, original) =>
      /\b(content|copy|text|images?|photos?|logo|branding|catalogue|catalog|data)\b/i.test(original) &&
      points.some(
        (p) =>
          p.category === "responsibility" &&
          /\b(content|copy|text|images?|photos?|logo|branding|catalogue|catalog|data)\b/i.test(p.quote)
      )
  },
  {
    key: "responsibilities",
    title: "Responsibilities",
    priority: 6,
    why: "Hosting, domain, accounts, testing and deployment are not assigned to either side.",
    question:
      "Who owns the domain, hosting and any third-party accounts, and who is responsible for testing and deployment?",
    present: (points) =>
      points.some(
        (p) =>
          p.category === "responsibility" &&
          /\b(host|hosting|domain|deploy|deployment|server|account|accounts|testing|test)\b/i.test(p.quote)
      )
  },
  {
    key: "budget",
    title: "Budget",
    priority: 7,
    why: "Money is mentioned without a number, so the size of the job cannot be matched to what the client expects to pay.",
    question:
      "What is the budget range for this, and does it cover hosting and any paid services?",
    present: (points) =>
      points.some((p) => p.category === "budget" && p.label === "confirmed")
  }
];

export function findMissingDecisions(points: Point[], original: string): MissingDecision[] {
  const missing: MissingDecision[] = [];
  for (const rule of MISSING_RULES) {
    if (
      rule.key === "budget" &&
      !/\b(budget|pay|cost|price|quote|fee|\u20b9|rs\.?|inr|\$)\b/i.test(original)
    ) {
      // Only raise budget when money was actually mentioned.
      continue;
    }
    if (!rule.present(points, original)) {
      missing.push({
        key: rule.key,
        title: rule.title,
        why: rule.why,
        question: rule.question,
        priority: rule.priority
      });
    }
  }
  return missing.sort((a, b) => a.priority - b.priority);
}

/* ------------------------------------------------------------------ */
/* Quote verification                                                  */
/* ------------------------------------------------------------------ */

/**
 * The product's central guarantee: a point may only stay Confirmed while its
 * quote is an exact substring of the request. Anything else is demoted.
 */
export function verifyQuotes(
  points: Point[],
  original: string
): { points: Point[]; checked: number; verified: number; demoted: number } {
  let checked = 0;
  let verified = 0;
  let demoted = 0;
  const out = points.map((p) => {
    if (p.label === "missing") return p;
    checked += 1;
    const ok = p.quote.length > 0 && original.includes(p.quote);
    if (ok) {
      verified += 1;
      return p;
    }
    demoted += 1;
    return {
      ...p,
      label: "unclear" as Label,
      note:
        "The quote could not be matched to the request word for word, so this is not treated as confirmed."
    };
  });
  return { points: out, checked, verified, demoted };
}

/* ------------------------------------------------------------------ */
/* Checklist, questions, brief                                         */
/* ------------------------------------------------------------------ */

export function buildChecklist(points: Point[], missing: MissingDecision[]): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  for (const p of points) {
    if (p.category === "deliverable" || p.category === "feature" || p.category === "technology") {
      items.push({ text: p.text, quote: p.quote, confirmed: p.label === "confirmed" });
    }
  }
  for (const m of missing) {
    items.push({ text: `${m.title}: to be confirmed with the client`, quote: "", confirmed: false });
  }
  return items;
}

/**
 * The question to put back to the client for one vague phrase. Specific beats
 * generic: "how fast is fast enough" gets an answer, "what do you mean" does not.
 */
export function questionForTerm(term: string, quote: string): string {
  const t = term.toLowerCase();
  const quality = [
    "modern", "clean", "sleek", "minimal", "professional", "simple", "nice",
    "good", "proper", "appealing", "engaging", "intuitive", "seamless",
    "powerful", "robust", "high quality", "high-quality", "best",
    "state of the art", "cutting edge"
  ];
  if (quality.includes(t)) {
    return `When you say "${term}", what would make it that for you? Name one site or app you would point to as the standard, and what you like about it.`;
  }
  if (["fast", "quick", "quickly", "optimized"].includes(t)) {
    return `How fast is fast enough, and where does it matter most? Which page or action, and how many seconds is acceptable?`;
  }
  if (["asap", "soon", "later"].includes(t)) {
    return `Which date do you actually need this by, and is anything (a launch, an event, a season) setting that date?`;
  }
  if (t === "scalable") {
    return `How many users or records should this handle in the first year, and what happens today when it gets busy?`;
  }
  if (t === "secure") {
    return `What does secure mean for this project: which data, who must not see it, and what has to be logged?`;
  }
  if (t === "responsive") {
    return `Which devices and screen sizes must this work on, and is mobile a must-have or a nice-to-have?`;
  }
  if (["around", "roughly", "approximately"].includes(t)) {
    return `Is that figure a ceiling, and what does it need to include: build only, or hosting and paid services too?`;
  }
  if (["maybe", "possibly", "if possible", "ideally", "would be nice", "some", "several", "a few", "etc", "and more", "things", "stuff"].includes(t)) {
    return `Taking "${quote}": which of those are in the first version, and which can wait? A list is enough.`;
  }
  if (["similar to", "something like"].includes(t)) {
    return `Which parts of that should match, and which should be different for you?`;
  }
  if (["flexible", "reasonable", "affordable"].includes(t)) {
    return `What range are you working with, and does it cover hosting and any paid services?`;
  }
  if (["tbd", "to be decided", "as needed"].includes(t)) {
    return `When will that be decided, and who decides it?`;
  }
  return `What does "${term}" mean in practice here, so we are measuring the same thing? ("${quote}")`;
}

export function buildQuestions(missing: MissingDecision[], points: Point[]): Question[] {
  const questions: Question[] = missing.map((m) => ({
    priority: m.priority,
    text: m.question,
    because: m.why
  }));

  // Unclear sentences get a question of their own, after the blocking gaps.
  let extra = 10;
  const asked = new Set<string>();
  for (const p of points) {
    if (p.label !== "unclear") continue;
    const terms = findVagueTerms(p.quote).map((v) => v.term);
    const term = terms[0] ?? "";
    const text = term
      ? questionForTerm(term, p.quote)
      : `You wrote "${p.quote}". What does that need to mean in practice, so we are measuring the same thing?`;
    if (asked.has(text)) continue;
    asked.add(text);
    extra += 1;
    questions.push({
      priority: extra,
      text,
      because: terms.length > 0 ? `Vague wording in the request: ${unique(terms).join(", ")}.` : p.note
    });
  }
  return questions.sort((a, b) => a.priority - b.priority);
}

function quoteBlock(quote: string): string {
  return quote
    .split("\n")
    .map((line) => `  > ${line.trim()}`)
    .join("\n");
}

export function buildBrief(review: Omit<Review, "brief">): string {
  const lines: string[] = [];
  const confirmed = review.points.filter((p) => p.label === "confirmed");
  const unclear = review.points.filter((p) => p.label === "unclear");

  lines.push("DRAFT BRIEF");
  lines.push("");
  lines.push(
    'Built only from the client\'s own words. Anything the request does not settle is marked "To be confirmed" rather than filled in.'
  );
  lines.push("");
  lines.push("1. THE REQUEST, AS IT WAS SENT");
  lines.push(quoteBlock(review.original.trim()));
  lines.push("");

  lines.push("2. CONFIRMED REQUIREMENTS");
  if (confirmed.length === 0) {
    lines.push("  None yet. Nothing in the request is stated precisely enough to count as agreed.");
  } else {
    for (const p of confirmed) {
      lines.push(`  - ${p.text}`);
      lines.push(quoteBlock(p.quote));
    }
  }
  lines.push("");

  lines.push("3. UNCLEAR WORDING THAT NEEDS AN ANSWER");
  if (unclear.length === 0) {
    lines.push("  None found.");
  } else {
    for (const p of unclear) {
      lines.push(`  - "${p.quote}"`);
      lines.push(`    ${p.note}`);
    }
  }
  lines.push("");

  lines.push("4. DECISIONS STILL MISSING");
  if (review.missing.length === 0) {
    lines.push("  None found.");
  } else {
    for (const m of review.missing) {
      lines.push(`  - ${m.title}: To be confirmed. ${m.why}`);
    }
  }
  lines.push("");

  lines.push("5. DELIVERABLES CHECKLIST");
  for (const item of review.checklist) {
    lines.push(`  [ ] ${item.text}${item.confirmed ? "" : "  (to be confirmed)"}`);
  }
  lines.push("");

  lines.push("6. QUESTIONS FOR THE CLIENT");
  review.questions.forEach((q, i) => {
    lines.push(`  ${i + 1}. ${q.text}`);
  });
  lines.push("");
  lines.push(
    `Prepared with BriefReady. ${review.stats.quotesVerified} of ${review.stats.quotesChecked} quoted points were checked word for word against the request.`
  );
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function reviewRequest(original: string): Review {
  const text = original ?? "";
  const extracted = extractPoints(text);
  const verified = verifyQuotes(extracted, text);
  const missing = findMissingDecisions(verified.points, text);
  const checklist = buildChecklist(verified.points, missing);
  const questions = buildQuestions(missing, verified.points);
  const vague = findVagueTerms(text);

  const sentences = splitSentences(text).length;
  const firstLine = text.trim().split("\n")[0] ?? "";
  const summary =
    firstLine.length > 0
      ? firstLine.length > 84
        ? firstLine.slice(0, 81).trimEnd() + "\u2026"
        : firstLine
      : "No request pasted yet.";

  const partial: Omit<Review, "brief"> = {
    original: text,
    summary,
    points: verified.points,
    vague,
    missing,
    checklist,
    questions,
    stats: {
      sentences,
      confirmed: verified.points.filter((p) => p.label === "confirmed").length,
      unclear: verified.points.filter((p) => p.label === "unclear").length,
      missing: missing.length,
      quotesChecked: verified.checked,
      quotesVerified: verified.verified,
      demoted: verified.demoted
    }
  };

  return { ...partial, brief: buildBrief(partial) };
}

export const SAMPLES: { name: string; text: string }[] = [
  {
    name: "Bakery website",
    text:
      "We need a modern website for our bakery. It should look simple and fast. It needs a menu page, an about page and maybe online ordering later. We'll send the photos. Budget is flexible, we need it ASAP."
  },
  {
    name: "Workout app",
    text:
      "Build a mobile app for tracking gym workouts. Users should be able to log sets and reps, see progress charts, and share a workout with a friend. It should feel similar to Strava but for weights. Deadline is end of January. I'll provide the branding and the app store account."
  },
  {
    name: "Sales dashboard",
    text:
      "Can you make us a dashboard that shows our sales from Shopify? It should look professional and be easy to use. We can pay around 50,000. Also add some reports for the management team, and make sure it works on mobile."
  }
];
