// Browser-only, one-shot location. No external geocoding or coordinate persistence.
export function createLocationChoice({
  document,
  navigator,
  storage,
  secure = true,
  pickup,
  onSelect,
}) {
  const key = 'mileway:location-choice';
  let panel,
    result,
    busy = false,
    attempt = 0,
    permission,
    edited = false;
  const remembered = () => {
    try {
      return storage?.getItem(key) === 'handled';
    } catch {
      return false;
    }
  };
  const remember = () => {
    try {
      storage?.setItem(key, 'handled');
    } catch {
      /* Storage is optional. */
    }
  };
  const markEdited = () => {
    edited = true;
    attempt++;
    result = null;
  };
  pickup.addEventListener('input', markEdited);
  async function state() {
    if (!secure || !navigator.geolocation) return 'unavailable';
    try {
      permission = await navigator.permissions?.query({ name: 'geolocation' });
      return permission?.state || 'prompt';
    } catch {
      return 'prompt';
    }
  }
  function dismiss(manual = false) {
    remember();
    attempt++;
    result = null;
    busy = false;
    panel?.remove();
    panel = null;
    if (manual) {
      pickup.focus();
      pickup.scrollIntoView?.({ block: 'center', behavior: 'auto' });
    }
  }
  function show(current) {
    if (panel) return;
    panel = document.createElement('div');
    panel.className = 'modal-backdrop open location-choice';
    panel.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-labelledby="locationTitle" aria-describedby="locationDescription"><button class="modal-close" aria-label="Close location choice" type="button">×</button><h2 id="locationTitle">Where should we pick you up?</h2><p id="locationDescription">Allow location to find your pickup, or enter an address yourself. You can book either way.</p><div class="location-status" role="status" aria-live="polite"></div><button type="button" class="button button-dark modal-action" data-allow>Allow location</button><button type="button" class="button location-manual modal-action" data-manual>Enter pickup manually</button></section>`;
    document.body.append(panel);
    panel.querySelector('.modal-close').onclick = () => dismiss(true);
    panel.querySelector('[data-manual]').onclick = () => dismiss(true);
    panel.querySelector('[data-allow]').onclick = locate;
    panel.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss(true);
      }
      if (e.key === 'Tab') {
        const buttons = [...panel.querySelectorAll('button')].filter(
          (b) => !b.hidden && !b.disabled,
        );
        const first = buttons[0],
          last = buttons.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    reflect(current);
    panel
      .querySelector(
        current === 'denied' || current === 'unavailable' ? '[data-manual]' : '[data-allow]',
      )
      .focus();
  }
  function reflect(current) {
    if (!panel) return;
    const allow = panel.querySelector('[data-allow]');
    allow.hidden = current === 'denied' || current === 'unavailable';
    allow.textContent = current === 'granted' ? 'Use my location' : 'Allow location';
    panel.querySelector('[role=status]').textContent =
      current === 'denied'
        ? 'Location is blocked in your browser. Enter your pickup manually, or enable location in your browser settings.'
        : current === 'unavailable'
          ? 'Location is unavailable here. Enter your pickup manually. Location requires a supported browser and HTTPS (or localhost).'
          : '';
  }
  async function locate() {
    if (busy || !panel) return;
    busy = true;
    remember();
    const ticket = ++attempt;
    const allow = panel.querySelector('[data-allow]');
    allow.disabled = true;
    const current = await state();
    if (!panel || ticket !== attempt) {
      busy = false;
      return;
    }
    if (current === 'denied' || current === 'unavailable') {
      reflect(current);
      busy = false;
      allow.disabled = false;
      return;
    }
    panel.querySelector('[role=status]').textContent =
      'Finding your pickup… You can still enter it manually.';
    const failed = (error) => {
      if (!panel || ticket !== attempt) return;
      result = null;
      busy = false;
      allow.disabled = false;
      if (error?.code === 1) reflect('denied');
      else {
        panel.querySelector('[role=status]').textContent =
          error?.code === 3
            ? 'Finding your location timed out. Try again or enter your pickup manually.'
            : 'Your device could not find a reliable location. Try again or enter your pickup manually.';
        allow.textContent = 'Try location again';
      }
    };
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!panel || ticket !== attempt) return;
          busy = false;
          allow.disabled = false;
          const { latitude: lat, longitude: lng, accuracy } = position.coords;
          if (
            ![lat, lng, accuracy].every(Number.isFinite) ||
            Math.abs(lat) > 90 ||
            Math.abs(lng) > 180 ||
            accuracy < 0
          ) {
            failed({});
            return;
          }
          if (edited || pickup.value.trim()) {
            panel.querySelector('[role=status]').textContent =
              'Your entered pickup was kept. Use manual entry to select or change its address.';
            allow.hidden = true;
            return;
          }
          if (accuracy > 100) {
            panel.querySelector('[role=status]').textContent =
              `Location is only accurate to about ${Math.round(accuracy)} metres. Please select your pickup address manually.`;
            allow.hidden = true;
            return;
          }
          result = { lat, lng, address: 'Current location' };
          panel.querySelector('[role=status]').textContent =
            `Location found (accuracy about ${Math.max(1, Math.round(accuracy))} metres). Use this pickup or enter an address for a more specific meeting point. A street address is not available here.`;
          allow.textContent = 'Use this pickup';
          allow.onclick = () => {
            if (!result || edited || pickup.value.trim()) {
              dismiss(true);
              return;
            }
            const selected = result;
            onSelect(selected);
            dismiss();
          };
        },
        failed,
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } catch {
      failed({});
    }
  }
  async function open() {
    const current = await state();
    show(current);
  }
  async function start() {
    const current = await state();
    if (remembered() || pickup.value.trim() || edited) return;
    show(current);
    // A persisted grant needs no native prompt; unknown/prompt states require Allow.
    if (current === 'granted') locate();
  }
  return { start, open, dismiss };
}
