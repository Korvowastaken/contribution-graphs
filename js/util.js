export const $ = id => document.getElementById(id);

// Dates are "YYYY-MM-DD" strings, read as local midnight
export const dt = d => new Date(d + "T00:00:00");
export const fmt = (d, o = { month: "short", day: "numeric" }) => dt(d).toLocaleDateString("en-US", o).toUpperCase();

// "a", "a and b", "a, b and c"
export const list = names => names.length < 3 ? names.join(" and ") : names.slice(0, -1).join(", ") + " and " + names.at(-1);
