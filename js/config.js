// The players, in order. Add a GitHub username here to add someone; ?players=a,b,c overrides the list for one visit.
export const PLAYERS = ["korvowastaken", "SammyG02"];

// Each player's color, by place in the list. These five stay distinguishable from each other on this paper,
// colorblind vision included. Past five players, the calendar's left side is red and its right side blue.
export const PALETTE = ["#e8524f", "#3fa2d4", "#d99a1a", "#2f9a5a", "#8b5ccc"];

export const REFRESH_MS = 2 * 60 * 1000;

// Where the numbers come from: a player's public contribution calendar, the past year of it
export const contributionsUrl = (name, y = "last") => `https://github-contributions-api.jogruber.de/v4/${name}?y=${y}`;

// A GitHub username: letters, digits and single hyphens between them, up to 39 characters
export const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

// The page, for the bot's links to it
export const SITE = "https://contribution-graphs.vercel.app";

// A streak shows "at risk" when nothing's in yet today and this many hours or fewer are left before midnight
export const RISK_HOURS = 6;

// The Telegram bot (bot/): the time zone a chat's day runs on until someone there picks another with /timezone.
// Each chat keeps its own players, added with /addplayer.
export const TIME_ZONE = "Africa/Addis_Ababa";

// The group's Telegram invite link (in Telegram: the group's info > Invite link). When it's set, the page shows a
// "Telegram group" link beside the players so anyone can find the group; when it's empty, the link isn't shown.
export const TELEGRAM_GROUP = "";
