import { bindPhoneInput } from './phone-input.js';
import { readDraft, writeDraft, clearDraft } from './booking-draft.js';
import { addNotificationSettings } from './pwa.js';
import { mountRouteMap } from './route-map.js';
import { normalizePhone } from './otp.js';
import { mountRideChoices, vehicles, money } from './ride-choice.js';
import { createPlacesClient, mountPlacePicker } from './place-picker.js';
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api/v1';
const request = async (path, body) => {
  const response = await fetch(API + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
    body: JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
};
const $ = (id) => document.getElementById(id);
const modal = $('modal'),
  content = $('modalContent'),
  message = $('modalMessage');
let places = { pickup: null, dropoff: null },
  quotes = [],
  selectedQuote = null,
  otpChallenge = null,
  routeResult = null,
  signedIn = false;
let confirmationTimer, previousFocus, quoteTimer, routeMap;
modal.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  const items = [
    ...modal.querySelectorAll('button:not(:disabled), input, select, a[href]'),
  ].filter((el) => !el.hidden);
  const first = items[0],
    last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
});
function openModal(title, intro = '') {
  clearInterval(quoteTimer);
  routeMap?.dispose();
  routeMap = null;
  if (!modal.classList.contains('open')) previousFocus = document.activeElement;
  document.body.style.overflow = 'hidden';
  $('modalTitle').textContent = title;
  $('modalIntro').textContent = intro;
  modal.classList.remove('ride-flow');
  content.innerHTML = '';
  message.textContent = '';
  message.className = 'modal-message';
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  $('modalClose').focus();
}
function closeModal() {
  clearInterval(quoteTimer);
  routeMap?.dispose();
  routeMap = null;
  document.body.style.overflow = '';
  previousFocus?.focus();
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  clearInterval(confirmationTimer);
}
$('modalClose').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});
const toast = (text) => {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('visible');
  setTimeout(() => el.classList.remove('visible'), 2600);
};
function failMessage(err) {
  message.textContent = err.message;
  message.className = 'modal-message error';
}
const placesRequest = createPlacesClient({ base: API });
const pickers = {};
for (const kind of ['pickup', 'dropoff']) {
  pickers[kind] = mountPlacePicker({
    input: $(kind + 'Input'),
    box: $(kind + 'Suggestions'),
    request: placesRequest,
    onSelect: (place) => {
      places[kind] = place;
    },
    onInvalidate: () => {
      places[kind] = null;
      quotes = [];
      selectedQuote = null;
    },
  });
}

function rideShell(title, intro) {
  openModal(title, intro);
  modal.classList.add('ride-flow');
  content.innerHTML =
    '<div class="ride-route"><label>Pickup<input id="reviewPickup" readonly></label><label>Destination<input id="reviewDropoff" readonly></label><button type="button" class="edit-route" id="editRoute">Edit route</button></div><div id="rideStage"></div>';
  $('reviewPickup').value = $('pickupInput').value;
  $('reviewDropoff').value = $('dropoffInput').value;
  $('editRoute').addEventListener('click', () => {
    closeModal();
    $('pickupInput').focus();
  });
}
function renderQuotes(loading = false, error = '') {
  rideShell('Choose your ride', 'Mileway rides around Delhi NCR');
  const list = document.createElement('div');
  list.className = 'vehicle-list';
  $('rideStage').append(list);
  mountRideChoices({
    root: list,
    quotes,
    loading,
    onSelect: (quote) => {
      selectedQuote = quote;
      showReview();
    },
  });
  const status = document.createElement('p');
  status.className = error ? 'ride-status error' : 'ride-status';
  status.setAttribute('role', 'status');
  status.textContent = loading
    ? 'Calculating route and fares…'
    : error ||
      (quotes.length
        ? 'Choose a vehicle to review the estimate. Driver arrival time is confirmed after assignment.'
        : 'No priced rides are available for this route.');
  $('rideStage').append(status);
  if (error) {
    const retry = document.createElement('button');
    retry.className = 'button button-dark';
    retry.textContent = 'Retry fare search';
    retry.addEventListener('click', findRide);
    $('rideStage').append(retry);
  }
}
function showReview() {
  rideShell('Review your ride', 'Check your route and estimate before continuing.');
  const stage = $('rideStage');
  const summary = document.createElement('div');
  summary.className = 'ride-review';
  const vehicle = vehicles.find((v) => v.code === selectedQuote.category);
  const img = document.createElement('img');
  img.src = '/vehicles/' + (vehicle?.image || 'mini') + '.png';
  img.alt = '';
  img.width = 90;
  const heading = document.createElement('h3');
  heading.textContent = selectedQuote.name;
  const fare = document.createElement('strong');
  fare.className = 'review-fare';
  fare.textContent = money(selectedQuote.farePaise);
  const note = document.createElement('p');
  note.textContent =
    'Estimated fare. Tolls, parking and taxes are excluded. Your operator confirms applicable extras. Quotes expire after 10 minutes.';
  const map = document.createElement('div');
  const payment = document.createElement('p');
  payment.textContent =
    'Payment: confirm arrangements with the operator. Online payment is not available.';
  const back = document.createElement('button');
  back.className = 'edit-route';
  back.textContent = 'Change vehicle';
  back.addEventListener('click', () => renderQuotes());
  const next = document.createElement('button');
  next.className = 'button button-dark modal-action';
  next.textContent = 'Continue';
  next.addEventListener('click', () => {
    if (selectedQuote.expiresAt && new Date(selectedQuote.expiresAt).getTime() <= Date.now()) {
      findRide();
      return;
    }
    continueBooking();
  });
  const breakdown = document.createElement('dl');
  breakdown.className = 'fare-breakdown';
  for (const [key, label] of [
    ['basePaise', 'Base fare'],
    ['distancePaise', 'Distance'],
    ['timePaise', 'Travel time'],
    ['bookingFeePaise', 'Booking fee'],
    ['minimumAdjustmentPaise', 'Minimum fare adjustment'],
  ]) {
    const amount = selectedQuote.components?.[key];
    if (!Number.isSafeInteger(amount)) continue;
    const term = document.createElement('dt'),
      value = document.createElement('dd');
    term.textContent = label;
    value.textContent = money(amount);
    breakdown.append(term, value);
  }
  const trip = document.createElement('p');
  trip.className = 'quote-validity';
  const tick = () => {
    const left = new Date(selectedQuote.expiresAt).getTime() - Date.now();
    trip.textContent =
      left > 0
        ? 'Estimate valid for ' +
          Math.ceil(left / 1000) +
          ' seconds. Refresh if your route changes.'
        : 'This estimate has expired. Refresh fares before requesting a ride.';
    if (left <= 0) {
      next.textContent = 'Refresh fares';
    }
  };
  if (selectedQuote.expiresAt) {
    tick();
    quoteTimer = setInterval(tick, 1000);
  }
  const route = document.createElement('p');
  route.textContent = routeResult?.distanceM
    ? `${(routeResult.distanceM / 1000).toFixed(1)} km road route. Estimated journey ${Math.ceil(routeResult.durationS / 60)} minutes. This is not driver arrival time.`
    : '';
  summary.append(img, heading, fare, breakdown, route, note, map, payment, trip, back, next);
  stage.append(summary);
  routeMap = mountRouteMap({
    root: map,
    pickup: places.pickup,
    dropoff: places.dropoff,
    encodedPolyline: routeResult?.encodedPolyline,
    key: import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY,
  });
}
function quoteExpired() {
  return (
    !selectedQuote ||
    (selectedQuote.expiresAt && new Date(selectedQuote.expiresAt).getTime() <= Date.now())
  );
}
async function continueBooking() {
  if (quoteExpired()) {
    renderQuotes(false, 'Your estimate expired. Refresh fares to continue.');
    return;
  }
  if (!signedIn) {
    try {
      const me = await request('/me');
      if (!modal.classList.contains('open')) return;
      if (me.user?.role !== 'customer')
        throw new Error('Use a customer account to request a ride.');
      signedIn = true;
    } catch (error) {
      if (!modal.classList.contains('open')) return;
      if (error.status !== 401) {
        failMessage(error);
        return;
      }
      showPhoneStep();
      return;
    }
  }
  showRequestStep();
}
function showPhoneStep() {
  openModal(
    'Sign in to Mileway',
    'Your selected route and estimate stay here while you verify your phone.',
  );
  content.innerHTML =
    '<label class="modal-label" for="phoneInput">Mobile number</label><input class="modal-field" id="phoneInput" type="tel" autocomplete="tel" placeholder="9876543210" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10"><label class="modal-label" for="otpChannel">Send code by</label><select class="modal-field" id="otpChannel"><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option></select><button class="button button-dark modal-action" id="sendCode">Send verification code</button>';
  bindPhoneInput($('phoneInput'), message);
  $('phoneInput').focus();
  $('sendCode').addEventListener('click', async () => {
    const button = $('sendCode');
    if (button.disabled) return;
    let phone;
    try {
      phone = normalizePhone($('phoneInput').value);
    } catch (error) {
      failMessage(error);
      return;
    }
    button.disabled = true;
    const channel = $('otpChannel').value;
    try {
      const challenge = await request('/auth/otp/request', { phone: phone.slice(3), channel });
      otpChallenge = challenge.challengeId;
      if (modal.classList.contains('open')) showOtpStep(phone, channel);
    } catch (error) {
      failMessage(error);
    } finally {
      button.disabled = false;
    }
  });
}
function showOtpStep(phone, channel) {
  openModal(
    'Verify your phone',
    `Enter the six digit code sent by ${channel === 'sms' ? 'SMS' : 'WhatsApp'} to ${phone}.`,
  );
  content.innerHTML =
    '<label class="modal-label" for="otpInput">Verification code</label><input class="modal-field" id="otpInput" inputmode="numeric" autocomplete="one-time-code" maxlength="6"><button class="button button-dark modal-action" id="verifyCode">Verify and continue</button>';
  $('otpInput').focus();
  $('verifyCode').addEventListener('click', async () => {
    const button = $('verifyCode'),
      code = $('otpInput').value.trim();
    if (button.disabled) return;
    if (!/^\d{6}$/.test(code)) {
      failMessage(new Error('Enter the six digit code.'));
      return;
    }
    button.disabled = true;
    try {
      const result = await request('/auth/otp/verify', { challengeId: otpChallenge, code });
      if (result.user?.role !== 'customer')
        throw new Error('Use a customer account to request a ride.');
      signedIn = true;
      if (modal.classList.contains('open')) continueBooking();
    } catch (error) {
      failMessage(error);
    } finally {
      button.disabled = false;
    }
  });
}
function showRequestStep() {
  if (quoteExpired()) {
    renderQuotes(false, 'Your estimate expired during sign-in. Refresh fares to continue.');
    return;
  }
  openModal(
    'Request this ride?',
    'The operator reviews your request and confirms a compatible driver.',
  );
  const details = document.createElement('p');
  details.textContent = places.pickup.address + ' to ' + places.dropoff.address;
  const price = document.createElement('p');
  price.textContent =
    selectedQuote.name +
    ' estimated fare ' +
    money(selectedQuote.farePaise) +
    '. Tolls, parking and taxes are excluded.';
  const button = document.createElement('button');
  button.className = 'button button-dark modal-action';
  button.textContent = 'Request ride';
  button.onclick = async () => {
    if (button.disabled) return;
    if (quoteExpired()) {
      renderQuotes(false, 'Your estimate expired. Refresh fares to continue.');
      return;
    }
    button.disabled = true;
    try {
      const ride = await request('/rides', { quoteId: selectedQuote.quoteId });
      localStorage.setItem('mileway:lastRide', ride.id);
      showConfirmation(ride);
    } catch (error) {
      if (error.status === 401) signedIn = false;
      failMessage(error);
    } finally {
      button.disabled = false;
    }
  };
  content.append(details, price, button);
}
function showConfirmation(ride) {
  clearDraft(sessionStorage);
  openModal(
    'Request received',
    'Your ride is awaiting operator confirmation and driver assignment.',
  );
  const details = document.createElement('p');
  details.textContent = places.pickup.address + ' to ' + places.dropoff.address;
  const reference = document.createElement('p');
  reference.textContent = 'Booking reference: ' + ride.id;
  const counter = document.createElement('p');
  counter.className = 'confirmation-countdown';
  const link = document.createElement('a');
  link.className = 'button button-dark modal-action';
  link.href = '/track/?ride=' + encodeURIComponent(ride.id);
  link.textContent = 'View booking status';
  content.append(details, reference, counter, link);
  const tick = () => {
    const left = Math.max(0, new Date(ride.deadline).getTime() - Date.now());
    counter.textContent = Number.isFinite(left)
      ? Math.floor(left / 60000) +
        ':' +
        String(Math.floor((left % 60000) / 1000)).padStart(2, '0') +
        ' left for operator confirmation'
      : 'Open booking status for the current request window.';
  };
  tick();
  confirmationTimer = setInterval(tick, 1000);
}

async function findRide() {
  const pickupText = $('pickupInput').value.trim(),
    dropText = $('dropoffInput').value.trim();
  if (!pickupText || !dropText) {
    toast('Add both your pickup and drop-off to continue.');
    (!pickupText ? $('pickupInput') : $('dropoffInput')).focus();
    return;
  }
  if (!places.pickup || !places.dropoff) {
    toast('Choose both addresses from the suggestions before checking fares.');
    return;
  }
  const saved = writeDraft(sessionStorage, places);
  if (!window.location.pathname.startsWith('/booking') && saved) {
    window.location.href = '/booking/';
    return;
  }
  quotes = [];
  renderQuotes(true);
  const button = $('findRide');
  button.disabled = true;
  button.querySelector('span:first-child').textContent = 'Finding rides…';
  try {
    const result = await request('/quotes', {
      pickup: {
        lat: places.pickup.lat,
        lng: places.pickup.lng,
        address: places.pickup.address,
        ...(places.pickup.placeId ? { placeId: places.pickup.placeId } : {}),
      },
      dropoff: {
        lat: places.dropoff.lat,
        lng: places.dropoff.lng,
        address: places.dropoff.address,
        ...(places.dropoff.placeId ? { placeId: places.dropoff.placeId } : {}),
      },
    });
    routeResult = result;
    if (!modal.classList.contains('open')) return;
    quotes = result.options || [];
    if (!quotes.length) throw new Error('No rides are available for this route yet.');
    renderQuotes();
  } catch (err) {
    if (!modal.classList.contains('open')) return;
    quotes = [];
    renderQuotes(
      false,
      err.message === 'Pricing not configured'
        ? 'Mileway pricing is not configured yet. The operator needs to add and enable vehicle tariffs.'
        : err.message,
    );
  } finally {
    button.disabled = false;
    button.querySelector('span:first-child').textContent = 'Find my ride';
  }
}
$('findRide').addEventListener('click', findRide);
$('loginNav').addEventListener('click', () => {
  location.href = '/profile/';
});
$('menuToggle').addEventListener('click', () =>
  document.querySelector('.nav-links').classList.toggle('open'),
);
document
  .querySelectorAll('.nav-links a')
  .forEach((a) =>
    a.addEventListener('click', () =>
      document.querySelector('.nav-links').classList.remove('open'),
    ),
  );

import './icons.js';
import { createLocationChoice } from './location-choice.js';
const restoredDraft = window.location.pathname.startsWith('/booking')
  ? readDraft(sessionStorage)
  : null;
if (restoredDraft) {
  places.pickup = restoredDraft.pickup;
  places.dropoff = restoredDraft.dropoff;
  $('pickupInput').value = places.pickup.address;
  $('dropoffInput').value = places.dropoff.address;
}
const locationChoice = createLocationChoice({
  document,
  navigator,
  secure: window.isSecureContext,
  storage: {
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
  },
  pickup: $('pickupInput'),
  onSelect: (point) => {
    pickers.pickup.invalidate();
    places.pickup = point;
    $('pickupInput').value = point.address;
    $('pickupSuggestions').classList.remove('open');
  },
});
const retryLocation = document.createElement('button');
retryLocation.type = 'button';
retryLocation.className = 'pickup-location-action';
retryLocation.textContent = 'Use my location';
retryLocation.addEventListener('click', () => locationChoice.open());
document.querySelector('.location-fields').after(retryLocation);
locationChoice.start();

import './ride-choice.css';

addNotificationSettings(document.querySelector('.footer .section-wrap'));

if (restoredDraft) findRide();
