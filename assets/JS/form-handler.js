// Site-wide form handler: serializes form fields and POSTs JSON to send.php
(function () {
  function mapField(name, el) {
    name = (name || '').toLowerCase();
    var ph = (el.placeholder || '').toLowerCase();
    var t = (el.type || '').toLowerCase();
    if (name) return name;
    if (ph.includes('name')) return 'name';
    if (ph.includes('email')) return 'email';
    if (ph.includes('phone') || ph.includes('mobile') || ph.includes('tel')) return 'phone';
    if (ph.includes('message') || ph.includes('requirement') || ph.includes('enquiry')) return 'message';
    if (ph.includes('address') || ph.includes('city')) return 'address';
    if (t === 'email') return 'email';
    if (t === 'tel') return 'phone';
    return '';
  }

  async function handleSubmit(e) {
    var form = e.target;
    if (!form || form.nodeName !== 'FORM') return;
    e.preventDefault();

    // Collect inputs
    var data = {};
    var els = form.querySelectorAll('input, textarea, select');
    els.forEach(function (el) {
      if (el.disabled) return;
      var key = el.name ? el.name.trim() : mapField(el.name, el);
      if (!key) return;
      var val = el.value || '';
      if (data[key] && el.type === 'checkbox') {
        // accumulate checkboxes
        if (!Array.isArray(data[key])) data[key] = [data[key]];
        if (el.checked) data[key].push(val);
      } else if (el.type === 'checkbox') {
        data[key] = el.checked ? val : '';
      } else {
        data[key] = val;
      }
    });

    // Best-effort mapping to expected fields
    var payload = {
      name: data.name || data.fullname || data.full_name || '',
      email: data.email || data.e_mail || '',
      phone: data.phone || data.mobile || data.tel || '',
      message: data.message || data.requirement || data.msg || data.enquiry || '',
      address: data.address || data.city || '' ,
      subject: data.subject || document.title || 'Website Enquiry',
      source: window.location.pathname || 'Website'
    };

    // Disable submit buttons
    var submitButtons = form.querySelectorAll('button[type="submit"], input[type="submit"]');
    submitButtons.forEach(function (b) { b.disabled = true; });

    try {
      var resp = await fetch('./send.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var j = await resp.json().catch(function(){ return { success: false }; });
      if (j && (j.success || (j.email && j.email.admin_sent))) {
        window.location.href = './thank-you.html';
      } else {
        alert('Submission failed. Please try again or contact us by phone.');
        submitButtons.forEach(function (b) { b.disabled = false; });
      }
    } catch (err) {
      console.error('Form submit failed', err);
      alert('Submission error. Please try again later.');
      submitButtons.forEach(function (b) { b.disabled = false; });
    }
  }

  // Delegated submit listener
  document.addEventListener('submit', function (e) {
    // allow forms that explicitly opt-out via data-no-ajax
    if (e.target && e.target.getAttribute && e.target.getAttribute('data-no-ajax') === '1') return;
    handleSubmit(e);
  }, true);

})();
