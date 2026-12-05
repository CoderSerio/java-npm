// Install channel switcher and copy buttons. Each .install block has its own command and status line.
for (const install of document.querySelectorAll('.install')) {
  const command = install.querySelector('.install-command');
  const meta = install.querySelector('.install-meta');
  const button = install.querySelector('.copy');
  const status = install.querySelector('[role="status"]');

  for (const tab of install.querySelectorAll('[data-command]')) {
    tab.addEventListener('click', () => {
      for (const other of install.querySelectorAll('[data-command]')) other.setAttribute('aria-pressed', String(other === tab));
      command.textContent = tab.dataset.command;
      if (meta) meta.textContent = tab.dataset.meta;
    });
  }

  if (!button || !status || !navigator.clipboard?.writeText) continue;
  button.classList.add('ready');
  let reset;
  button.addEventListener('click', async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(command.textContent.trim());
      status.textContent = button.dataset.success;
      button.classList.add('copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(command);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = button.dataset.manual;
    }
    reset = setTimeout(() => {
      button.classList.remove('copied');
      status.textContent = '';
    }, 2800);
  });
}

// The header gains a surface once the page scrolls.
const header = document.querySelector('.site-header');
if (header) {
  const update = () => header.classList.toggle('scrolled', scrollY > 8);
  update();
  addEventListener('scroll', update, { passive: true });
}

// Sections ease in once as they enter the viewport.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -12% 0px' });
  for (const el of document.querySelectorAll('.rise')) {
    el.classList.add('pending');
    observer.observe(el);
  }
}
