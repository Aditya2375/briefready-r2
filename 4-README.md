# BriefReady

Paste one vague project request, get a draft brief that separates what the client actually said from what they did not.

Live: https://lucky-horse-e8ff8b.netlify.app/

## The problem it takes on

Freelancers and small teams get project requests by chat and email, and those requests routinely leave out the pages, the features, who owns the content, the deadline and what "finished" means. When the builder guesses those, the client and the builder walk away expecting two different products. The gap shows up later as rework, missed dates and arguments about scope.

BriefReady works on one step of that: the clarification between receiving a vague request and starting work.

## What it does

- Takes one pasted request and keeps the original words on screen.
- Splits out what is stated: deliverables, features, technologies, dates, budgets, responsibilities.
- Labels every point **Confirmed**, **Unclear** or **To be confirmed**, and quotes the client's exact phrase beside it.
- Flags vague wording ("modern", "simple", "fast", "ASAP", "some", "similar to") and turns each one into a question a client can answer.
- Checks the decisions that most often cause rework: deadline, definition of done, pages or screens, feature list, content ownership, responsibilities, and budget when money comes up.
- Produces a deliverables checklist and a prioritised question list, both editable and copyable, plus the whole review as one draft brief.

## The rule it lives by

No point can appear as **Confirmed** without a verbatim quote from the request, and a verification pass re-checks every quote against the original text. A quote that is not there word for word gets demoted to **Unclear** automatically. A tool that produces a confident brief full of invented scope is worse than no tool, so the engine is built so it cannot do that.

Nothing is filled in to look complete. A gap stays a gap and becomes a question.

## How it works

1. **Split.** The request is cut into sentences, each keeping its offset in the original text so quotes can be proved later.
2. **Read.** Each sentence is checked for a named deliverable, a feature noun, a technology, a date, a budget figure, an assigned responsibility, or a number.
3. **Flag.** A hand-maintained lexicon of vague terms and hedges is matched against the text. Each hit is paired with a question specific to that term.
4. **Verify.** Every point keeps its quote. `verifyQuotes` checks each quote is an exact substring of the request and demotes anything that is not.
5. **Assemble.** Missing decisions become "To be confirmed" rows and the top of the question list; confirmed items become the checklist; everything is written into one editable brief.

The whole review is produced by fixed rules. The same request always gives the same review.

## What it does not do

- It does not write proposals, estimate prices, or manage the project after kickoff.
- It does not guess. An unsettled decision is printed as "To be confirmed".
- It does not send anything anywhere. Copying and editing are yours.
- It does not store your request on a server, because there is no server.

## Privacy

There is no backend. The request is processed in the browser and kept only in `localStorage` so a refresh does not lose it. Nothing is uploaded, and there is no analytics or tracking script.

## Running it locally

No build step is needed to view the site: the compiled JavaScript is committed beside the TypeScript.

```
git clone https://github.com/Aditya2375/briefready-r2
cd briefready
python3 -m http.server 8000     # then open http://localhost:8000
```

To rebuild after changing the TypeScript sources:

```
npm install
npm run build      # tsc: engine.ts and app.ts -> engine.js and app.js
npm test           # 19 engine tests
```

## Repository layout

```
index.html         the page
styles.css         styles
engine.ts          the rule layer: extraction, classification, quote verification, questions
app.ts             the interface layer: rendering, editing, copy
engine.js, app.js  the compiled JavaScript the page loads (committed, so no build step is needed)
engine.test.ts     engine tests, run with `npm test`
```

## Built with

Plain TypeScript compiled to JavaScript, no framework, no dependencies at runtime, hosted as a static site on Netlify. Written by Aditya Kulkarni for CodeEncoders 2026, with AI coding assistants used during development; the product itself calls no AI model at runtime, which is why the same request always produces the same review.

## Licence

MIT. See `LICENSE`.
