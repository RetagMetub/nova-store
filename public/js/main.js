// public/js/main.js - front-end interactions (no inline scripts -> strict Content Security Policy)
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const csrf = $('meta[name="csrf-token"]')?.content;

  // ---------- Mobile menu & user dropdown ----------
  $('#menuToggle')?.addEventListener('click', () => $('#mainNav').classList.toggle('open'));
  $$('.dropdown-toggle').forEach(btn => btn.addEventListener('click', e => {
    e.stopPropagation();
    btn.parentElement.classList.toggle('open');
  }));
  document.addEventListener('click', () => $$('.dropdown.open').forEach(d => d.classList.remove('open')));

  // ---------- Flash messages ----------
  $$('.flash-close').forEach(b => b.addEventListener('click', () => b.parentElement.remove()));
  setTimeout(() => $$('.flash-success, .flash-info').forEach(f => f.classList.add('fade')), 6000);

  // ---------- Login / Register modals ----------
  const openModal = id => {
    $$('.modal').forEach(m => (m.hidden = true));
    const m = document.getElementById(id);
    if (!m) return false;
    m.hidden = false;
    m.querySelector('input:not([type=hidden])')?.focus();
    return true;
  };
  $$('[data-modal]').forEach(a => a.addEventListener('click', e => {
    if (openModal(a.dataset.modal)) e.preventDefault();      // no modal on page -> normal link
  }));
  $$('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m || e.target.classList.contains('modal-close')) m.hidden = true; });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => (m.hidden = true)); });

  // ---------- Product gallery ----------
  $$('.thumb').forEach(t => t.addEventListener('click', () => {
    $('#mainImage').src = t.dataset.src;
    $$('.thumb').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
  }));

  // ---------- Quantity +/- ----------
  $$('.qty-btn').forEach(b => b.addEventListener('click', () => {
    const input = b.parentElement.querySelector('input');
    const max = Number(input.max) || 99;
    input.value = Math.min(max, Math.max(1, Number(input.value) + Number(b.dataset.step)));
  }));

  // auto-submit quantity / select changes
  $$('.auto-submit').forEach(i => i.addEventListener('change', () => i.form.requestSubmit ? i.form.requestSubmit() : i.form.submit()));
  $$('.auto-submit-select').forEach(s => s.addEventListener('change', () => s.form.submit()));

  // confirm before dangerous actions
  $$('.confirm-form').forEach(f => f.addEventListener('submit', e => {
    if (!confirm(f.dataset.confirm || 'Are you sure?')) e.preventDefault();
  }));

  // ---------- AI: Smart search autocomplete (AJAX + LIKE query) ----------
  const input = $('#searchInput'), list = $('#suggestions');
  let timer, active = -1;
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (input && list) {
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { list.hidden = true; return; }
      timer = setTimeout(async () => {
        try {
          const res = await fetch('/api/suggest?q=' + encodeURIComponent(q));
          const items = await res.json();
          active = -1;
          if (!items.length) { list.innerHTML = '<li class="none">No matches</li>'; list.hidden = false; return; }
          list.innerHTML = items.map(p => `
            <li><a href="/product/${Number(p.id)}">
              <img src="${escapeHtml(p.image || '/images/placeholder.svg')}" alt="">
              <span><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.category)} · ${Number(p.price).toFixed(2)} SAR</small></span>
            </a></li>`).join('');
          list.hidden = false;
        } catch (e) { list.hidden = true; }
      }, 200);   // debounce: wait until the user stops typing
    });
    input.addEventListener('keydown', e => {
      const links = $$('a', list);
      if (list.hidden || !links.length) return;
      if (e.key === 'ArrowDown') { active = (active + 1) % links.length; e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = (active - 1 + links.length) % links.length; e.preventDefault(); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); location.href = links[active].href; return; }
      else return;
      links.forEach((l, i) => l.classList.toggle('active', i === active));
    });
    document.addEventListener('click', e => { if (!list.contains(e.target) && e.target !== input) list.hidden = true; });
  }

  // ---------- AI: Voice search (Web Speech API) ----------
  const voiceBtn = $('#voiceBtn');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (voiceBtn) {
    if (!SR) { voiceBtn.title = 'Voice search is not supported in this browser (use Chrome/Edge)'; voiceBtn.classList.add('disabled'); }
    voiceBtn.addEventListener('click', () => {
      if (!SR) { alert('Voice search works in Google Chrome or Microsoft Edge.'); return; }
      const rec = new SR();
      rec.lang = 'en-US';
      rec.interimResults = false;
      voiceBtn.classList.add('listening');
      input.placeholder = 'Listening... speak now 🎙️';
      rec.onresult = e => {
        input.value = e.results[0][0].transcript.replace(/[.?!]$/, '');
        input.form.submit();
      };
      rec.onerror = () => { input.placeholder = 'Could not hear you, try again'; };
      rec.onend = () => { voiceBtn.classList.remove('listening'); };
      rec.start();
    });
  }

  // ---------- AI: Chatbot ----------
  const fab = $('#chatFab'), box = $('#chatBox'), msgs = $('#chatMessages'), form = $('#chatForm'), chatInput = $('#chatInput');
  const addMsg = (html, who) => {
    const div = document.createElement('div');
    div.className = 'msg ' + who;
    div.innerHTML = html;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
    return div;
  };
  const ask = async text => {
    addMsg(escapeHtml(text), 'user');
    const typing = addMsg('<span class="typing"><i></i><i></i><i></i></span>', 'bot');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrf },
        body: JSON.stringify({ message: text })
      });
      const data = await res.json();
      let html = escapeHtml(data.reply || data.error || 'Sorry, something went wrong.');
      if (data.products) {
        html += '<ul class="chat-products">' + data.products.map(p =>
          `<li><a href="/product/${Number(p.id)}">${escapeHtml(p.name)}</a> — ${escapeHtml(p.price)} SAR ${p.inStock ? '' : '(out of stock)'}</li>`).join('') + '</ul>';
      }
      typing.innerHTML = html;
    } catch (e) { typing.textContent = 'Connection problem, please try again.'; }
    msgs.scrollTop = msgs.scrollHeight;
  };
  if (fab) {
    fab.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) chatInput.focus(); });
    $('#chatClose').addEventListener('click', () => (box.hidden = true));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const t = chatInput.value.trim();
      if (!t) return;
      chatInput.value = '';
      ask(t);
    });
    $$('.chat-quick button').forEach(b => b.addEventListener('click', () => ask(b.dataset.q)));
  }

  // ---------- AI: Automated product categorization (admin form) ----------
  const catBtn = $('#aiCategorize');
  if (catBtn) {
    const box2 = $('#aiSuggest');
    const run = async () => {
      const body = { name: $('#pName').value, summary: $('#pSummary').value, description: $('#pDesc').value };
      if ((body.name + body.summary + body.description).trim().length < 3) return;
      const res = await fetch('/admin/api/categorize', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrf }, body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!data.best) { box2.hidden = true; return; }
      box2.hidden = false;
      box2.innerHTML = `🤖 AI suggests: <b>${escapeHtml(data.best.name)}</b> (${data.best.confidence}% confidence)` +
        (data.alternatives.length ? ` · other: ${data.alternatives.map(a => escapeHtml(a.name) + ' ' + a.confidence + '%').join(', ')}` : '') +
        ` <button type="button" class="btn btn-sm btn-primary" id="useCat">Use it</button>`;
      $('#useCat').addEventListener('click', () => { $('#pCategory').value = data.best.id; });
    };
    catBtn.addEventListener('click', run);
    $('#pName').addEventListener('blur', () => { if (!$('#pCategory').value) run(); });
  }
})();
