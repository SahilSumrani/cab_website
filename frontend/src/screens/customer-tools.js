import { createPlacesClient, mountPlacePicker } from '../place-picker.js';
function element(doc, tag, text, className) {
  const el = doc.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
export async function mountCustomerTools({ root, view, request, base, onSignIn }) {
  const doc = root.ownerDocument;
  const status = element(doc, 'p', 'Loading…');
  status.setAttribute('role', 'status');
  root.replaceChildren(status);
  let items;
  try {
    items = await request(view === 'support' ? '/support' : '/me/addresses');
  } catch (error) {
    if (!root.isConnected) return;
    if (error.status === 401) {
      onSignIn();
      return;
    }
    status.textContent = error.message;
    const retry = element(doc, 'button', 'Retry', 'button button-dark');
    retry.onclick = () => mountCustomerTools({ root, view, request, base, onSignIn });
    root.append(retry);
    return;
  }
  if (!root.isConnected) return;
  root.replaceChildren();
  const form = element(doc, 'form', null, 'portal-form');
  const notice = element(doc, 'p');
  notice.setAttribute('role', 'status');
  function field(label, name, maxLength, tag = 'input') {
    const wrap = element(doc, 'label', label);
    const input = element(doc, tag);
    input.name = name;
    input.required = true;
    input.maxLength = maxLength;
    wrap.append(input);
    form.append(wrap);
    return input;
  }
  let selected = null;
  if (view === 'support') {
    field('Subject', 'subject', 120);
    field('Tell us what happened', 'message', 2000, 'textarea');
  } else {
    field('Label (for example Home)', 'label', 50);
    const input = field('Search an address', 'address', 180);
    input.autocomplete = 'off';
    const box = element(doc, 'div', null, 'suggestions');
    input.parentElement.classList.add('saved-address-field');
    input.after(box);
    mountPlacePicker({
      input,
      box,
      request: createPlacesClient({ base }),
      onSelect: (place) => (selected = place),
      onInvalidate: () => (selected = null),
    });
  }
  const submit = element(
    doc,
    'button',
    view === 'support' ? 'Send support request' : 'Save place',
    'button button-dark',
  );
  submit.type = 'submit';
  form.append(submit, notice);
  root.append(form);
  const list = element(doc, 'div', null, 'customer-tools-list');
  root.append(list);
  function render() {
    list.replaceChildren();
    if (!items.length) {
      list.append(
        element(
          doc,
          'p',
          view === 'support' ? 'No support requests yet.' : 'No saved places yet.',
        ),
      );
      return;
    }
    for (const item of items) {
      const article = element(doc, 'article', null, 'customer-tools-item');
      article.append(
        element(doc, 'h3', view === 'support' ? item.subject : item.label),
        element(doc, 'p', view === 'support' ? item.message : item.address),
      );
      if (view === 'support')
        article.append(
          element(
            doc,
            'p',
            item.status === 'resolved' ? 'Resolved' : 'Open — awaiting support review',
          ),
        );
      else {
        const remove = element(doc, 'button', 'Remove', 'portal-inline-action');
        remove.type = 'button';
        remove.onclick = async () => {
          remove.disabled = true;
          try {
            await request('/me/addresses/' + encodeURIComponent(item.id), undefined, 'DELETE');
            items = items.filter((entry) => entry.id !== item.id);
            render();
            notice.textContent = 'Saved place removed.';
          } catch (error) {
            notice.textContent = error.message;
            remove.disabled = false;
          }
        };
        article.append(remove);
      }
      list.append(article);
    }
  }
  render();
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    notice.textContent = '';
    if (view !== 'support' && !selected) {
      notice.textContent = 'Choose an address from the suggestions before saving.';
      return;
    }
    submit.disabled = true;
    try {
      const values = Object.fromEntries(new doc.defaultView.FormData(form));
      const body =
        view === 'support'
          ? { subject: values.subject.trim(), message: values.message.trim() }
          : {
              label: values.label.trim(),
              address: selected.address,
              lat: selected.lat,
              lng: selected.lng,
            };
      if (view === 'support' && (!body.subject || !body.message))
        throw new Error('Add a subject and message.');
      await request(view === 'support' ? '/support' : '/me/addresses', body);
      items = await request(view === 'support' ? '/support' : '/me/addresses');
      form.reset();
      selected = null;
      render();
      notice.textContent = view === 'support' ? 'Support request sent.' : 'Place saved.';
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
}
export function mountRating({ root, rideId, request }) {
  const doc = root.ownerDocument;
  const form = element(doc, 'form', null, 'portal-form');
  form.append(element(doc, 'h2', 'Rate your completed ride'));
  const label = element(doc, 'label', 'Rating');
  const select = element(doc, 'select');
  select.name = 'stars';
  for (let i = 5; i >= 1; i--) {
    const option = element(doc, 'option', `${i} out of 5`);
    option.value = String(i);
    select.append(option);
  }
  label.append(select);
  const feedbackLabel = element(doc, 'label', 'Feedback (optional)'),
    feedback = element(doc, 'textarea');
  feedback.maxLength = 500;
  feedbackLabel.append(feedback);
  const button = element(doc, 'button', 'Submit rating', 'button button-dark'),
    notice = element(doc, 'p');
  notice.setAttribute('role', 'status');
  form.append(label, feedbackLabel, button, notice);
  root.append(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    try {
      await request('/rides/' + encodeURIComponent(rideId) + '/rating', {
        stars: Number(select.value),
        feedback: feedback.value.trim(),
      });
      form.replaceChildren(element(doc, 'h2', 'Thank you for your feedback'));
    } catch (error) {
      notice.textContent =
        error.status === 409
          ? 'This ride has already been rated or is not eligible for rating.'
          : error.message;
      button.disabled = error.status === 409;
    }
  };
}
