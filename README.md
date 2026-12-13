# Contribution Graphs

A friendly race to keep each other coding: everyone's daily GitHub contributions side by side, as a wall calendar
you flip through month by month, with this year's trend underneath.

## What's on the page

- **The calendar.** Two players face each other, one month per page. Each circle is a day, darker the more was
  done. Hover or tap a day to see the numbers for both players; click it to keep them showing. A line under the
  calendar then offers **Details**: the public repositories each committed to that day, and how much went to private
  ones. It stays open or closed the way it was last left on that device. The score for each
  week sits between the two, and ‹ › turn the page. A month that's over shows its winner, the top score of all the players,
  kept the way picked in **Score by**: the month's score underlined in their color, with a crown. (The bot's monthly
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

The Telegram bot keeps its own players for each chat, added there with `/iam` or `/addplayer` (see below), and `/site`
links to the page with that chat's players.

## Running it

It's plain HTML, CSS and JavaScript modules with no build step and nothing to install. Modules only load over HTTP,
so serve the folder rather than opening `index.html` as a file. Any static server works, for example:

- VS Code's Live Server extension, or
- `npx serve` or `python -m http.server` in this folder.

On Vercel it deploys as a static site as it is.

The tests cover the streak rule, the bot's messages and its commands. Run them with `npm test` (Node 20 or later, still nothing to
install). GitHub runs them on every pull request and on main.

## Telegram bot

A bot keeps Telegram chats in the game. It can be in any number of groups (or a private chat), and each one keeps its
own players, its own time zone and its own scoreboards. Add the bot to a group, and everyone joins with
`/iam <their GitHub username>`.

### Commands

Anyone in the chat can use any of these:

| Command | Answer |
| --- | --- |
| `/iam <github>` | Join as that GitHub user. The bot pings you by your Telegram username |
| `/addplayer <github> [@telegram]` | Add someone, with their Telegram username to ping them. For a player already in, it changes who to ping |
| `/removeplayer [github]` | Take someone out. On its own, it offers a button for each player, then asks to make sure |
| `/players` | Who's playing in this chat, with a link to them on the calendar page |
| `/timezone [zone]` | The chat's time zone, or change it, such as `/timezone Europe/Berlin`. New chats start on `TIME_ZONE` in `js/config.js` |
| `/site` | The calendar page with this chat's players |
| `/private [off]` | Show the names of your private repositories in this chat, and only this one (see below), or stop. Comes with an **Allow in this chat** button, and messages about it have a **Stop showing** button |
| `/today` | Who has what in today, and which repositories it went to |
| `/week` | This week so far, Monday to today, and who leads |
| `/month` | This month so far, with each player's active days |
| `/streaks` | Everyone's streak with freezes, their best in the past year, and GitHub's streak |
| `/yesterday` | Yesterday's scoreboard |
| `/lastweek` | How last week ended |
| `/lastmonth` | Last month's champion |
| `/help` | What the bot does |

### Matches

Anyone who has joined with `/iam` can challenge other players to a match: a race over the days they pick, by
contributions.

| Command | Answer |
| --- | --- |
| `/vs [player] [length] [start] [for stake]` | On its own: buttons to pick who to challenge, for how long and from when. Or all in one go, with one or more players, by GitHub or Telegram username: `/vs ben 2w tomorrow for loser buys coffee`. The length is in days, weeks or months (`5d`, `2w`, `1m` for 30 days), 1 week if left out, up to 92 days. It starts `today`, `tomorrow` (the default) or next `monday` |
| `/accept [match]` | Join a match you've been challenged to, or press **Accept** on the challenge. The number is needed only when several are waiting on you |
| `/decline [match]` | Turn one down, which calls it off, or press **Decline** (which, pressed by whoever started it, calls it off too) |
| `/matches` | The chat's matches: who's waiting to accept, and the standings of those going |
| `/cancel <match>` | Call off a match you started |

Everyone challenged has to `/accept` within a day, or the match is off. Players need a Telegram username in the chat
(from `/iam`, or `/addplayer <github> @telegram`) to be challenged, so they can accept. A chat can have up to 5 matches
waiting or going at once.

The bot checks that GitHub has the user before adding them. A chat can have up to 15 players (`MAX_PLAYERS` in
[`bot/commands.mjs`](bot/commands.mjs)). When the bot is taken out of a group, it forgets that group.

### What it posts

In each chat with players, on that chat's clock:

- **9am:** yesterday's scoreboard, the streaks going, and any streak that froze or ended. On Mondays, also who won
  last week (Monday to Sunday, as on the calendar), and on the 1st, last month's champion, by contributions.
- **6pm:** a reminder naming anyone with nothing in yet and the streak they'd lose (when the site starts showing
  **at risk**). If everyone's in, it stays quiet.
- **11pm:** the day's end: everyone's count and which repositories it went to, who took the day, and a last call for
  anyone still on nothing. The 9am scoreboard still has the final numbers.
- **Matches:** at 9am, a line in the scoreboard for each match going, and the result of any that ended the day
  before, with its stake. A match not everyone accepted within a day is called off, between 8am and 11pm.
- **As it happens** (8am to 11pm): a frozen streak thawing, streak milestones (7, 14, 30, 50, 100 days and on), a new
  best day, and someone taking the lead for the week.

The bot keeps streaks with freezes, the same rule as the site's **With freezes** ([`js/streak.js`](js/streak.js)):
the morning post says whose streak froze and by when it thaws, and the evening messages say whether a miss tonight
would freeze a streak or end it, and how much a frozen one still needs. It only talks about streaks of 2 days
or more. `/streaks` shows GitHub's streak beside it.

### Setting it up

The bot has three parts. The commands run as a Vercel function, [`api/telegram.js`](api/telegram.js). The posts come
from a GitHub Actions job that runs every hour, [`bot/hourly.mjs`](bot/hourly.mjs). Both keep each chat's players,
time zone and record of what was posted in an [Upstash](https://upstash.com) Redis database
([`bot/store.mjs`](bot/store.mjs)); its free plan is plenty.

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and keep the token it gives you.
2. Make the database: on the Vercel project, under Storage, create an **Upstash for Redis** database and connect it
   to the project. That adds its `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project's environment variables.
   (A database made on upstash.com works too, under the names `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN`.)
3. Make a secret for the webhook: run `node bot/setup.mjs x` and it prints a fresh one.
4. On the Vercel project, under Settings > Environment Variables, add `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET`, then redeploy.
5. Point the bot at it: `TELEGRAM_BOT_TOKEN=<token> TELEGRAM_WEBHOOK_SECRET=<secret> node bot/setup.mjs https://<the-site>.vercel.app`.
   That also fills in the command menu people see when they type `/`, and lets the bot hear its buttons being pressed.
   Run it again after an update that adds commands or buttons.
6. For the hourly posts, in the GitHub repo under Settings > Secrets and variables > Actions, add the repository
   variable `UPSTASH_REDIS_REST_URL` (the database's REST URL) and the repository secrets `UPSTASH_REDIS_REST_TOKEN`
   (its REST token) and `TELEGRAM_BOT_TOKEN`. Without the variable the job is skipped, so a copy of the repo never
   sends anything.
7. Add the bot to a group. It says hello there, and people join with `/iam`.

### Private repositories

GitHub never shows anyone the names of someone's private repositories, so by default the bot says only how much went
to them ("6 private"). A player can let one chat at a time see the names, with `/private` in that chat:

1. The bot answers with a link for them alone, good for 30 minutes.
2. They sign in on GitHub through the bot's GitHub App, as the player they joined as. Anyone else's account stops there:
   a Telegram username isn't proof of who someone is, a GitHub sign-in is.
3. The first time, they install the app on their account, picking the repositories it may read. It can only read.
4. A page names the chat and asks them to confirm. Only then does that chat, and no other, see the names, in `/today`
   and the day's end.

`/private off` in the chat takes it back there. Uninstalling the app on GitHub (Settings > Applications) stops it in
every chat at once. Taking the player or the bot out of a chat forgets it there. The calendar page never shows a
private repository's name.

To set it up, once, make a GitHub App for the bot:

1. On GitHub, under Settings > Developer settings > GitHub Apps, choose **New GitHub App**:
   - **GitHub App name**: anything not taken, such as "Contribution calendar for <your group>". Players see it.
   - **Homepage URL**: the site, `https://<the-site>.vercel.app`.
   - **Callback URL**: `https://<the-site>.vercel.app/api/github`, and tick **Request user authorization (OAuth)
     during installation**.
   - **Webhook**: untick **Active**.
   - **Repository permissions**: **Contents**, read-only. (**Metadata**, read-only, comes with it.) Nothing else.
   - **Where can this GitHub App be installed?**: **Any account**, so every player can install it.
2. On the app's page, note the **App ID** and **Client ID**, and its name in its public link,
   `github.com/apps/<name>`. Generate a **client secret**, and a **private key**, which downloads as a `.pem` file.
3. On the Vercel project, under Settings > Environment Variables, add `GH_APP_ID`, `GH_APP_SLUG` (the name from the
   link), `GH_APP_CLIENT_ID`, `GH_APP_CLIENT_SECRET` and `GH_APP_PRIVATE_KEY` (the whole `.pem` file, as it is), then
   redeploy.
4. For the day's end, in the GitHub repo under Settings > Secrets and variables > Actions, add the variable `GH_APP_ID`
   and the secret `GH_APP_PRIVATE_KEY`. (GitHub doesn't allow names starting with `GITHUB_` there, hence `GH_`.)
5. Run `node bot/setup.mjs` again (step 5 above), so `/private` shows in the command menu.

Without these, `/private` says it isn't set up, and nothing private is ever shown.

To try it, go to the Actions tab and choose **Telegram bot** > Run workflow. It runs the hourly job now, sending
only what's due, or it sends the reminder, the day's end, the morning scoreboard, last week's result or last month's
result right away, to every chat or to one chat's ID. GitHub runs hourly jobs only on the default branch, sometimes a
few minutes late. It would switch them off after 60 days without a commit, so each run tells GitHub the job is still
in use.

A deployment without the bot's variables doesn't answer anything. `node bot/hourly.mjs --chats` lists the chats the
bot has heard from lately, but only while the webhook is off (`node bot/setup.mjs --off`).

To show a **Telegram group** link beside the players on the page, put the group's invite link in `TELEGRAM_GROUP` in
`js/config.js`.

## How it's put together

| File | What it does |
| --- | --- |
| `index.html` | The page's structure |
| `css/style.css` | All the styling |
| `manifest.webmanifest`, `icons/` | The name and icon for adding the page to a phone's home screen |
| `js/config.js` | The page's players, their colors, how often to refresh, where the data comes from, new chats' time zone |
| `js/main.js` | Wires everything together, and refreshes every 2 minutes and on coming back to the tab |
| `js/version.js` | Notices a new version going live and offers a reload |
| `js/data.js` | Fetches everyone's contributions |
| `api/contributions.js` | The page's data: a player's past year, straight from GitHub |
| `bot/github.mjs` | Reads a contribution calendar from GitHub, for the page's data and the bot |
| `js/state.js` | Shared state: who's playing, the month on show, what's remembered between visits |
| `js/stats.js` | Points, streaks and the three ways to keep score |
| `js/streak.js` | The streak with freezes, shared with the Telegram bot |
| `js/dates.js` | Date helpers (weeks, when GitHub's day starts), shared with the Telegram bot |
| `js/calendar.js` | The calendar, its tabs and the page turn |
| `js/chart.js` | This year's chart |
| `js/players.js` | The players bar and + Add player |
| `js/menu.js` | The drop-downs: Streak, Score by and each tab's player |
| `js/icons.js` | The badges' line icons |
| `js/board.js` | The standings: everyone ranked by week, month or year |
| `js/history.js` | Past years for the standings, loaded when asked for and kept in the browser |
| `js/day.js` | The selected day's Details line under the calendar |
| `js/repos.js` | A day's repositories, loaded when the Details are opened |
| `bot/game.mjs` | The Telegram bot's numbers and messages |
| `bot/hourly.mjs` | What the bot sends when, run every hour by `.github/workflows/telegram.yml` |
| `bot/commands.mjs` | The bot's answers to /iam, /addplayer, /today and the rest |
| `bot/matches.mjs` | The match commands: /vs, /accept, /decline, /matches and /cancel |
| `bot/store.mjs` | Each chat's players, time zone and what the bot has posted there, in the database |
| `bot/setup.mjs` | Points the bot at the deployed site, once |
| `bot/telegram.mjs` | Talking to Telegram |
| `bot/keyboard.mjs` | The buttons under the bot's messages |
| `bot/private.mjs` | /private: private repositories' names, in the chats each player allows |
| `bot/githubapp.mjs` | The GitHub App: reading private commits, and checking who someone is on GitHub |
| `api/telegram.js` | The Vercel function Telegram sends messages to |
| `api/repos.js` | A player's public repositories for a day, for the calendar's day details |
| `api/github.js` | Where GitHub sends a player back to after signing in for /private, to confirm |
| `test/` | Tests for the streak rule and the bot's messages and commands, run with `npm test` |
| `package.json` | Says the JavaScript is modules, for Node and Vercel, and how to run the tests; there's nothing to install |

## Where the numbers come from

Each player's public contribution calendar (the green squares on a GitHub profile), read straight from GitHub by the
site's own `/api/contributions` ([`api/contributions.js`](api/contributions.js)), which Vercel keeps for a minute. So
a new contribution shows within a minute or two of GitHub showing it. The bot reads it the same way. If GitHub's page
can't be read, the numbers come from [github-contributions-api.jogruber.de](https://github-contributions-api.jogruber.de)
instead, which keeps its own copy for up to an hour; served without Vercel (a plain static server), the page uses it
too. Past years, for the standings, always come from there. Worth knowing:

- These are **contributions**, not just commits: commits, pull requests, issues and reviews, one total per day.
- Private work counts only for players who've turned on "Include private contributions" in their GitHub profile
  settings.
- The data reaches back about a year, so the calendar goes back to the same month last year.
- Each visitor asks for each player every 2 minutes while the page is on screen (none from a tab in the
  background), and Vercel answers most of those from its minute-old copy, so GitHub is asked rarely.
- The repositories come from the activity on each player's profile ([`api/repos.js`](api/repos.js)): the public ones
  they committed to, with how many commits, and how many contributions went to private ones. Commits count once
  they're on a repository's main branch, so work on a fork shows when it's merged.
