export function bindPhoneInput(input, notice) {
  input.maxLength = 10;
  input.inputMode = 'numeric';
  input.pattern = '[6-9][0-9]{9}';
  let previous = /^\d{0,10}$/.test(input.value) ? input.value : '';
  const message = () => {
    const text = 'Use exactly 10 digits. Do not include +91, spaces or symbols.';
    if (notice) notice.textContent = text;
    input.setAttribute('aria-invalid', 'true');
  };
  input.addEventListener('beforeinput', (event) => {
    if (event.data && /\D/.test(event.data)) {
      event.preventDefault();
      message();
    }
  });
  input.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text') || '';
    const length = input.value.length - (input.selectionEnd - input.selectionStart) + text.length;
    if (/\D/.test(text) || length > 10) {
      event.preventDefault();
      message();
    }
  });
  input.addEventListener('input', () => {
    if (!/^\d{0,10}$/.test(input.value)) {
      input.value = previous;
      message();
      return;
    }
    previous = input.value;
    input.removeAttribute('aria-invalid');
    if (notice) notice.textContent = '';
  });
}
