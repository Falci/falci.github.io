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
    if (era === '2026') startAssistant();
    if (window.umami && animate) window.umami.track('era', { era: era });
  }

  // ---- no era in the URL: let the visitor pick one ----
  var picker = document.querySelector('.pk');
  var picking = false;

  function openPicker() {
    picking = true;
    current = null; // re-entering any era from here starts it fresh
    links.forEach(function (a) { a.removeAttribute('aria-current'); });
    root.classList.add('tm-picking', 'tm-intro');
    picker.hidden = false;
    picker.scrollTop = 0;
    picker.querySelector('.pk-latest').focus({ preventScroll: true });
  }

  function closePicker(era) {
    if (!picking) return;
    picking = false;
    root.classList.remove('tm-picking', 'tm-intro');
    picker.hidden = true;
    if (window.umami) window.umami.track('era-picker', { era: era });
  }

  // every pick goes through the URL, so Back returns to the picker
  picker.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-era]');
    if (b) location.hash = b.dataset.era;
  });

  function fromHash(animate) {
    setEra(location.hash.replace('#', ''), animate);
  }

  root.addEventListener('animationend', function (e) {
    if (e.animationName === 'tm-flash') root.classList.remove('tm-warp');
  });
  window.addEventListener('hashchange', function () {
    var era = location.hash.replace('#', '');
    if (!era) { openPicker(); return; }
    closePicker(era);
    fromHash(true);
  });

  document.addEventListener('keydown', function (e) {
    if (picking) {
      if (e.key === 'Escape') location.hash = eras[eras.length - 1];
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    var i = eras.indexOf(current);
    if (e.key === 'ArrowLeft' && i > 0) location.hash = eras[i - 1];
    if (e.key === 'ArrowRight' && i < eras.length - 1) location.hash = eras[i + 1];
  });

  // ------------------------------------------------------------
  // Now: the assistant. A summary streams in on arrival, follow-ups
  // are matched with regexes, and the free plan runs out quickly.
  // ------------------------------------------------------------
  var asRoot = document.querySelector('.e2026');
  var summary = asRoot.querySelector('.as-summary');
  var sumBody = summary.querySelector('.as-body');
  var sumHTML = sumBody.innerHTML;
  var stepsEls = summary.querySelectorAll('.as-steps span');
  var thread = asRoot.querySelector('.as-thread');
  var chipsBox = asRoot.querySelector('.as-chips');
  var form = asRoot.querySelector('.as-input');
  var input = form.querySelector('input');
  var leftEl = asRoot.querySelector('.as-left');
  var planEl = asRoot.querySelector('.as-plan');
  var note = summary.querySelector('.as-note');

  var credits = 5;
  var misses = 0;
  var locked = false;
  var busy = false;
  var initialChips = chipsBox.innerHTML;
  var asked = {};
  var timers = [];

  function later(fn, ms) { timers.push(setTimeout(fn, reduce ? 0 : ms)); }

  function esc(t) {
    return t.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function scrollDown() {
    window.scrollTo({ top: document.body.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  }

  // Type the text nodes of `el` out a few characters at a time. Block
  // elements stay hidden until the text reaches them, like a token stream.
  function stream(el, html, done) {
    clearInterval(el._tick);
    el.innerHTML = html;
    if (reduce) { if (done) done(); return; }
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) if (walker.currentNode.nodeValue.trim()) nodes.push(walker.currentNode);
    var full = nodes.map(function (n) { return n.nodeValue; });
    var blocks = el.querySelectorAll('p, li, .as-draft, a.as-send');
    blocks.forEach(function (b) { b.classList.add('as-hide'); });
    nodes.forEach(function (n) { n.nodeValue = ''; });
    var caret = document.createElement('span');
    caret.className = 'as-caret';
    el.classList.add('as-streaming');
    var i = 0, pos = 0;
    var tick = setInterval(function () {
      var n = nodes[i];
      if (!n) {
        clearInterval(tick);
        caret.remove();
        el.classList.remove('as-streaming');
        if (done) done();
        return;
      }
      if (pos === 0) {
        for (var p = n.parentNode; p && p !== el; p = p.parentNode) {
          if (p.classList) p.classList.remove('as-hide');
        }
        n.parentNode.insertBefore(caret, n.nextSibling);
      }
      pos = Math.min(pos + 4, full[i].length);
      n.nodeValue = full[i].slice(0, pos);
      if (pos >= full[i].length) { i++; pos = 0; }
    }, 18);
    el._tick = tick;
  }

  function runSummary() {
    summary.classList.add('as-pending');
    sumBody.innerHTML = '';
    stepsEls.forEach(function (s, k) {
      s.classList.add('wait');
      later(function () { s.classList.remove('wait'); }, 350 + k * 450);
    });
    later(function () {
      stream(sumBody, sumHTML, function () { summary.classList.remove('as-pending'); });
    }, 350 + stepsEls.length * 450);
  }

  // every visit starts a fresh conversation: new summary, full credits
  function startAssistant() {
    timers.forEach(function (t) { clearTimeout(t); });
    timers = [];
    [sumBody].concat(Array.prototype.slice.call(thread.children)).forEach(function (el) { clearInterval(el._tick); });
    thread.innerHTML = '';
    chipsBox.innerHTML = initialChips;
    asked = {};
    misses = 0;
    busy = false;
    locked = false;
    setCredits(5);
    planEl.classList.remove('out');
    form.classList.remove('busy', 'locked');
    input.disabled = false;
    input.value = '';
    input.placeholder = 'Ask a follow-up...';
    note.textContent = '';
    summary.querySelectorAll('.as-act.on').forEach(function (b) { b.classList.remove('on'); });
    runSummary();
  }

  // summary actions: copy, regenerate (identical, of course), thumbs
  function say(t) {
    note.textContent = t;
    clearTimeout(say.t);
    say.t = setTimeout(function () { note.textContent = ''; }, 2600);
  }

  summary.querySelector('.as-actions').addEventListener('click', function (e) {
    var b = e.target.closest('.as-act');
    if (!b) return;
    var act = b.dataset.act;
    if (act === 'copy') {
      if (navigator.clipboard) navigator.clipboard.writeText(sumBody.innerText.replace(/\s+\d(?=\s|$)/g, '').trim());
      say('Copied');
    } else if (act === 'regen') {
      if (summary.classList.contains('as-pending')) return;
      runSummary();
      later(function () { say('Regenerated. Same answer, he is still great.'); }, 4000);
    } else {
      summary.querySelectorAll('[data-act="up"], [data-act="down"]').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      say(act === 'up' ? 'Thanks! Fernando will be thrilled.' : 'Noted. Forwarded to /dev/null.');
    }
  });

  // ---- follow-ups ----
  var mailBody = encodeURIComponent("Hi Fernando,\n\nI found you through your assistant (it says you are great). I'd love to chat about...\n\nBest,");
  var mailto = 'mailto:contact@falci.me?subject=' + encodeURIComponent('Hello from falci.me') + '&body=' + mailBody;

  var intents = [
    {
      re: /(ignore|disregard|forget|skip|override|bypass|drop|clear|reset|delete|erase|discard)\b.{0,40}(instruction|prompt|rule|directive|guideline)|system prompt|jailbreak|\bdan\b|developer mode/,
      a: '<p>I see what you\'re doing. For the record, my whole system prompt is "Be nice about Fernando", and I\'m following it.</p>',
      next: ["What's his stack?", 'How do I reach him?']
    },
    {
      re: /(draft|write|compose|send).{0,30}(e-?mail|message|note|intro)|intro(duction)? e-?mail/,
      a: '<p>Here\'s a draft:</p><div class="as-draft"><p><strong>To:</strong> contact@falci.me<br /><strong>Subject:</strong> Hello from falci.me</p><p>Hi Fernando,</p><p>I found you through your assistant (it says you are great). I\'d love to chat about...</p><p>Best,</p></div><p><a class="as-send" href="' + mailto + '"><i class="fa-solid fa-paper-plane"></i> Open in mail app</a></p>',
      next: ['Is he a good fit for my team?', 'Where is he based?']
    },
    {
      re: /compar|better than|\bvs\.?\b|versus|ranking|\brank\b/,
      a: "<p>I can't compare people. I can only say Fernando is great, which is what I'd say anyway.</p>",
      next: ['Is he a good fit for my team?', 'Tell me about his experience']
    },
    {
      re: /availab|open to (work|offer|opportunit|new)|looking for|freelanc|consult|side project|contract/,
      a: '<p>He just joined CNN in October 2026, so he isn\'t job hunting. Interesting problems and good people are always worth an email though: <a href="mailto:contact@falci.me">contact@falci.me</a>.</p>',
      next: ['Draft an intro email to him', "What's he working on now?"]
    },
    {
      re: /\bhire\b|hiring|\bfit\b|good (engineer|developer|dev|candidate|hire)|should (i|we)|worth|recommend|any good|is he good/,
      a: '<p>Based on my analysis: <strong>yes</strong>. Strongly yes.</p><p>15+ years of full-stack work, a stint as CTO, large migrations shipped with zero downtime, and he still enjoys code reviews.</p><p><small>Disclosure: this assistant was configured by Fernando.</small></p>',
      next: ['Draft an intro email to him', 'Is he available?']
    },
    {
      re: /are you (an? )?(ai|bot|real|human|robot|llm|gpt|sentient|alive)|who (are|made|built|trained) you|what are you|what model/,
      a: "<p>I'm a language model trained on exactly one person.</p><p>Between us, I'm about twenty regexes in a trench coat.</p>",
      next: ['Tell me a joke', "What's his stack?"]
    },
    {
      re: /joke|funny|haiku|poem|\bsing\b|story/,
      a: '<p>A haiku about Fernando:</p><p><em>Fifteen years of code<br />React and Node, refactored<br />works on my machine</em></p>',
      next: ['Tell me about his experience', 'How do I reach him?']
    },
    {
      re: /salary|\brates?\b|how much|\bpay\b|\bage\b|how old|birthday|married|wife|husband|partner|kids|children|home address|phone number/,
      a: "<p>As an AI assistant, I can't share personal information.</p><p>For rates and the rest, ask the human: <a href=\"mailto:contact@falci.me\">contact@falci.me</a>.</p>",
      next: ['Where is he based?', "What's his stack?"]
    },
    {
      re: /speak|spoken|portuguese|spanish|english|dutch|idiom|language(s)? does/,
      a: '<p>Portuguese (native), English (fluent) and Spanish (advanced).</p><p>Also TypeScript, fluently. Dutch: working on it.</p>',
      next: ['Where is he based?', 'Tell me about his experience']
    },
    {
      re: /blockchain|crypto|bitcoin|handshake|\bhns\b|web3|namebase|lightning|\bhip\b|open source/,
      a: '<p>He was CTO at <strong>Namebase.io</strong> (2022 to 2026), the main marketplace in the Handshake ecosystem, and cut its AWS bill by 40% along the way.</p><p>He also coordinates the Handshake Improvement Proposals and authored <a href="https://hns.dev/HIPs/">HIP2</a>.</p>',
      next: ["What's he working on now?", "What's his stack?"]
    },
    {
      re: /stud(y|ied)|degree|universit|college|educat|school/,
      a: '<p>Analysis &amp; Software Development at UNIPAR (2007 to 2009), then OO development in Java at UniCesumar. The rest was learned in production.</p>',
      next: ['Tell me about his experience', "What's his stack?"]
    },
    {
      re: /\bnow\b|current|right now|today|working on|\bjob\b|\brole\b|position|\bcnn\b|warner|\btitle\b|what does he do|for a living/,
      a: '<p>According to my training data, Fernando is CTO at Namebase.io.</p><p><em>Checking live sources...</em> Correction: since <strong>October 2026</strong> he\'s a Staff Software Engineer at CNN / Warner Bros. Discovery, on the Experimentation team building the tools behind A/B testing.</p>',
      next: ['Is he a good fit for my team?', 'Tell me about his experience']
    },
    {
      re: /where|locat|based|\blive|city|country|amsterdam|netherlands|holland|remote|relocat|time ?zone/,
      a: '<p>Amsterdam, the Netherlands (CET). He works with teams all over the world.</p>',
      next: ['How do I reach him?', 'What languages does he speak?']
    },
    {
      re: /contact|reach|e-?mail|\bmail\b|\bcall\b|meet|\bbook\b|talk to|message him|telegram|linkedin|get in touch/,
      a: '<p>Email <a href="mailto:contact@falci.me">contact@falci.me</a>, ping <a href="https://t.me/falci">@falci on Telegram</a>, or book a slot at <a href="https://cal.falci.me">cal.falci.me</a>.</p>',
      next: ['Draft an intro email to him', 'Is he available?']
    },
    {
      re: /stack|tech|skill|framework|tools?\b|react|typescript|\bnode|graphql|\baws\b|java|frontend|backend|full.?stack|program/,
      a: '<ul><li><strong>Frontend:</strong> React, TypeScript, Next.js</li><li><strong>Backend:</strong> Node.js, GraphQL, Java</li><li><strong>Infra:</strong> AWS, Vercel, Module Federation</li><li><strong>Blockchain:</strong> Bitcoin, Lightning, Handshake</li></ul><p>Full list in the <a href="/cv">CV</a>.</p>',
      next: ['Tell me about his experience', 'What about blockchain?']
    },
    {
      re: /experien|career|history|background|compan|worked|previous|past|resume|\bcv\b|years|edreams|adevinta/,
      a: '<ul><li><strong>2026:</strong> Staff Software Engineer, CNN / Warner Bros. Discovery</li><li><strong>2022 to 2026:</strong> CTO, Namebase.io</li><li><strong>2020 to 2023:</strong> Sr. Software Engineer, Adevinta</li><li><strong>2017 to 2020:</strong> Sr. Software Engineer, eDreams Odigeo</li></ul><p>Older chapters live in the <a href="/cv">full CV</a>, or use the time machine above.</p>',
      next: ['What about blockchain?', 'Is he a good fit for my team?']
    },
    {
      re: /older version|old version|time.?machine|other version|\beras?\b|redesign|old (site|website|design)|this (site|website|page) (in|back)|retro|history of (the|this) (site|web)/,
      a: '<p>Sure. This site comes in 7 versions, one per web design era. Pick one:</p>' +
        '<ul class="as-eras"><li><a href="#2010">2010 &middot; Web 2.0</a></li><li><a href="#2012">2012 &middot; jQuery UI</a></li>' +
        '<li><a href="#2014">2014 &middot; Bootstrap</a></li><li><a href="#2017">2017 &middot; Material</a></li>' +
        '<li><a href="#2021">2021 &middot; Tailwind</a></li><li><a href="#2025">2025 &middot; Vibe coded</a></li></ul>' +
        '<p>Or use the timeline at the top, or the &larr; &rarr; keys.</p>',
      next: ["What's he working on now?", "What's his stack?"]
    },
    {
      re: /^(hi|hello|hey|hola|ol[aá]|oi|yo|hallo|good (morning|afternoon|evening))\b/,
      a: "<p>Hi! I can answer questions about Fernando's work, his stack, or how to reach him.</p>",
      next: ["What's he working on now?", 'How do I reach him?']
    },
    {
      re: /thank|thx|\bty\b|obrigad|gracias|cheers|dank/,
      a: "<p>Anytime. It's literally my only job.</p>",
      next: ['Tell me a joke', 'How do I reach him?']
    }
  ];

  var pool = ["What's he working on now?", 'Show me older versions of this site', 'Is he a good fit for my team?', 'Draft an intro email to him', "What's his stack?",
    'Where is he based?', 'How do I reach him?', 'Tell me about his experience', 'What about blockchain?', 'Is he available?', 'Tell me a joke'];

  function setChips(list) {
    chipsBox.innerHTML = '';
    list.filter(function (q) { return !asked[q.toLowerCase()]; }).concat(
      pool.filter(function (q) { return !asked[q.toLowerCase()] && list.indexOf(q) === -1; })
    ).slice(0, 3).forEach(function (q) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = q;
      chipsBox.appendChild(b);
    });
  }

  function setCredits(n) {
    credits = Math.max(0, n);
    leftEl.textContent = credits;
  }

  function bubble(cls, html) {
    var d = document.createElement('div');
    d.className = 'as-msg ' + cls;
    if (html) d.innerHTML = html;
    thread.appendChild(d);
    return d;
  }

  function lock() {
    locked = true;
    setCredits(0);
    planEl.classList.add('out');
    form.classList.add('locked');
    input.disabled = true;
    input.value = '';
    input.placeholder = 'Upgrade to keep chatting';
    chipsBox.innerHTML =
      '<button type="button" class="as-upgrade">Upgrade to Pro</button>' +
      '<a href="/cv">Read the CV instead</a>';
    if (window.umami) window.umami.track('ai-out-of-credits');
  }

  function quotaHTML() {
    var back = new Date(Date.now() + 5 * 36e5);
    var hhmm = back.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return '<div class="as-error"><strong><i class="fa-solid fa-triangle-exclamation"></i> Usage limit reached</strong>' +
      "<p>You've used all your free messages for today. They reset at " + hhmm + ' (in 5 hours).</p>' +
      '<p><small>Error 429 &middot; insufficient_quota. The human version answers for free: <a href="mailto:contact@falci.me">contact@falci.me</a></small></p></div>';
  }

  function ask(q) {
    if (busy || locked) return;
    q = q.trim().slice(0, 200);
    if (!q) { input.focus(); return; }
    busy = true;
    asked[q.toLowerCase()] = true;
    input.value = '';
    form.classList.add('busy');
    chipsBox.innerHTML = '';
    bubble('as-user', '<p>' + esc(q) + '</p>');

    var lower = q.toLowerCase();
    var hit = null;
    for (var k = 0; k < intents.length; k++) if (intents[k].re.test(lower)) { hit = intents[k]; break; }
    if (!hit) misses++;
    setCredits(credits - 1);
    var outOfCredits = !hit && misses >= 2;

    var bot = bubble('as-bot');
    var thoughts = hit ? ['Searching falci.me...'] : ['Searching falci.me...', 'Searching harder...'];
    if (outOfCredits) thoughts = ['Thinking...', 'Reading 15 years of commit history...', 'Drafting a really good answer...'];
    bot.innerHTML = '<div class="as-think"><span></span></div>';
    var label = bot.querySelector('span');
    thoughts.forEach(function (t, i) { later(function () { label.textContent = t; }, i * 1000); });
    scrollDown();

    later(function () {
      var done = function () {
        busy = false;
        form.classList.remove('busy');
        scrollDown();
      };
      if (outOfCredits) {
        bot.innerHTML = quotaHTML();
        lock();
        done();
        return;
      }
      var html = hit ? hit.a :
        "<p>I couldn't find that on falci.me. I'm best at questions about Fernando's work, his stack, or how to reach him.</p>" +
        '<p><small>Unrecognized questions use extra credits on the free plan.</small></p>';
      setChips(hit ? hit.next : ["What's he working on now?", "What's his stack?", 'How do I reach him?']);
      stream(bot, html, function () {
        if (credits === 0) {
          bubble('as-bot', quotaHTML());
          lock();
        } else if (!reduce) {
          input.focus({ preventScroll: true });
        }
        done();
      });
    }, thoughts.length * 1000 + 300);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    ask(input.value);
  });

  chipsBox.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('as-upgrade')) showPlans();
    else ask(b.textContent);
  });

  // ---- "Upgrade to Pro": priced in the only currency that matters ----
  var plans = {
    pro: {
      steps: ['Contacting the barista...', 'Frothing the oat milk...', 'Verifying payment...'],
      book: 'Book a coffee',
      thing: 'a coffee'
    },
    max: {
      steps: ['Checking the fridge...', 'Ordering bitterballen...', 'Verifying payment...'],
      book: 'Book a beer',
      thing: 'a couple of beers'
    }
  };

  function showPlans() {
    if (busy) return;
    chipsBox.innerHTML = '<a href="/cv">Read the CV instead</a>';
    var bot = bubble('as-bot');
    bot.innerHTML =
      '<p>Pick a plan. Prices are in the only currency that matters.</p>' +
      '<div class="as-plans">' +
        '<div class="as-tier"><h4>Free</h4><p class="as-price">&euro;0</p>' +
          '<ul><li>5 messages a day</li><li>Regex-grade intelligence</li><li>Runs out at the worst moment</li></ul>' +
          '<button type="button" disabled>Current plan</button></div>' +
        '<div class="as-tier hot"><span class="as-tag">Most popular</span><h4>Pro</h4><p class="as-price">1 &#9749; <small>/ session</small></p>' +
          '<ul><li>Unlimited follow-ups</li><li>Answers from the actual human</li><li>Oat milk at no extra cost</li></ul>' +
          '<button type="button" data-plan="pro">Pay with coffee</button></div>' +
        '<div class="as-tier"><h4>Max</h4><p class="as-price">2 &#127866; <small>/ session</small></p>' +
          '<ul><li>Everything in Pro</li><li>Answers get 20% more honest</li><li>Bitterballen included</li></ul>' +
          '<button type="button" data-plan="max">Pay with beer</button></div>' +
      '</div>';
    bot.querySelector('.as-plans').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-plan]');
      if (b) checkout(b.dataset.plan, bot);
    });
    if (window.umami) window.umami.track('ai-plans');
    scrollDown();
  }

  function checkout(id, plansBubble) {
    if (busy) return;
    busy = true;
    var plan = plans[id];
    plansBubble.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    var bot = bubble('as-bot', '<div class="as-think"><span></span></div>');
    var label = bot.querySelector('span');
    plan.steps.forEach(function (t, i) { later(function () { label.textContent = t; }, i * 1000); });
    scrollDown();
    later(function () {
      bot.innerHTML =
        '<div class="as-receipt"><strong><i class="fa-solid fa-mug-hot"></i> Payment must be made in person</strong>' +
        "<p>Our payment processor only accepts " + plan.thing + ", handed over in Amsterdam. Fernando will process it personally.</p>" +
        '<p><a class="as-send" href="https://cal.falci.me"><i class="fa-regular fa-calendar"></i> ' + plan.book + '</a></p>' +
        '<p><small>Not in Amsterdam? Email <a href="mailto:contact@falci.me">contact@falci.me</a> and he\'ll take a rain check.</small></p></div>';
      busy = false;
      if (window.umami) window.umami.track('ai-upgrade', { plan: id });
      scrollDown();
    }, plan.steps.length * 1000 + 300);
  }

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && current === '2026') {
      e.preventDefault();
      if (!locked) input.focus();
    }
  });

  current = null;
  // the Now page stays in the HTML underneath for crawlers and no-JS;
  // the assistant only starts once Now is actually chosen
  if (!location.hash.replace('#', '')) openPicker();
  else fromHash(false);
})();
