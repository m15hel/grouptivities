# Grouptivities

Grouptivities shows a group of friends when they're all free. Each person signs in with Google, and the app reads their Google Calendar and turns everyone's busy hours into a shared heatmap, a list of the best times to meet, and a combined calendar. It's for small groups who are tired of asking "when are you free?" in a group chat.

![A group's combined calendar, with two people's events side by side in their own colors](docs/combined-calendar.webp)

## Try it

Open https://whens-everyone-free.web.app, sign in with Google, and start a group. Share its invite link so others can join and add their calendars.

<img src="docs/home.webp" alt="The home screen, listing your groups with a New group button" width="420">

Google hasn't verified the app yet, so the first time you sign in Google shows a "Google hasn't verified this app" warning. To continue, click **Advanced**, then **Go to whens-everyone-free.web.app**. Until it is verified, Google allows up to 100 people to sign in. The [privacy policy](https://whens-everyone-free.web.app/privacy.html) explains what the app reads from your calendar and who can see it.

Inside a group you'll find:

- **Heatmap, Best times and Combined calendar:** when people are busy over the next two weeks, the 2-hour-plus stretches when everyone is free, and everyone's events side by side.
- **Chat:** live group messages.
- **Events:** plan a hangout; it goes on your Google Calendar, and others tap "I'm going" to add it to theirs.
- **Games and Fun:** small 3D games (Basketball, Karts, Squish Room) and squishable plush toys.

## Run it from the code

You need [Node.js](https://nodejs.org) (LTS) and your own Firebase project on the free Spark plan.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Set up Firebase and Google Cloud:
   - **Authentication:** enable the Google sign-in provider.
   - **Firestore Database:** create a database and paste [`firestore.rules`](firestore.rules) into its Rules tab.
   - **Google Calendar API:** enable it in Google Cloud Console.
   - **Google Auth Platform → Audience:** add everyone who will try the app as a test user.
3. Register a web app in Firebase (Project settings → Your apps). Copy `.env.example` to `.env` and fill in its four values.
4. Start it:

   ```bash
   npm run dev
   ```

   Then open http://localhost:5173.

Run the tests with `npm test`. To publish your own copy, run `npx firebase login` once, then `npm run deploy`.

## Built with

TypeScript and Vite; Firebase for Google sign-in, the Firestore database and hosting; the Google Calendar API; three.js for the 3D games; and Transformers.js, which runs a small AI model in the browser to spot "free time" events. Tests use Vitest.

## How it was made

I built Grouptivities by directing [Claude Code](https://claude.com/claude-code): I decided what to build and tried each feature, and Claude Code wrote the code. [`PLAN.md`](PLAN.md) records the features, decisions and problems along the way.
