# Contribution Graphs

A friendly race to keep each other coding: everyone's daily GitHub contributions side by side, as a wall calendar
you flip through month by month, with this year's trend underneath.

## What's on the page

- **The calendar.** Two players face each other, one month per page. Each circle is a day, brighter the more was
  done. Hover or tap a day to see the numbers for both players; click it to keep them showing. The score for each
  week sits between the two, and ‹ › turn the page. A month that's over shows its winner, the top score of all the players,
  kept the way picked in **Score by**: the month's score underlined in their color, with a 🏆. (The bot's monthly
  post always counts contributions.)
- **The tabs** at the top of each side show the player's current streak and how much they've done today. A
  streak shows **at risk** in red when nothing's in yet today and the day is nearly over (the last 6 hours before
  midnight; change `RISK_HOURS` in `js/config.js`).
  They also carry badges earned over the past year: 🔥 a streak of 30 days or more, ⚡ a day of 50 or more
  contributions, and 🏆 with the number of whole months won.
- **Streak**, top right, picks how streaks are kept:
  - **With freezes**, the default: miss a day and the streak freezes (❄) instead of breaking. Thaw it with 20
    contributions over the next 2 days and it carries on, without counting the missed day; miss another day first,
    or fall short, and it breaks. One freeze a week, Monday to Sunday. Late in the day the tab says
    **freezes tonight** while the week's freeze is still there, and **at risk** once it's been used. On the calendar, a day that froze a streak shows a ❄, faded if the streak
    broke anyway. The rule is in
    [`js/streak.js`](js/streak.js).
  - **GitHub**: days in a row with at least one contribution, and one missed day breaks it.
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

The tests cover the streak rule and the bot's messages. Run them with `npm test` (Node 20 or later, still nothing to
install). GitHub runs them on every pull request and on main.

## Telegram bot

A bot keeps the group's Telegram chat in the game. Times are in the time zone set in `js/config.js`.

- **9am:** yesterday's scoreboard, the streaks going, and any streak that froze or ended. On Mondays, also who won
  last week (Monday to Sunday, as on the calendar), and on the 1st, last month's champion 🏆, by contributions.
- **6pm:** a reminder naming anyone with nothing in yet and the streak they'd lose (when the site starts showing
  **at risk**). If everyone's in, it stays quiet.
- **11pm:** the day's end: everyone's count, who took the day, and a last call for anyone still on nothing. The
  9am scoreboard still has the final numbers.
- **As it happens** (8am to 11pm): a frozen streak thawing, streak milestones (7, 14, 30, 50, 100 days and on), a new
  best day, and someone taking the lead for the week.

The bot keeps streaks with freezes, the same rule as the site's **With freezes** ([`js/streak.js`](js/streak.js)):
the morning post says whose streak froze and by when it thaws, and the evening messages say whether a miss tonight
would freeze a streak or end it, and how much a frozen one still needs. It only talks about streaks of 2 days
or more. `/streaks` shows GitHub's streak beside it.

It runs as a GitHub Actions job every hour ([`bot/hourly.mjs`](bot/hourly.mjs)), and remembers what it has sent in
the Actions cache, so nothing goes out twice. To set it up:

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and keep the token it gives you.
2. Add the bot to the group, then send `/start@<the bot's username>` there.
3. Find the group's ID: `TELEGRAM_BOT_TOKEN=<token> node bot/hourly.mjs --chats` (a group's ID starts with `-`).
4. In the GitHub repo, under Settings > Secrets and variables > Actions, add the repository secret
   `TELEGRAM_BOT_TOKEN` and the repository variable `TELEGRAM_CHAT_ID`. Without them the job is skipped, so a copy of
   the repo never sends anything.
5. Try it from the Actions tab: **Telegram bot** > Run workflow runs the hourly job now (sending only what's due), or
   sends the reminder, the day's end, the morning scoreboard, last week's result or last month's result right away.

To show a **Telegram group** link beside the players, put the group's invite link in `TELEGRAM_GROUP` in
`js/config.js`. To ping people in the reminder and the day's end rather than just name them, add their Telegram usernames to `TELEGRAM` in
`js/config.js`. GitHub runs hourly jobs only on the default branch, sometimes a few minutes late. It would switch them off
after 60 days without a commit, so each run tells GitHub the job is still in use.

### Commands

Anyone in the group can ask the bot:

| Command | Answer |
| --- | --- |
| `/today` | Who has what in today |
| `/week` | This week so far, Monday to today, and who leads |
| `/streaks` | Everyone's streak with freezes, their best in the past year, and GitHub's streak |
| `/yesterday` | Yesterday's scoreboard |
| `/month` | This month so far, with each player's active days |
| `/lastweek` | How last week ended |
| `/lastmonth` | Last month's champion |
| `/help` | What the bot does |

Answering needs a server, so these run as a Vercel function, [`api/telegram.js`](api/telegram.js), on a deployment
of this repo. To set it up:

1. Make a secret for the webhook: run `node bot/setup.mjs x` and it prints a fresh one.
2. On the Vercel project, under Settings > Environment Variables, add `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET`, then redeploy.
3. Point the bot at it: `TELEGRAM_BOT_TOKEN=<token> TELEGRAM_WEBHOOK_SECRET=<secret> node bot/setup.mjs https://<the-site>.vercel.app`.
   That also fills in the command menu people see when they type `/`.

A deployment without those two variables doesn't answer anything. While the webhook is set, `--chats` can't list
chats; `node bot/setup.mjs --off` takes it off.

## How it's put together

| File | What it does |
| --- | --- |
| `index.html` | The page's structure |
| `css/style.css` | All the styling |
| `js/config.js` | The players, their colors, how often to refresh, where the data comes from, the bot's time zone |
| `js/main.js` | Wires everything together and refreshes every 5 minutes |
| `js/data.js` | Fetches everyone's contributions |
| `js/state.js` | Shared state: who's playing, the month on show, what's remembered between visits |
| `js/stats.js` | Points, streaks and the three ways to keep score |
| `js/streak.js` | The streak with freezes, shared with the Telegram bot |
| `js/dates.js` | Date helpers (weeks, when GitHub's day starts), shared with the Telegram bot |
| `js/calendar.js` | The calendar, its tabs and the page turn |
| `js/chart.js` | This year's chart |
| `js/players.js` | The players bar and + Add player |
| `js/metric-menu.js` | The Score by drop-down |
| `bot/game.mjs` | The Telegram bot's numbers and messages |
| `bot/hourly.mjs` | What the bot sends when, run every hour by `.github/workflows/telegram.yml` |
| `bot/commands.mjs` | The bot's answers to /today, /week and the rest |
| `bot/setup.mjs` | Points the bot at the deployed site, once |
| `bot/telegram.mjs` | Talking to Telegram |
| `api/telegram.js` | The Vercel function Telegram sends messages to |
| `test/` | Tests for the streak rule and the bot's messages, run with `npm test` |
| `package.json` | Says the JavaScript is modules, for Node and Vercel, and how to run the tests; there's nothing to install |

## Where the numbers come from

Each player's public contribution calendar (the green squares on a GitHub profile), via
[github-contributions-api.jogruber.de](https://github-contributions-api.jogruber.de). Worth knowing:

- These are **contributions**, not just commits: commits, pull requests, issues and reviews, one total per day.
- Private work counts only for players who've turned on "Include private contributions" in their GitHub profile
  settings.
- The data reaches back about a year, so the calendar goes back to the same month last year.
- The service limits how often it can be asked. Each visitor makes one request per player every 5 minutes, which is
  fine for a small group.
