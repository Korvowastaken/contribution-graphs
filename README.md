# Contribution Graphs

A friendly race to keep each other coding: everyone's daily GitHub contributions side by side, as a wall calendar
you flip through month by month, with this year's trend underneath.

## What's on the page

- **The calendar.** Two players face each other, one month per page. Each circle is a day, brighter the more was
  done. Hover or tap a day to see the numbers for both players; click it to keep them showing. The score for each
  week sits between the two, and ‹ › turn the page.
- **The tabs** at the top of each side show the player's current streak (days in a row with at least one
  contribution) and how much they've done today. A streak shows **at risk** in red when nothing's in yet
  today and the day is nearly over (the last 6 hours before midnight; change `RISK_HOURS` in `js/config.js`).
- **Score by**, top right, picks what the scores count:
  - **Contributions**: everything GitHub counts. The default.
  - **Points**: a day is worth 1 for any contribution, 2 from 2, 3 from 5 and 4 from 10 or more, so turning up
    every day beats one huge day.
  - **Days**: how many days each player contributed at all.
- **The chart** shows this year, January to December, as a 7-day daily average. Click a day for its numbers, and
  "Show in calendar" to open that month above.

## Players

The group is the list in [`js/config.js`](js/config.js):

```js
export const PLAYERS = ["korvowastaken", "SammyG02"];
```

Add a GitHub username there to add someone for everyone. Anyone can also try a different group from the page with
**+ Add player** (or the × on a name). That keeps the group in the page's address, such as
`?players=korvowastaken,SammyG02,torvalds`, so sharing the link shares the group.

With more than two players, the names on the calendar tabs become drop-downs for choosing who faces whom.

## Running it

It's plain HTML, CSS and JavaScript modules with no build step and nothing to install. Modules only load over HTTP,
so serve the folder rather than opening `index.html` as a file. Any static server works, for example:

- VS Code's Live Server extension, or
- `npx serve` or `python -m http.server` in this folder.

On Vercel it deploys as a static site as it is.

## Telegram bot

A bot keeps the group's Telegram chat in the game. Times are in the time zone set in `js/config.js`.

- **9am:** yesterday's scoreboard, the streaks going, and any streak that ended. On Mondays, also who won last
  week (Monday to Sunday, as on the calendar).
- **6pm and 10pm:** a reminder naming anyone with nothing in yet and the streak they'd lose (6pm is when the site
  starts showing **at risk**). If everyone's in, it stays quiet.
- **As it happens** (8am to 11pm): streak milestones (7, 14, 30, 50, 100 days and on), a new best day, and someone
  taking the lead for the week.

It runs as a GitHub Actions job every hour ([`bot/hourly.mjs`](bot/hourly.mjs)), and remembers what it has sent in
the Actions cache, so nothing goes out twice. To set it up:

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and keep the token it gives you.
2. Add the bot to the group, then send `/start@<the bot's username>` there.
3. Find the group's ID: `TELEGRAM_BOT_TOKEN=<token> node bot/hourly.mjs --chats` (a group's ID starts with `-`).
4. In the GitHub repo, under Settings > Secrets and variables > Actions, add the repository secret
   `TELEGRAM_BOT_TOKEN` and the repository variable `TELEGRAM_CHAT_ID`. Without them the job is skipped, so a copy of
   the repo never sends anything.
5. Try it from the Actions tab: **Telegram bot** > Run workflow sends a reminder, the morning scoreboard or last
   week's result right away.

To ping people in the reminders rather than just name them, add their Telegram usernames to `TELEGRAM` in
`js/config.js`. GitHub runs hourly jobs only on the default branch, sometimes a few minutes late, and pauses them in
a repo with no activity for 60 days.

## How it's put together

| File | What it does |
| --- | --- |
| `index.html` | The page's structure |
| `css/style.css` | All the styling |
| `js/config.js` | The players, their colors, how often to refresh, the bot's time zone |
| `js/main.js` | Wires everything together and refreshes every 5 minutes |
| `js/data.js` | Fetches everyone's contributions |
| `js/state.js` | Shared state: who's playing, the month on show, what's remembered between visits |
| `js/stats.js` | Points, streaks and the three ways to keep score |
| `js/calendar.js` | The calendar, its tabs and the page turn |
| `js/chart.js` | This year's chart |
| `js/players.js` | The players bar and + Add player |
| `js/metric-menu.js` | The Score by drop-down |
| `bot/game.mjs` | The Telegram bot's numbers and messages |
| `bot/hourly.mjs` | What the bot sends when, run every hour by `.github/workflows/telegram.yml` |
| `bot/telegram.mjs` | Sending to Telegram |

## Where the numbers come from

Each player's public contribution calendar (the green squares on a GitHub profile), via
[github-contributions-api.jogruber.de](https://github-contributions-api.jogruber.de). Worth knowing:

- These are **contributions**, not just commits: commits, pull requests, issues and reviews, one total per day.
- Private work counts only for players who've turned on "Include private contributions" in their GitHub profile
  settings.
- The data reaches back about a year, so the calendar goes back to the same month last year.
- The service limits how often it can be asked. Each visitor makes one request per player every 5 minutes, which is
  fine for a small group.
