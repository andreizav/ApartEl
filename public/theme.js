// Runs before the page is drawn, so the dark theme does not flash white.
(function () {
  try {
    var theme = localStorage.getItem('apartel_theme');
    var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.lang = localStorage.getItem('apartel_lang') === 'en' ? 'en' : 'ru';
  } catch (e) {}
})();
