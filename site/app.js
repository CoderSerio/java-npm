const button = document.querySelector('.copy');
const command = document.querySelector('.install-command');
const status = document.querySelector('#copy-status');

if (button && command && status && navigator.clipboard?.writeText) {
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
