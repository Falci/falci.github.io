(function () {
  var root = document.documentElement;
  var links = Array.prototype.slice.call(document.querySelectorAll('.tm a[data-era]'));
  var eras = links.map(function (a) { return a.dataset.era; });
  var current = eras[eras.length - 1];
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setEra(era, animate) {
    if (eras.indexOf(era) === -1) era = eras[eras.length - 1];
    if (era === current && root.dataset.era === era) return;
    current = era;
    root.dataset.era = era;
    links.forEach(function (a) {
      if (a.dataset.era === era) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    if (animate && !reduce) {
      root.classList.remove('tm-warp');
      void root.offsetWidth;
      root.classList.add('tm-warp');
    }
    window.scrollTo(0, 0);
    if (window.umami && animate) window.umami.track('era', { era: era });
  }

  function fromHash(animate) {
    setEra(location.hash.replace('#', ''), animate);
  }

  root.addEventListener('animationend', function (e) {
    if (e.animationName === 'tm-flash') root.classList.remove('tm-warp');
  });
  window.addEventListener('hashchange', function () { fromHash(true); });

  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    var i = eras.indexOf(current);
    if (e.key === 'ArrowLeft' && i > 0) location.hash = eras[i - 1];
    if (e.key === 'ArrowRight' && i < eras.length - 1) location.hash = eras[i + 1];
  });

  // "AI" assistant in the current era: canned answers, typed out.
  var answers = [
    "Fernando is a Staff Software Engineer at CNN / Warner Bros. Discovery. He builds full-stack systems with TypeScript, React and Node.js, designs scalable APIs and event-driven services, and leads architecture across teams.",
    "He lives in Amsterdam, the Netherlands, and works with teams all over the world.",
    "Email contact@falci.me, ping @falci on Telegram, or book a slot at cal.falci.me."
  ];
  var out = document.querySelector('.ai-answer');
  var form = document.querySelector('.ai-input');
  var input = form.querySelector('input');
  var timer, steps = [];

  function reset() {
    clearInterval(timer);
    steps.forEach(clearTimeout);
    steps = [];
    form.classList.remove('busy');
    out.className = 'ai-answer';
    out.hidden = false;
  }

  // Free-form questions: think hard, then run out of credits.
  var thoughts = [
    'Thinking...',
    "Reading Fernando's commit history...",
    'Cross-referencing 15 years of Stack Overflow answers...',
    'Drafting a really good answer...'
  ];

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    reset();
    form.classList.add('busy');
    out.classList.add('thinking');
    out.innerHTML = '<span></span>';
    var label = out.firstChild;
    var pace = reduce ? 0 : 1100;
    thoughts.forEach(function (t, i) {
      steps.push(setTimeout(function () { label.textContent = t; }, i * pace));
    });
    steps.push(setTimeout(function () {
      var back = new Date(Date.now() + 5 * 36e5);
      var hhmm = back.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      reset();
      out.classList.add('error');
      out.innerHTML =
        '<strong><i class="fa-solid fa-triangle-exclamation"></i> Usage limit reached</strong>' +
        "You've run out of credits for today. Your limit resets at " + hhmm + ' (in 5 hours).' +
        '<small>Error 429 &middot; insufficient_quota. In the meantime, the human version answers for free: ' +
        '<a href="mailto:contact@falci.me">contact@falci.me</a></small>';
      if (window.umami) window.umami.track('ai-out-of-credits');
    }, thoughts.length * pace + (reduce ? 0 : 400)));
  });

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && current === '2026') {
      e.preventDefault();
      input.focus();
    }
  });

  document.querySelectorAll('.ai-chips button').forEach(function (b) {
    b.addEventListener('click', function () {
      var text = answers[+b.dataset.q];
      reset();
      if (reduce) { out.textContent = text; return; }
      var n = 0;
      out.textContent = '';
      timer = setInterval(function () {
        n += 3;
        out.textContent = text.slice(0, n);
        if (n >= text.length) clearInterval(timer);
      }, 16);
    });
  });

  current = null;
  fromHash(false);
})();
