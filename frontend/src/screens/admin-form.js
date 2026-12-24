import { bindPhoneInput } from '../phone-input.js';
export function showAdminForm(title, fields, submit, initial = {}) {
  const previous = document.activeElement;
  const back = document.createElement('div');
  back.className = 'modal-backdrop open';
  const dialog = document.createElement('section');
  dialog.className = 'modal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', title);
  const close = document.createElement('button');
  close.className = 'modal-close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close');
  const heading = document.createElement('h2');
  heading.textContent = title;
  const form = document.createElement('form');
  form.className = 'portal-form';
  for (const [name, text, type, options] of fields) {
    const label = document.createElement('label');
    label.textContent = text;
    const input = document.createElement(type === 'select' ? 'select' : 'input');
    input.name = name;
    if (type === 'select')
      for (const [value, title] of options) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = title;
        input.append(option);
      }
    else input.type = type === 'check' ? 'checkbox' : type;
    if (type === 'check') input.checked = !!initial[name];
    else {
      input.required = true;
      if (initial[name] !== undefined) input.value = initial[name];
    }
    if (name === 'phone') {
      input.maxLength = 10;
      input.inputMode = 'numeric';
      input.pattern = '[6-9][0-9]{9}';
    }
    label.append(input);
    form.append(label);
  }
  const save = document.createElement('button');
  save.className = 'button button-dark';
  save.textContent = title.startsWith('Edit') ? 'Save changes' : 'Create';
  const error = document.createElement('p');
  error.setAttribute('role', 'status');
  form.append(save, error);
  const phoneInput = form.querySelector('[name=phone]');
  if (phoneInput) bindPhoneInput(phoneInput, error);
  dialog.append(close, heading, form);
  back.append(dialog);
  document.body.append(back);
  const dismiss = () => {
    back.remove();
    previous?.focus();
  };
  close.onclick = dismiss;
  back.onkeydown = (event) => {
    if (event.key === 'Escape') dismiss();
    if (event.key === 'Tab') {
      const focusable = [close, ...form.querySelectorAll('input,select,button')].filter(
        (el) => !el.disabled,
      );
      if (event.shiftKey && document.activeElement === focusable[0]) {
        event.preventDefault();
        focusable.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
        event.preventDefault();
        close.focus();
      }
    }
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    error.textContent = '';
    const values = Object.fromEntries(new document.defaultView.FormData(form));
    form
      .querySelectorAll('[type=checkbox]')
      .forEach((input) => (values[input.name] = input.checked));
    try {
      const result = await submit(values);
      if (result !== false) dismiss();
      else error.textContent = 'Could not save. Check the details and retry.';
    } catch (err) {
      error.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  };
  form.querySelector('input,select')?.focus();
}
