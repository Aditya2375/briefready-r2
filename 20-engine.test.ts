/**
 * BriefReady engine tests.
 *
 * Run with: npm test
 *
 * These cover the promise the product makes: a point can only stay confirmed
 * while its quote is in the request word for word, vague wording is caught, the
 * decisions that block work are checked by name, and questions come out in the
 * order that unblocks the most.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  SAMPLES,
  buildChecklist,
  buildQuestions,
  extractPoints,
  findMissingDecisions,
  findVagueTerms,
  questionForTerm,
  reviewRequest,
  splitSentences,
  verifyQuotes,
  type Point
} from "./engine.js";

test("sentences are split and keep their offsets", () => {
  const text = "We need a site. It must be fast! Budget is 50,000.";
  const sentences = splitSentences(text);
  assert.equal(sentences.length, 3);
  for (const s of sentences) {
    assert.equal(text.slice(s.start, s.start + s.text.length), s.text);
  }
});

test("bullets and newlines split into separate sentences", () => {
  const text = "- a menu page\n- an about page\n- a contact form";
  const sentences = splitSentences(text);
  assert.equal(sentences.length, 3);
  assert.equal(sentences[0].text, "- a menu page");
});

test("vague terms are found with their exact quote", () => {
  const source = "It should look modern and load fast. ASAP please.";
  const hits = findVagueTerms(source);
  const terms = hits.map((h) => h.term);
  assert.ok(terms.includes("modern"));
  assert.ok(terms.includes("fast"));
  assert.ok(terms.includes("asap"));
  for (const h of hits) assert.ok(source.includes(h.quote));
});

test("a precise request produces confirmed points with quotes", () => {
  const review = reviewRequest(SAMPLES[1].text);
  const confirmed = review.points.filter((p) => p.label === "confirmed");
  assert.ok(confirmed.length >= 3, `expected several confirmed points, got ${confirmed.length}`);
  for (const p of confirmed) {
    assert.ok(SAMPLES[1].text.includes(p.quote), "every confirmed quote is in the request");
  }
});

test("a vague request produces no invented requirements", () => {
  const review = reviewRequest("We need a modern website. Make it fast and clean.");
  const confirmed = review.points.filter((p) => p.label === "confirmed");
  assert.equal(confirmed.length, 0, "nothing in that request is precise enough to confirm");
  assert.ok(review.vague.length >= 3);
});

test("quote verification demotes a point whose quote is not in the request", () => {
  const original = "Build a dashboard for sales.";
  const fake: Point[] = [
    { id: "p1", label: "confirmed", category: "feature", text: "A sales dashboard", quote: "Build a dashboard for sales.", note: "" },
    { id: "p2", label: "confirmed", category: "feature", text: "An admin panel", quote: "an admin panel with roles", note: "" }
  ];
  const result = verifyQuotes(fake, original);
  assert.equal(result.checked, 2);
  assert.equal(result.verified, 1);
  assert.equal(result.demoted, 1);
  assert.equal(result.points[1].label, "unclear");
  assert.match(result.points[1].note, /could not be matched/);
});

test("a stated deadline closes the deadline gap", () => {
  const review = reviewRequest(SAMPLES[1].text);
  assert.ok(!review.missing.some((m) => m.key === "deadline"));
});

test("a missing deadline is raised as the first question", () => {
  const review = reviewRequest(SAMPLES[2].text);
  assert.equal(review.questions[0].priority, 1);
  assert.match(review.questions[0].text, /date you need this live by/i);
});

test("definition of done is raised when nobody defines it", () => {
  const review = reviewRequest(SAMPLES[0].text);
  assert.ok(review.missing.some((m) => m.key === "definition-of-done"));
});

test("a defined handover closes the definition-of-done gap", () => {
  const review = reviewRequest(
    "Build a booking page. It is done when the client signs off after one round of changes. Deadline is 20 January."
  );
  assert.ok(!review.missing.some((m) => m.key === "definition-of-done"));
});

test("content ownership closes when the client says who sends the content", () => {
  const withContent = reviewRequest("We need a website. We'll send the photos and the copy.");
  assert.ok(!withContent.missing.some((m) => m.key === "content"));
  const withoutContent = reviewRequest("We need a website. Deadline is 20 January.");
  assert.ok(withoutContent.missing.some((m) => m.key === "content"));
});

test("budget is only raised when money is mentioned", () => {
  const noMoney = reviewRequest("Build a dashboard. Deadline is 20 January.");
  assert.ok(!noMoney.missing.some((m) => m.key === "budget"));
  const vagueMoney = reviewRequest("Build a dashboard. We can pay around 50,000.");
  assert.ok(vagueMoney.missing.some((m) => m.key === "budget"));
});

test("questions are ordered by priority and never duplicated", () => {
  const review = reviewRequest(SAMPLES[0].text);
  const priorities = review.questions.map((q) => q.priority);
  assert.deepEqual(priorities, [...priorities].sort((a, b) => a - b));
  const texts = review.questions.map((q) => q.text);
  assert.equal(new Set(texts).size, texts.length);
});

test("each vague term gets a question that can be answered", () => {
  assert.match(questionForTerm("modern", "x"), /name one site or app/i);
  assert.match(questionForTerm("fast", "x"), /how many seconds/i);
  assert.match(questionForTerm("asap", "x"), /which date/i);
  assert.match(questionForTerm("some", "x"), /which of those/i);
});

test("the checklist keeps unresolved items visible", () => {
  const review = reviewRequest(SAMPLES[0].text);
  assert.ok(review.checklist.length > 0);
  assert.ok(review.checklist.some((i) => !i.confirmed && /to be confirmed/.test(i.text)));
});

test("checklist and questions can be rebuilt from the parts", () => {
  const points = extractPoints(SAMPLES[1].text);
  const missing = findMissingDecisions(points, SAMPLES[1].text);
  const checklist = buildChecklist(points, missing);
  const questions = buildQuestions(missing, points);
  assert.ok(checklist.length >= missing.length);
  assert.ok(questions.length >= missing.length);
});

test("the brief carries the original words and the unresolved gaps", () => {
  const review = reviewRequest(SAMPLES[0].text);
  assert.match(review.brief, /1\. THE REQUEST, AS IT WAS SENT/);
  assert.ok(review.brief.includes("We need a modern website for our bakery."));
  assert.match(review.brief, /To be confirmed/);
  assert.match(review.brief, /QUESTIONS FOR THE CLIENT/);
});

test("empty and whitespace input do not crash", () => {
  const empty = reviewRequest("");
  assert.equal(empty.points.length, 0);
  assert.equal(empty.stats.quotesChecked, 0);
  assert.match(empty.brief, /DRAFT BRIEF/);
  const spaces = reviewRequest("   \n\t  ");
  assert.equal(spaces.points.length, 0);
});

test("every sample keeps its quote guarantee", () => {
  for (const sample of SAMPLES) {
    const review = reviewRequest(sample.text);
    assert.equal(review.stats.demoted, 0, `${sample.name} should not demote any quote`);
    assert.equal(review.stats.quotesChecked, review.stats.quotesVerified);
    for (const p of review.points) {
      if (p.label === "confirmed") assert.ok(sample.text.includes(p.quote));
    }
  }
});
