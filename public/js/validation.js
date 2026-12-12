// public/js/validation.js - CLIENT-SIDE validation (the server validates again with express-validator)
(function () {
  const messages = {
    valueMissing: 'This field is required.',
    typeMismatch: 'Please enter a valid value.',
    tooShort: el => `Please enter at least ${el.minLength} characters.`,
    patternMismatch: el => el.title || 'Invalid format.',
    rangeUnderflow: el => `Minimum value is ${el.min}.`,
    rangeOverflow: el => `Maximum value is ${el.max}.`
  };

  function check(el) {
    const form = el.form;
    el.setCustomValidity('');
    if (el.dataset.match) {                                   // e.g. confirm password
      const other = form.querySelector(`[name="${el.dataset.match}"]`);
      if (other && el.value !== other.value) el.setCustomValidity('Passwords do not match.');
    }
    let msg = '';
    if (!el.validity.valid) {
      for (const key in messages) {
        if (el.validity[key]) { msg = typeof messages[key] === 'function' ? messages[key](el) : messages[key]; break; }
      }
      if (el.validity.customError) msg = el.validationMessage;
    }
    let hint = el.parentElement.querySelector('.field-error');
    if (msg) {
      if (!hint) { hint = document.createElement('small'); hint.className = 'field-error'; el.insertAdjacentElement('afterend', hint); }
      hint.textContent = msg;
      el.classList.add('invalid');
    } else {
      hint?.remove();
      el.classList.remove('invalid');
    }
    return !msg;
  }

  document.querySelectorAll('.validate-form').forEach(form => {
    const fields = () => Array.from(form.querySelectorAll('input, select, textarea')).filter(f => !['hidden', 'radio', 'checkbox', 'submit', 'button'].includes(f.type) && !f.disabled);
    fields().forEach(f => f.addEventListener('blur', () => check(f)));
    fields().forEach(f => f.addEventListener('input', () => { if (f.classList.contains('invalid')) check(f); }));
    form.addEventListener('submit', e => {
      let ok = true, first = null;
      fields().forEach(f => { if (!check(f)) { ok = false; first = first || f; } });
      // radio groups (rating stars)
      const radios = form.querySelectorAll('input[type=radio][required]');
      if (radios.length && !form.querySelector(`input[name="${radios[0].name}"]:checked`)) { ok = false; alert('Please choose a rating.'); }
      if (!ok) { e.preventDefault(); first?.focus(); }
    });
  });
})();
