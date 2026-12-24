export function createPlacesClient({ base = '/api/v1', fetcher = fetch } = {}) {
  return async (path, body, signal) => {
    let res;
    try {
      res = await fetcher(base + path, {
        method: 'POST',
        credentials: 'include',
        signal,
        headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
        body: JSON.stringify(body),
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error('Address search cannot connect. Check your connection and try again.');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (
        res.status === 503 &&
        data?.error === 'Service area is not configured. Please contact the operator.'
      )
        throw new Error(
          'Booking coverage is not configured yet. This is a service setup issue, not a problem with your address. Please contact the operator.',
        );
      if (data?.code === 'BACKEND_UNAVAILABLE')
        throw new Error(
          'Address search is unavailable because the booking service is not running. Please try again later.',
        );
      if (res.status === 429)
        throw new Error('Too many address searches. Wait a moment, then try again.');
      if (res.status === 503)
        throw new Error(
          'Address search is not configured or is unavailable. Please try again later.',
        );
      if (res.status >= 500)
        throw new Error('Address search is temporarily unavailable. Please try again later.');
      throw new Error('Could not look up this address. Please try another search.');
    }
    return data;
  };
}

export function mountPlacePicker({
  input,
  box,
  request,
  onSelect,
  onInvalidate,
  uuid = () => crypto.randomUUID(),
  debounceMs = 220,
}) {
  const doc = input.ownerDocument;
  let token = uuid(),
    generation = 0,
    controller,
    timer,
    results = [],
    active = -1;
  box.id ||= input.id + 'Suggestions';
  box.setAttribute('role', 'listbox');
  const status = doc.createElement('div');
  status.className = 'place-search-status';
  status.id = input.id + 'SearchStatus';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  input.closest('label')?.append(status);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', box.id);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-describedby', status.id);
  function close() {
    box.classList.remove('open');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
  }
  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    generation++;
    input.setAttribute('aria-busy', 'false');
  }
  function invalidate() {
    cancel();
    token = uuid();
    results = [];
    box.replaceChildren();
    close();
    message('');
  }
  async function choose(index) {
    const item = results[index];
    if (!item) return;
    input.value = item.text;
    cancel();
    const ticket = generation;
    controller = new AbortController();
    close();
    message('Checking this address…');
    input.setAttribute('aria-busy', 'true');
    try {
      const place = await request(
        '/places/details',
        { placeId: item.placeId, sessionToken: token },
        controller.signal,
      );
      if (ticket !== generation) return;
      token = uuid();
      if (
        !place ||
        typeof place.address !== 'string' ||
        !Number.isFinite(place.lat) ||
        !Number.isFinite(place.lng) ||
        Math.abs(place.lat) > 90 ||
        Math.abs(place.lng) > 180 ||
        typeof place.serviceable !== 'boolean'
      )
        throw new Error('Address details are unavailable. Please select another result.');
      if (!place.serviceable)
        throw new Error(
          'This address is outside our enabled service area. Choose another pickup or destination.',
        );
      input.value = place.address;
      token = uuid();
      results = [];
      box.replaceChildren();
      onSelect(place);
      message('Address selected.');
    } catch (err) {
      if (ticket === generation && err.name !== 'AbortError') message(err.message, true);
    } finally {
      if (ticket === generation) input.setAttribute('aria-busy', 'false');
    }
  }
  function render() {
    box.replaceChildren();
    active = -1;
    results.forEach((item, index) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'suggestion';
      button.id = box.id + '-' + index;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      button.tabIndex = -1;
      button.textContent = item.text;
      button.addEventListener('pointerdown', (e) => e.preventDefault());
      button.addEventListener('click', () => {
        input.focus();
        choose(index);
      });
      box.append(button);
    });
    if (results.length && doc.activeElement === input) {
      box.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
    }
  }
  async function search() {
    const query = input.value.trim();
    if (query.length < 2) return;
    const ticket = generation;
    controller = new AbortController();
    message('Searching addresses…');
    input.setAttribute('aria-busy', 'true');
    try {
      const items = await request(
        '/places/autocomplete',
        { input: query, sessionToken: token },
        controller.signal,
      );
      if (ticket !== generation) return;
      if (
        !Array.isArray(items) ||
        items.some((x) => !x || typeof x.text !== 'string' || typeof x.placeId !== 'string')
      )
        throw new Error('Address search returned an invalid response. Please try again.');
      results = items.slice(0, 5);
      render();
      message(
        results.length
          ? `${results.length} address suggestions available. Use arrow keys to choose.`
          : 'No addresses found. Try a terminal, neighbourhood or a more complete address.',
      );
    } catch (err) {
      if (ticket === generation && err.name !== 'AbortError') {
        results = [];
        close();
        message(err.message, true);
      }
    } finally {
      if (ticket === generation) input.setAttribute('aria-busy', 'false');
    }
  }
  input.addEventListener('input', () => {
    cancel();
    onInvalidate();
    results = [];
    box.replaceChildren();
    close();
    message(
      input.value.trim().length < 2
        ? 'Type at least 2 characters to search.'
        : 'Searching addresses…',
    );
    if (input.value.trim().length >= 2) timer = setTimeout(search, debounceMs);
  });
  input.addEventListener('focus', () => {
    if (results.length) render();
  });
  input.addEventListener('blur', () => {
    if (box.contains(doc.activeElement)) return;
    close();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      cancel();
      close();
      message('');
      return;
    }
    if (e.key === 'Enter' && active >= 0 && input.getAttribute('aria-expanded') === 'true') {
      e.preventDefault();
      choose(active);
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      box.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
      [...box.children].forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
      input.setAttribute('aria-activedescendant', box.children[active].id);
    }
  });
  return { invalidate };
}
