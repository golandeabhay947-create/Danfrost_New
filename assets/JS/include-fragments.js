// Fast and optimized fragment loader with immediate execution
(function() {
  'use strict';

  // Cache to prevent duplicate loading
  const loadedFragments = new Set();

  async function loadFragment(selector, url) {
    const el = document.querySelector(selector);
    if (!el) {
      console.warn(`Element ${selector} not found`);
      return;
    }

    // Check cache
    const cacheKey = `${selector}:${url}`;
    if (loadedFragments.has(cacheKey)) {
      return;
    }

    try {
      const res = await fetch(url, { 
        cache: 'force-cache',
        priority: 'high'
      });
      
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const html = await res.text();
      
      // Parse HTML
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');

      // Extract and append stylesheets
      if (doc.head) {
        const links = doc.head.querySelectorAll('link[rel="stylesheet"]');
        links.forEach(link => {
          const href = link.getAttribute('href');
          if (href && !document.querySelector(`link[href="${href}"]`)) {
            const newLink = document.createElement('link');
            newLink.rel = 'stylesheet';
            newLink.href = href;
            document.head.appendChild(newLink);
          }
        });

        // Extract and append inline styles
        const styles = doc.head.querySelectorAll('style');
        styles.forEach(style => {
          const newStyle = document.createElement('style');
          newStyle.textContent = style.textContent;
          document.head.appendChild(newStyle);
        });
      }

      // Insert content
      el.innerHTML = doc.body ? doc.body.innerHTML : html;

      // Execute scripts
      const scripts = el.querySelectorAll('script');
      scripts.forEach(oldScript => {
        const newScript = document.createElement('script');
        if (oldScript.src) {
          newScript.src = oldScript.src;
          newScript.async = false; // Execute in order
        } else {
          newScript.textContent = oldScript.textContent;
        }
        oldScript.parentNode.replaceChild(newScript, oldScript);
      });

      loadedFragments.add(cacheKey);
      
    } catch (err) {
      console.error(`Error loading ${url}:`, err);
    }
  }

  // Load function for global use
  window.load = function(id, file) {
    return loadFragment(`#${id}`, file);
  };

  // Header and footer are now statically embedded in each page.
  // This loader is kept for any other fragments that may be loaded dynamically.
})();
