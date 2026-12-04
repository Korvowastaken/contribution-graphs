// The page's few icons: thin lines in the color of the text around them, so they read as part of it rather than
// stand out from it. Each is decorative; whatever it marks is also said in words, in a title or a label.

const svg = paths => `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${paths}</svg>`;

export const ICONS = {
  // A streak of 30 days or more
  streak: svg(`<path d="M8 1.8c.5 2.4 3.9 3.7 3.9 7.4a3.9 3.9 0 0 1-7.8 0c0-1.7.9-2.8 1.8-3.5.1 1.3.7 2.1 1.5 2.4C7.1 6 7.3 3.8 8 1.8Z"/>`),
  // A day of 50 contributions or more
  day: svg(`<path d="M9.2 1.6 3.6 9h4.2l-1 5.4L12.4 7H8.2l1-5.4Z"/>`),
  // A month won
  month: svg(`<path d="M2.6 5.2 5.4 8.4 8 3.6l2.6 4.8 2.8-3.2-1.1 6.8H3.7L2.6 5.2Z"/><path d="M3.9 13.6h8.2"/>`),
  // A frozen streak
  frozen: svg(`<path d="M8 1.6v12.8M2.5 4.8l11 6.4M2.5 11.2l11-6.4M6.4 2.6 8 4l1.6-1.4M6.4 13.4 8 12l1.6 1.4"/>`),
};
