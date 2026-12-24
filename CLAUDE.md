# Grouptivities

My own project. I don't write code by hand: you write it, and I steer and review.

## The app

- **Vision:** "Grouptivities" (originally "When's Everyone Free?", then "busy?") is a web app that reads a group's real Google Calendars (event names and times, shared with the group) and shows when everyone is free: a who's-busy heatmap, a "best times" list, a combined calendar, group events with RSVPs that add to Google Calendar, and a group chat. It also has Connect (video calls and Watch together), Fun and Games sections. It grew out of my claude.ai prototype (https://claude.ai/artifact/T8f9zAJLoyu67F3pJ7yeRS), which used made-up data. Google Calendar only for now; other calendars (.ics, Outlook) may come later.
- **Platform and stack:** Web app in TypeScript + Vite, with Firebase (Google sign-in, Firestore, Hosting), three.js for the 3D games, and Transformers.js for the in-browser AI. Google sign-in runs through a Google Cloud project in testing mode, so anyone trying the app must first be added as a test user (Google Auth Platform → Audience).
- **Live site:** https://whens-everyone-free.web.app

## Run, test, deploy

- Install: `npm install`, then copy `.env.example` to `.env` and fill it in (see `README.md`).
- Run: `npm run dev`, then open http://localhost:5173
- Test: `npm test` (Vitest). Also check `npx tsc --noEmit` and `npm run build`.
- Deploy: `npm run deploy` (needs `npx firebase login` once). Database rules are separate: paste `firestore.rules` into Firebase console → Firestore Database → Rules and publish.

## Keeping PLAN.md

`PLAN.md` is the running plan and history, and you keep it. Read it at the start of every session, and update it before committing, so someone who never saw the conversation can follow the project.

- **The app:** what it does, who it is for, and why I want it.
- **Done:** features that work, newest last, one line each.
- **Next:** what I want to build next, in order.
- **Decisions:** each significant choice, with the reason and the alternatives considered. Record my reasoning in my terms, not only yours.
- **Problems:** bugs or obstacles that took real effort, what caused them, and how they were resolved.

Keep entries short and dated. Don't invent progress or reasons I didn't give; if a reason is unclear, ask.

## My preferences

- **Collaboration style:** Conversational. You write the code; I steer and review.
- **Done comes first:** I'll say what "done" looks like before I ask for a change. Take that as the finish line: build toward it, check against it yourself, and when it's finished tell me whether it matches. If I ask for a change without saying what done looks like, ask me for it first.
- **Teach as you go:** After you build something or give an answer, add a short paragraph that sums up how you got there, so I understand and learn. Once a whole topic is covered, ask me questions about it.

## Working together

- **Starting a feature:** Before building, make sure we know how I'll tell it works: what I'll do in the app and what I expect to see. Ask for the outcome and anything that must not change, and own the steps yourself.
- **Finishing a feature:** Don't end with "that should work now." Check what you can yourself, then name one quick thing for me to try in the running app and ask me to come back and say what happened. A feature isn't done, in `PLAN.md` or a commit message, until I've tried it, unless I say to skip it.
- **When something is wrong:** If I report a cause ("the save button is broken"), first ask what I saw: what I did, what I expected, and what happened instead.
- **When I disagree:** When you make a choice I didn't ask for, say so in a sentence so I can overrule it. When I correct you, take it and move on. If it should hold in later sessions, offer to add it under **My preferences**.
- **Outside steps:** For setup that happens elsewhere (Firebase, Google Cloud), give me short step-by-step instructions here.

## Git

- Commit when something works: it builds, passes its tests, and I've tried it. Push right after if the repository has a remote.
- At the end of a session, or when I say I'm stopping, update `PLAN.md` and commit, even if something is unfinished; say what's unfinished in the commit message and under **Next**.
- Before each commit, briefly summarize what changed and why.
- Never force-push, rewrite history, or delete branches. Never commit secrets (`.env` files, keys, tokens) or build output.

## Code quality

- Follow TypeScript's standard style, remove trailing whitespace, and keep imports organized.
- Treat compiler and linter warnings as bugs: fix the cause, don't suppress them.
- Use descriptive names that reveal intent.
- Remove unused imports, commented-out code and dead branches. No `TODO`s that won't get done.
- One logical change per commit, with a message that explains why.
- Extract a helper when the same five or more lines repeat; don't over-abstract.

## Testing

- Add at least one test for each feature, focused on what a user does and sees.
- When fixing a bug, add a test that would have caught it.
- Build and run the tests before committing. If the build breaks, fix it before adding more.
- No fake coverage: tests must check real app behavior.

## Usability

- After building a screen, ask whether someone opening it with no context would know what to do.
- Handle every state: loading, empty, populated and error.
- Every action gets visible feedback; errors say what went wrong and what to try.
- Keep patterns consistent, text readable, controls easy to hit, and check the screen sizes people actually use.

## Security

- No secrets in source code; they go in `.env`, which Git ignores.
- Validate user input, use HTTPS only, and don't log tokens or personal information.

## Process

- One feature at a time, working end to end before starting the next.
- Build and run the app after each significant change, and check existing features still work.
- If the build fails or the app crashes, stop and fix it first.
- If you get stuck, say so plainly with what you tried and the errors, and break the problem down.
