// Install channel switcher and copy buttons. Each .install block has its own command and status line.
for (const install of document.querySelectorAll('.install')) {
  const command = install.querySelector('.install-command');
  const meta = install.querySelector('.install-meta');
  const button = install.querySelector('.copy');
  const status = install.querySelector('[role="status"]');
  // copies counts copy attempts, so feedback from an earlier command never lands after a channel switch.
  let reset, copies = 0;
  const clearFeedback = () => {
    clearTimeout(reset);
    button?.classList.remove('copied');
    if (status) status.textContent = '';
  };

  for (const tab of install.querySelectorAll('[data-command]')) {
    tab.addEventListener('click', () => {
      for (const other of install.querySelectorAll('[data-command]')) other.setAttribute('aria-pressed', String(other === tab));
      command.textContent = tab.dataset.command;
      if (meta) meta.textContent = tab.dataset.meta;
      copies++;
      clearFeedback();
    });
  }

  if (!button || !status || !navigator.clipboard?.writeText) continue;
  button.classList.add('ready');
  button.addEventListener('click', async () => {
    const copy = ++copies;
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(command.textContent.trim());
      if (copy !== copies) return;
      status.textContent = button.dataset.success;
      button.classList.add('copied');
    } catch {
      if (copy !== copies) return;
      const range = document.createRange();
      range.selectNodeContents(command);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = button.dataset.manual;
    }
    reset = setTimeout(clearFeedback, 2800);
  });
}

// Code blocks in the guide and docs get a copy button. Lines starting with "$ " are commands; output is left out.
if (navigator.clipboard?.writeText) {
  const zh = document.documentElement.lang.startsWith('zh');
  const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="sheets"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15.5 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9.5A1.5 1.5 0 0 0 4.5 16H5"/></g><path class="tick" d="m4 12 5 5L20 6"/></svg>';
  const label = zh ? '复制代码' : 'Copy code', done = zh ? '已复制' : 'Copied';
  for (const pre of document.querySelectorAll('.guide-copy pre')) {
    let block = pre.closest('div[class*="language-"]');
    if (!block) {
      block = document.createElement('div');
      pre.before(block);
      block.append(pre);
    }
    block.classList.add('code-block');
    let button = block.querySelector(':scope > button.copy');
    if (!button) { button = document.createElement('button'); block.prepend(button); }
    Object.assign(button, { type: 'button', className: 'copy ready', innerHTML: icon, title: label });
    button.setAttribute('aria-label', label);
    let reset;
    button.addEventListener('click', async () => {
      const lines = pre.innerText.replace(/\n$/, '').split('\n');
      const commands = lines.filter(line => line.startsWith('$ ')).map(line => line.slice(2));
      try { await navigator.clipboard.writeText((commands.length ? commands : lines).join('\n')); }
      catch { return; }
      clearTimeout(reset);
      button.classList.add('copied');
      button.setAttribute('aria-label', done);
      reset = setTimeout(() => { button.classList.remove('copied'); button.setAttribute('aria-label', label); }, 2000);
    });
  }
}

// Keep the build-time count if GitHub is unavailable or rate-limits this visitor.
const starCount = document.querySelector('[data-star-count]');
if (starCount) {
  fetch('https://api.github.com/repos/CoderSerio/java-npm', { credentials: 'omit' })
    .then(async response => {
      if (!response.ok) return;
      const { stargazers_count: stars } = await response.json();
      if (Number.isSafeInteger(stars) && stars >= 0) starCount.textContent = String(stars);
    })
    .catch(() => {});
}

// Native details handles activation, including when JavaScript is disabled.
const picker = document.querySelector('.language-picker');
if (picker) {
  document.addEventListener('click', event => {
    if (!picker.contains(event.target)) picker.open = false;
  });
  picker.addEventListener('focusout', event => {
    if (event.relatedTarget && !picker.contains(event.relatedTarget)) picker.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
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

const commandIndex = document.querySelector('.command-index');
if (commandIndex) {
  const narrow = matchMedia('(max-width: 760px)');
  const setLayout = () => { commandIndex.open = !narrow.matches; };
  setLayout();
  narrow.addEventListener('change', setLayout);

  const links = [...commandIndex.querySelectorAll('nav a')];
  const languages = document.querySelectorAll('.language-options a');
  const markCommand = () => {
    const selected = links.find(link => link.href === location.href);
    // The site build checks that both translations expose the same command IDs.
    for (const language of languages) language.hash = selected?.hash ?? '';
    for (const link of links) {
      if (link === selected) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  markCommand();
  window.addEventListener('hashchange', markCommand);
}
