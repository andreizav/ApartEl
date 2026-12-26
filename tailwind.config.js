/** Colours live in `src/styles.css` as variables, so light and dark share the same class names. */
const c = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        page: c('page'), surface: c('surface'), sunken: c('sunken'), line: c('line'),
        ink: c('ink'), soft: c('soft'), faint: c('faint'),
        accent: c('accent'), 'on-accent': c('on-accent'), 'accent-ink': c('accent-ink'),
        good: c('good'), warn: c('warn'), bad: c('bad'),
        booking: c('s-booking'), airbnb: c('s-airbnb'), direct: c('s-direct'), other: c('s-other'),
      },
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', '-apple-system', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgb(15 23 42 / 0.04)', pop: '0 12px 32px -8px rgb(15 23 42 / 0.25)' },
    },
  },
};
