import { showAdminForm } from './screens/admin-form.js';
import { createApiClient } from './api/client.js';
import { mountCustomerTools, mountRating } from './screens/customer-tools.js';
import { addNotificationSettings } from './pwa.js';
import { createDriverTracking } from './driver-tracking.js';
import { mountRouteMap } from './route-map.js';
import { showPhoneModal } from './phone-modal.js';
const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api/v1';
const apiRequest = createApiClient({ base: apiBase });
const portalRequest = (path, body, method) =>
  apiRequest(path, body, method || (path === '/me' && body !== undefined ? 'PATCH' : undefined));
const root = document.querySelector('#portalRoot');
let driverTracker, trackingSocket, trackingMap, trackingTimer, trackingStaleTimer;
window.addEventListener('pagehide', () => {
  driverTracker?.dispose();
  trackingSocket?.disconnect();
  trackingMap?.dispose();
  clearInterval(trackingTimer);
  clearInterval(trackingStaleTimer);
});
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const statusName = (s) =>
  ({
    pending: 'Awaiting acceptance',
    accepted: 'Finding your driver',
    assigned: 'Driver assigned',
    driver_accepted: 'Driver on the way',
    arrived: 'Driver arrived',
    in_progress: 'Ride in progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    expired: 'Expired',
    rejected: 'Declined',
  })[s] || s;
const rideCard = (ride) =>
  `<article class="portal-ride"><div class="ride-card-top"><span class="status-pill status-${esc(ride.status)}"><i></i>${esc(statusName(ride.status))}</span><span class="ride-price">₹${Math.round(ride.fare_paise / 100).toLocaleString('en-IN')}</span></div><div class="trip-summary"><div class="summary-line"><i></i><b></b><i></i></div><div><strong>${esc(ride.pickup?.address)}</strong><span>Pickup</span><strong>${esc(ride.dropoff?.address)}</strong><span>Drop-off — ${esc(ride.category)}</span></div></div><div class="ride-card-bottom"><span>${ride.driver_name ? `Driver — ${esc(ride.driver_name)}${ride.vehicle_model ? ` — ${esc(ride.vehicle_model)}` : ''}` : ['pending', 'accepted'].includes(ride.status) ? 'Awaiting driver assignment' : 'No assigned driver'}</span><span>${new Date(ride.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></div>${['pending', 'accepted', 'assigned', 'driver_accepted', 'arrived'].includes(ride.status) ? `<button class="portal-inline-action" data-cancel="${esc(ride.id)}">Cancel ride</button>` : ''}<a class="portal-inline-action" href="/track/?ride=${encodeURIComponent(ride.id)}">Ride details</a></article>`;
function shell(active, content) {
  root.innerHTML = `<div class="portal-app"><aside class="portal-side"><a class="brand" href="/"><span class="brand-mark">m.</span><span>mileway<span class="brand-period">.</span></span></a><div class="side-label">CUSTOMER SPACE</div><a class="side-link ${active === 'rides' ? 'active' : ''}" href="/profile/">◷ &nbsp; My rides</a><a class="side-link ${active === 'account' ? 'active' : ''}" href="/profile/#account">◉ &nbsp; Account</a><a class="side-link" href="/profile/#addresses">Saved places</a><a class="side-link" href="/profile/#support">Support</a><div class="side-bottom"><a href="/">← &nbsp; Back to Mileway</a><button id="logoutBtn">Log out</button></div></aside><main class="portal-main"><div class="portal-top"><span>DELHI NCR</span><a href="/" class="portal-book">+ Book a ride</a></div>${content}</main></div>`;
  document.querySelector('#logoutBtn')?.addEventListener('click', async () => {
    try {
      await portalRequest('/auth/logout', {});
      location.href = '/';
    } catch (e) {
      note(e.message);
    }
  });
}
function note(text) {
  let n = document.querySelector('#portalNotice');
  if (!n) {
    n = document.createElement('div');
    n.id = 'portalNotice';
    n.className = 'portal-notice';
    document.body.append(n);
  }
  n.textContent = text;
  n.classList.add('on');
  setTimeout(() => n.classList.remove('on'), 2500);
}
function mountCustomer() {
  const toolView = location.hash.slice(1);
  if (['support', 'addresses'].includes(toolView)) {
    shell(
      toolView,
      '<div class="portal-heading"><h1>' +
        (toolView === 'support' ? 'Support' : 'Saved places') +
        '</h1><p>' +
        (toolView === 'support'
          ? 'Contact the team and follow your requests.'
          : 'Manage addresses saved to your account.') +
        '</p></div><section class="portal-panel" id="customerTools"></section>',
    );
    mountCustomerTools({
      root: document.querySelector('#customerTools'),
      view: toolView,
      request: portalRequest,
      base: apiBase,
      onSignIn: showSignIn,
    });
    return;
  }
  const account = location.hash === '#account';
  shell(
    account ? 'account' : 'rides',
    account
      ? `<div class="portal-heading"><div class="section-kicker"><span>ACCOUNT</span> YOUR DETAILS</div><h1>Account &amp; details</h1><p>Keep your contact details up to date for a smoother ride.</p></div><section class="portal-panel"><h2>Your profile</h2><form id="profileForm" class="portal-form"><label>Name<input id="profileName" maxlength="100" placeholder="Your name"></label><label>Email<input id="profileEmail" type="email" placeholder="you@example.com"></label><button class="button button-dark">Save details <span></span></button></form><div class="portal-help"><strong>Phone number</strong><p>Your verified number is used for ride updates. Contact support if you need to change it.</p></div></section>`
      : `<div class="portal-heading"><div class="section-kicker"><span>YOUR JOURNEYS</span> THE MILEWAY LOG</div><h1>Your rides.</h1><p>Every trip, in one place. Here’s where you’ve been.</p></div><div class="portal-tabs"><button class="portal-tab active">All rides</button><a class="button button-orange" href="/#book">Book a ride <span></span></a></div><section id="ridesList" class="ride-list"><div class="portal-empty">Loading your rides…</div></section>`,
  );
  if (account) {
    portalRequest('/me')
      .then(({ user }) => {
        const form = document.querySelector('#profileForm');
        form.elements.profileName.value = user.name || '';
        form.elements.profileEmail.value = user.email || '';
      })
      .catch(customerError);
    document.querySelector('#profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await portalRequest('/me', {
          name: e.target.elements.profileName.value,
          email: e.target.elements.profileEmail.value || null,
        });
        note('Your details are saved.');
      } catch (err) {
        note(err.message);
      }
    });
  } else
    portalRequest('/rides')
      .then((rides) => {
        const list = document.querySelector('#ridesList');
        list.innerHTML = rides.length
          ? rides.map(rideCard).join('')
          : '<div class="portal-empty"><span class="empty-icon"></span><h2>Your next ride starts here.</h2><p>No rides yet. Pick a destination and we’ll take it from there.</p><a class="button button-dark" href="/#book">Book your first ride <span></span></a></div>';
        list.querySelectorAll('[data-cancel]').forEach((btn) =>
          btn.addEventListener('click', async () => {
            if (!confirm('Cancel this ride request?')) return;
            try {
              await portalRequest(`/rides/${btn.dataset.cancel}/cancel`, {
                reason: 'Customer requested cancellation',
              });
              mountCustomer();
            } catch (err) {
              note(err.message);
            }
          }),
        );
      })
      .catch(customerError);
}
function customerError(error) {
  if (error.status === 401) {
    showSignIn();
    return;
  }
  const host = document.querySelector('#ridesList') || document.querySelector('.portal-panel');
  if (host) {
    host.replaceChildren();
    const text = document.createElement('p');
    text.textContent = error.message;
    const retry = document.createElement('button');
    retry.textContent = 'Retry';
    retry.className = 'button button-dark';
    retry.onclick = mountCustomer;
    host.append(text, retry);
  }
}
function showSignIn() {
  const logout = document.querySelector('#logoutBtn');
  if (logout) logout.hidden = true;
  const list = document.querySelector('#ridesList') || document.querySelector('.portal-panel');
  if (list)
    list.innerHTML = `<div class="portal-empty"><span class="empty-icon">◉</span><h2>Sign in to your account.</h2><p>Use your verified mobile number to manage rides, saved places and support.</p><button class="button button-dark" id="portalLogin">Continue with phone <span></span></button></div>`;
  document.querySelector('#portalLogin')?.addEventListener('click', showPhoneModal);
}
const adminNav = [
  ['Overview', '/admin/', '▦'],
  ['Ride requests', '/admin/?view=rides', '◷'],
  ['Drivers', '/admin/?view=drivers', '◉'],
  ['Vehicles', '/admin/?view=vehicles', '▱'],
  ['Pricing', '/admin/?view=pricing', '₹'],
  ['Customers', '/admin/?view=customers', '♙'],
  ['Support', '/admin/?view=support', '?'],
  ['Audit log', '/admin/?view=audit', '≡'],
];
async function mountAdmin() {
  const view = new URLSearchParams(location.search).get('view') || 'overview';
  root.innerHTML = `<div class="portal-app"><aside class="portal-side"><a class="brand" href="/"><span class="brand-mark">m.</span><span>mileway<span class="brand-period">.</span></span></a><div class="side-label">OPERATIONS</div>${adminNav.map(([name, href, icon]) => `<a class="side-link ${href.includes(view) || (view === 'overview' && href === '/admin/') ? 'active' : ''}" href="${href}">${icon} &nbsp; ${name}</a>`).join('')}<div class="side-bottom"><a href="/">← &nbsp; Customer site</a><button id="adminLogout">Log out</button></div></aside><main class="portal-main"><div class="portal-top"><span>LIVE OPERATIONS — DELHI NCR</span><button class="portal-book" id="refreshAdmin">↻ &nbsp; Refresh</button></div><div class="portal-heading"><div class="section-kicker"><span>OPERATIONS DESK</span> MILEWAY / ${esc(view.toUpperCase())}</div><h1>${view === 'overview' ? 'Good morning.' : { rides: 'Ride requests.', drivers: 'Your drivers.', vehicles: 'Fleet overview.', pricing: 'Fare settings.', support: 'Support desk.' }[view] || 'Operations.'}</h1><p>${view === 'overview' ? 'Here’s how the city is moving today.' : 'Manage Mileway operations for your Delhi NCR service area.'}</p></div><div id="adminContent" class="admin-content"><div class="portal-empty">Loading live operations…</div></div></main></div>`;
  document.querySelector('#refreshAdmin').onclick = mountAdmin;
  document.querySelector('#adminLogout').onclick = async () => {
    try {
      await portalRequest('/auth/logout', {});
      location.href = '/';
    } catch (error) {
      note(error.message);
    }
  };
  try {
    const [analytics, rides, drivers, vehicles, categories, customers, audit] = await Promise.all([
      portalRequest('/admin/analytics'),
      portalRequest('/admin/rides?limit=40'),
      portalRequest('/admin/drivers?limit=100'),
      portalRequest('/admin/vehicles?limit=100'),
      portalRequest('/admin/categories'),
      portalRequest('/admin/customers?limit=100'),
      portalRequest('/admin/audit?limit=100'),
    ]);
    renderAdmin(view, { analytics, rides, drivers, vehicles, categories, customers, audit });
  } catch (err) {
    if (err.status !== 401) {
      const host = document.querySelector('#adminContent');
      host.textContent = err.message;
      const retry = document.createElement('button');
      retry.textContent = 'Retry';
      retry.className = 'button button-dark';
      retry.onclick = mountAdmin;
      host.append(retry);
      return;
    }
    document.querySelector('#adminContent').innerHTML =
      `<div class="portal-empty"><span class="empty-icon">◉</span><h2>Operations login required.</h2><p>${esc(err.message)}. Sign in with a verified admin phone to access the dispatch desk.</p><button class="button button-dark" id="adminLogin">Sign in as admin <span></span></button></div>`;
    document.querySelector('#adminLogin').onclick = showAdminLogin;
  }
}
function renderAdmin(view, data) {
  const host = document.querySelector('#adminContent'),
    counts = Object.fromEntries(data.analytics.counts.map((x) => [x.status, x.count]));
  const rideRows = data.rides
    .map(
      (r) =>
        `<article class="admin-ride"><div><span class="status-pill status-${esc(r.status)}"><i></i>${esc(statusName(r.status))}</span><strong>${esc(r.category)} — ₹${Math.round(r.fare_paise / 100)}</strong><small>${esc(r.pickup?.address)} → ${esc(r.dropoff?.address)}</small></div><div class="admin-ride-actions">${r.status === 'pending' ? `<button data-accept="${esc(r.id)}">Accept</button><button data-reject="${esc(r.id)}">Decline</button>` : ''}${
          r.status === 'accepted'
            ? `<select data-driver="${esc(r.id)}"><option value="">Choose verified driver</option>${data.drivers
                .filter(
                  (d) =>
                    d.verified &&
                    d.available &&
                    data.vehicles.some(
                      (v) =>
                        v.id === d.vehicle_id &&
                        v.active &&
                        data.categories.some(
                          (c) => c.id === v.category_id && c.name === r.category,
                        ),
                    ),
                )
                .map(
                  (d) =>
                    `<option value="${esc(d.user_id)}">${esc(d.name)} — ${esc(d.registration || 'No plate')}</option>`,
                )
                .join('')}</select><button data-assign="${esc(r.id)}">Assign</button>`
            : ''
        }${['pending', 'accepted', 'assigned', 'driver_accepted', 'arrived'].includes(r.status) ? `<button data-admin-cancel="${esc(r.id)}">Cancel</button>` : ''}<span>${r.driver_name ? esc(r.driver_name) : ''}</span></div></article>`,
    )
    .join('');
  if (view === 'overview')
    host.innerHTML = `<div class="metric-grid"><article><span>ACTIVE REQUESTS</span><strong>${(counts.pending || 0) + (counts.accepted || 0)}</strong><small>Waiting for dispatch</small></article><article><span>RIDES IN MOTION</span><strong>${(counts.assigned || 0) + (counts.driver_accepted || 0) + (counts.arrived || 0) + (counts.in_progress || 0)}</strong><small>Assigned or underway</small></article><article><span>COMPLETED RIDES</span><strong>${counts.completed || 0}</strong><small>All time</small></article><article><span>ESTIMATED FARES</span><strong>₹${Math.round(Number(data.analytics.completedEstimatedFarePaise || 0) / 100).toLocaleString('en-IN')}</strong><small>Completed rides, not audited revenue</small></article></div><div class="portal-panel"><div class="panel-heading"><div><h2>Dispatch queue</h2><p>Review requests and assign available drivers.</p></div><a href="/admin/?view=rides">All rides </a></div>${rideRows || '<div class="portal-empty compact">No ride requests yet.</div>'}</div>`;
  else if (view === 'rides')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Ride requests</h2><p>${data.rides.length} recent rides — requests expire after 30 minutes if not accepted.</p></div></div>${rideRows || '<div class="portal-empty compact">No rides found.</div>'}</div>`;
  else if (view === 'drivers')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Driver roster</h2><p>Verified and available drivers can be assigned to accepted rides.</p></div><button id="newDriver" class="portal-book">+ Add driver</button></div><div class="table-scroll"><table class="portal-table"><thead><tr><th>DRIVER</th><th>PHONE</th><th>VEHICLE</th><th>AVAILABILITY</th><th>VERIFIED</th></tr></thead><tbody>${data.drivers.map((d) => `<tr><td>${esc(d.name)}</td><td>${esc(d.phone)}</td><td>${esc(d.registration || '—')}</td><td>${d.available ? 'Available' : 'Offline'}</td><td>${d.verified ? 'Verified' : 'Pending'} <button type="button" data-driver-edit="${esc(d.user_id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="5">No drivers yet.</td></tr>'}</tbody></table></div></div>`;
  else if (view === 'vehicles')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Vehicle fleet</h2><p>Vehicle categories keep assignments compatible.</p></div><button id="newVehicle" class="portal-book">+ Add vehicle</button></div><div class="table-scroll"><table class="portal-table"><thead><tr><th>REGISTRATION</th><th>MODEL</th><th>CATEGORY</th><th>ACTIVE</th></tr></thead><tbody>${data.vehicles.map((v) => `<tr><td>${esc(v.registration)}</td><td>${esc(v.model)}</td><td>${esc(data.categories.find((c) => c.id === v.category_id)?.name || '—')}</td><td>${v.active ? 'Active' : 'Inactive'} <button type="button" data-vehicle-toggle="${esc(v.id)}">${v.active ? 'Deactivate' : 'Activate'}</button></td></tr>`).join('') || '<tr><td colspan="4">No vehicles yet.</td></tr>'}</tbody></table></div></div>`;
  else if (view === 'pricing')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Fare configuration</h2><p>Set prices in rupees. Fare rules apply on new quotes only.</p></div></div><div class="fare-grid">${data.categories.map((c) => `<form class="fare-card" data-cat="${esc(c.id)}"><h3>${esc(c.name)}</h3><label>Base fare <input name="base" type="number" min="0" step="0.01" value="${(c.base_paise || 0) / 100}"></label><label>Per kilometre <input name="km" type="number" min="0" step="0.01" value="${(c.per_km_paise || 0) / 100}"></label><label>Per minute <input name="minute" type="number" min="0" step="0.01" value="${(c.per_minute_paise || 0) / 100}"></label><label>Minimum fare <input name="minimum" type="number" min="0" step="0.01" value="${(c.minimum_paise || 0) / 100}"></label><label>Booking fee <input name="fee" type="number" min="0" step="0.01" value="${(c.booking_fee_paise || 0) / 100}"></label><label class="check-label"><input name="enabled" type="checkbox" ${c.tariff_enabled ? 'checked' : ''}> Available for booking</label><button class="button button-dark">Save ${esc(c.name)} <span></span></button></form>`).join('')}</div><p class="panel-note">Configure approved tariffs before enabling a category. No default market prices are added.</p></div>`;
  else if (view === 'support')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Support requests</h2><p>Customer messages and resolution status.</p></div></div><div id="supportList" class="portal-empty compact">Loading support…</div></div>`;
  else if (view === 'customers')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Customer accounts</h2><p>Customer contact details for ride support.</p></div></div><div class="table-scroll"><table class="portal-table"><thead><tr><th>CUSTOMER</th><th>PHONE</th><th>EMAIL</th><th>JOINED</th></tr></thead><tbody>${data.customers.map((c) => `<tr><td>${esc(c.name || 'Mileway rider')}</td><td>${esc(c.phone)}</td><td>${esc(c.email || '—')}</td><td>${new Date(c.created_at).toLocaleDateString('en-IN')}</td></tr>`).join('') || '<tr><td colspan="4">No customer accounts.</td></tr>'}</tbody></table></div></div>`;
  else if (view === 'audit')
    host.innerHTML = `<div class="portal-panel"><div class="panel-heading"><div><h2>Admin activity</h2><p>Recent operational changes recorded by the service.</p></div></div><div class="table-scroll"><table class="portal-table"><thead><tr><th>TIME</th><th>ADMIN ID</th><th>ACTION</th><th>TARGET</th></tr></thead><tbody>${data.audit.map((a) => `<tr><td>${new Date(a.created_at).toLocaleString('en-IN')}</td><td>${esc(a.actor_id || '—')}</td><td>${esc(a.action)}</td><td>${esc(a.target_id || '—')}</td></tr>`).join('') || '<tr><td colspan="4">No activity recorded.</td></tr>'}</tbody></table></div></div>`;
  else host.innerHTML = '<div class="portal-panel">This operations view is not available.</div>';
  host
    .querySelectorAll('[data-accept]')
    .forEach(
      (b) => (b.onclick = () => mutate(`/admin/rides/${b.dataset.accept}/accept`, {}, mountAdmin)),
    );
  host
    .querySelectorAll('[data-reject]')
    .forEach(
      (b) =>
        (b.onclick = () =>
          mutate(
            `/admin/rides/${b.dataset.reject}/reject`,
            { reason: 'Admin declined request' },
            mountAdmin,
          )),
    );
  host.querySelectorAll('[data-assign]').forEach(
    (b) =>
      (b.onclick = () => {
        const driverId = host.querySelector(`[data-driver="${b.dataset.assign}"]`).value;
        if (!driverId) return note('Choose an available driver first.');
        mutate(`/admin/rides/${b.dataset.assign}/assign`, { driverId }, mountAdmin);
      }),
  );
  host.querySelectorAll('[data-admin-cancel]').forEach(
    (button) =>
      (button.onclick = () => {
        if (confirm('Cancel this ride request?'))
          mutate(
            '/admin/rides/' + button.dataset.adminCancel + '/cancel',
            { reason: 'Operator requested cancellation' },
            mountAdmin,
          );
      }),
  );
  host.querySelectorAll('.fare-card').forEach(
    (f) =>
      (f.onsubmit = (e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(f));
        const amount = (k) => Math.round(Number(v[k]) * 100);
        mutate(
          `/admin/tariffs/${f.dataset.cat}`,
          {
            basePaise: amount('base'),
            perKmPaise: amount('km'),
            perMinutePaise: amount('minute'),
            minimumPaise: amount('minimum'),
            bookingFeePaise: amount('fee'),
            enabled: v.enabled === 'on',
          },
          mountAdmin,
          'PUT',
        );
      }),
  );
  host.querySelectorAll('[data-vehicle-toggle]').forEach(
    (button) =>
      (button.onclick = () => {
        const vehicle = data.vehicles.find((v) => v.id === button.dataset.vehicleToggle);
        mutate('/admin/vehicles/' + vehicle.id, { active: !vehicle.active }, mountAdmin, 'PATCH');
      }),
  );
  host.querySelectorAll('[data-driver-edit]').forEach(
    (button) =>
      (button.onclick = () => {
        const driver = data.drivers.find((d) => d.user_id === button.dataset.driverEdit);
        showAdminForm(
          'Edit driver verification and vehicle',
          [
            [
              'vehicleId',
              'Vehicle',
              'select',
              data.vehicles
                .filter((v) => v.active)
                .map((v) => [v.id, v.registration + ' — ' + v.model]),
            ],
            ['verified', 'Driver verified', 'check'],
          ],
          (values) =>
            mutate(
              '/admin/drivers/' + driver.user_id,
              { vehicleId: values.vehicleId, verified: values.verified === true },
              mountAdmin,
              'PATCH',
            ),
          { vehicleId: driver.vehicle_id, verified: driver.verified },
        );
      }),
  );
  host.querySelector('#newVehicle')?.addEventListener('click', () =>
    showAdminForm(
      'Add vehicle',
      [
        ['categoryId', 'Vehicle category', 'select', data.categories.map((c) => [c.id, c.name])],
        ['registration', 'Registration plate', 'text'],
        ['model', 'Vehicle model', 'text'],
      ],
      (values) => mutate('/admin/vehicles', values, mountAdmin),
    ),
  );
  host.querySelector('#newDriver')?.addEventListener('click', () =>
    showAdminForm(
      'Add driver',
      [
        ['phone', 'Mobile number (10 digits)', 'tel'],
        ['name', 'Driver name', 'text'],
        [
          'vehicleId',
          'Vehicle',
          'select',
          data.vehicles
            .filter((v) => v.active)
            .map((v) => [v.id, `${v.registration} — ${v.model}`]),
        ],
        ['verified', 'Mark verified', 'check'],
      ],
      (values) =>
        mutate('/admin/drivers', { ...values, verified: values.verified === true }, mountAdmin),
    ),
  );
  if (view === 'support')
    portalRequest('/admin/support')
      .then((items) => {
        const el = document.querySelector('#supportList');
        el.className = '';
        el.innerHTML =
          items
            .map(
              (i) =>
                `<article class="admin-ride"><div><strong>${esc(i.subject)}</strong><small>${esc(i.message)}</small></div>${i.status === 'open' ? `<button data-resolve="${esc(i.id)}">Resolve</button>` : '<span>Resolved</span>'}</article>`,
            )
            .join('') || 'No requests.';
        el.querySelectorAll('[data-resolve]').forEach(
          (b) =>
            (b.onclick = () =>
              mutate(`/admin/support/${b.dataset.resolve}/resolve`, {}, mountAdmin)),
        );
      })
      .catch((err) => note(err.message));
}
async function mutate(path, body, done, method = 'POST') {
  try {
    const res = await fetch(apiBase + path, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    note('Saved.');
    done();
    return true;
  } catch (err) {
    note(err.message);
    return false;
  }
}
function showAdminLogin() {
  showPhoneModal();
}

async function mountDriver() {
  driverTracker?.dispose();
  driverTracker = null;
  root.innerHTML = `<div class="portal-app"><aside class="portal-side"><a class="brand" href="/"><span class="brand-mark">m.</span><span>mileway<span class="brand-period">.</span></span></a><div class="side-label">DRIVER SPACE</div><a class="side-link active" href="/driver/">◷ &nbsp; My work</a><a class="side-link" href="/">◉ &nbsp; Mileway home</a><div class="side-bottom"><button id="logoutBtn">Log out</button></div></aside><main class="portal-main"><div class="portal-top"><span>DRIVER PORTAL — DELHI NCR</span><button class="portal-book" id="refreshDriver">↻ &nbsp; Refresh</button></div><div class="portal-heading"><div class="section-kicker"><span>YOUR MILEWAY SHIFT</span> DRIVER SPACE</div><h1>Ready when you are.</h1><p>Keep your availability current and your assigned trips close.</p></div><div id="driverContent" class="admin-content"><div class="portal-empty">Loading your driver profile…</div></div></main></div>`;
  document.querySelector('#logoutBtn').onclick = async () => {
    try {
      await portalRequest('/auth/logout', {});
      location.href = '/';
    } catch (e) {
      note(e.message);
    }
  };
  document.querySelector('#refreshDriver').onclick = mountDriver;
  try {
    const [me, rides, profile] = await Promise.all([
      portalRequest('/me'),
      portalRequest('/driver/rides'),
      portalRequest('/driver/profile'),
    ]);
    me.user.available = profile.available;
    if (me.user.role !== 'driver') throw new Error('This account is not registered as a driver.');
    const current = rides.find((r) =>
      ['assigned', 'driver_accepted', 'arrived', 'in_progress'].includes(r.status),
    );
    document.querySelector('#driverContent').innerHTML =
      `<div class="driver-shift"><div><span class="side-label">SHIFT AVAILABILITY</span><h2>${me.user.name ? `Good to see you, ${esc(me.user.name)}.` : 'Welcome to your shift.'}</h2><p>Go available to receive ride assignments.</p></div><label class="availability-switch"><input id="availability" type="checkbox"><span></span> Available for trips</label></div>${current ? `<div class="portal-panel"><div class="panel-heading"><div><h2>Current ride</h2><p>Follow each step as your trip progresses.</p></div><span class="status-pill status-${esc(current.status)}"><i></i>${esc(statusName(current.status))}</span></div>${rideCard(current)}<div class="driver-actions">${current.status === 'assigned' ? `<button data-step="accept">Accept assignment</button><button class="quiet" data-step="reject">Decline</button>` : ''}${current.status === 'driver_accepted' ? '<button data-step="arrive">I’ve arrived</button>' : ''}${current.status === 'arrived' ? '<button data-step="start">Start ride</button>' : ''}${['assigned', 'driver_accepted', 'arrived', 'in_progress'].includes(current.status) ? '<button id="shareLocation" class="quiet">Start location sharing</button>' : ''}${current.status === 'in_progress' ? '<button data-step="complete">Complete ride</button>' : ''}<a href="/track/?ride=${encodeURIComponent(current.id)}">Customer tracking view </a></div></div>` : '<div class="portal-empty"><span class="empty-icon"></span><h2>No active assignment.</h2><p>Stay available and check back here for your next trip.</p></div>'}<div class="portal-panel"><div class="panel-heading"><div><h2>Recent trips</h2><p>Your latest assigned rides.</p></div></div>${rides.slice(0, 10).map(rideCard).join('') || '<div class="portal-empty compact">Your completed trips will appear here.</div>'}</div>`;
    const toggle = document.querySelector('#availability');
    toggle.checked = !!me.user.available;
    toggle.onchange = async () => {
      try {
        await fetch(apiBase + '/driver/availability', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
          body: JSON.stringify({ available: toggle.checked }),
        }).then(async (r) => {
          if (!r.ok) throw new Error((await r.json()).error);
        });
        note(toggle.checked ? 'You’re available for trips.' : 'You’re now offline.');
      } catch (e) {
        toggle.checked = !toggle.checked;
        note(e.message);
      }
    };
    document
      .querySelectorAll('[data-step]')
      .forEach(
        (b) =>
          (b.onclick = () =>
            mutate(`/driver/rides/${current.id}/${b.dataset.step}`, {}, mountDriver)),
      );
    const shareButton = document.querySelector('#shareLocation');
    if (shareButton) {
      const status = document.createElement('p');
      status.className = 'driver-location-status';
      status.setAttribute('role', 'status');
      status.textContent =
        'Location sharing is off. During a trip, keep this driver page open and visible. Background tracking is not guaranteed.';
      shareButton.parentElement.after(status);
      let sharing = false;
      driverTracker = createDriverTracking({
        navigator,
        document,
        send: async (payload) => {
          const response = await fetch(apiBase + `/driver/rides/${current.id}/location`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) {
            const error = new Error('Location update rejected');
            error.status = response.status;
            throw error;
          }
        },
        onStatus: (text, active) => {
          sharing = active;
          status.textContent = text;
          shareButton.textContent = active ? 'Stop location sharing' : 'Start location sharing';
        },
      });
      shareButton.onclick = () => {
        if (sharing) driverTracker.stop();
        else driverTracker.start();
      };
    }
  } catch (err) {
    if (err.status !== 401) {
      const host = document.querySelector('#driverContent');
      host.textContent = err.message;
      const retry = document.createElement('button');
      retry.textContent = 'Retry';
      retry.className = 'button button-dark';
      retry.onclick = mountDriver;
      host.append(retry);
      return;
    }
    document.querySelector('#driverContent').innerHTML =
      `<div class="portal-empty"><span class="empty-icon">◉</span><h2>Driver sign-in required.</h2><p>${esc(err.message)}. Driver accounts must be created and verified by Mileway operations first.</p><button class="button button-dark" id="driverLogin">Continue with phone <span></span></button></div>`;
    document.querySelector('#driverLogin').onclick = showPhoneModal;
  }
}
async function mountTracking() {
  trackingSocket?.disconnect();
  trackingMap?.dispose();
  clearInterval(trackingTimer);
  clearInterval(trackingStaleTimer);
  const id = new URLSearchParams(location.search).get('ride');
  shell(
    'rides',
    `<div class="portal-heading"><div class="section-kicker"><span>LIVE RIDE</span> YOUR JOURNEY, IN VIEW</div><h1>Ride updates.</h1><p>Only observed driver locations are shown. A missing location means the driver hasn’t shared a recent update.</p></div><div id="trackingContent" class="portal-panel">${id ? 'Connecting to your ride…' : 'No ride reference was provided.'}</div>`,
  );
  if (!id) return;
  try {
    const ride = await portalRequest(`/rides/${id}`);
    const events = await portalRequest(`/rides/${id}/events`);
    const loc = await portalRequest(`/rides/${id}/location`);
    const host = document.querySelector('#trackingContent');
    host.innerHTML = `<div class="panel-heading"><div><h2>${esc(ride.category)} — <span id="rideStatusText">${esc(statusName(ride.status))}</span></h2><p>Request window ends ${new Date(ride.deadline).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p></div><span id="rideStatusPill" class="status-pill status-${esc(ride.status)}"><i></i>${esc(statusName(ride.status))}</span></div>${rideCard(ride)}<div class="location-box" id="locationBox"><span id="locationDetail">${loc.location ? `<span class="live-dot"></span> Driver location updated ${new Date(loc.location.recordedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}<span class="coords">${loc.location.lat.toFixed(5)}, ${loc.location.lng.toFixed(5)}</span>` : '<span class="quiet-dot"></span> No recent driver location available'}</span><span id="countdown" class="countdown"></span></div><div class="route-preview"><span>ROUTE PREVIEW</span><strong>${esc(ride.pickup?.address)} → ${esc(ride.dropoff?.address)}</strong>  <small>Interactive map display requires a separate browser-restricted Google Maps JavaScript API key. Location updates show only when a driver shares a recent position.</small></div><div class="timeline">${events.map((e) => `<div><i></i><span>${esc(statusName(e.action))}<small>${new Date(e.created_at).toLocaleString('en-IN')}</small></span></div>`).join('')}</div>`;
    if (['pending', 'accepted'].includes(ride.status)) {
      const tick = () => {
        const left = Math.max(0, new Date(ride.deadline).getTime() - Date.now());
        const mins = Math.floor(left / 60000),
          secs = Math.floor((left % 60000) / 1000);
        const c = document.querySelector('#countdown');
        if (c)
          c.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left in the request window`;
      };
      tick();
      trackingTimer = setInterval(tick, 1000);
    }
    const socketUrl = import.meta.env.VITE_API_URL
      ? new URL(import.meta.env.VITE_API_URL).origin
      : location.origin;
    const { io } = await import('socket.io-client');
    const socket = (trackingSocket = io(socketUrl, {
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 6,
    }));
    if (ride.status === 'completed') {
      const me = await portalRequest('/me');
      if (me.user.role === 'customer')
        mountRating({ root: host, rideId: id, request: portalRequest });
    }
    const preview = host.querySelector('.route-preview');
    preview.replaceChildren();
    trackingMap = mountRouteMap({
      root: preview,
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      encodedPolyline: ride.encoded_polyline,
      key: import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY,
    });
    let latest = loc.location,
      connected = false;
    const renderLocation = () => {
      const box = document.querySelector('#locationDetail');
      if (!box) return;
      const fresh = latest && Date.now() - Date.parse(latest.recordedAt) < 30000;
      box.textContent = !connected
        ? 'Live connection unavailable. Reconnecting…'
        : fresh
          ? 'Driver location updated ' + new Date(latest.recordedAt).toLocaleTimeString('en-IN')
          : 'Driver location is stale or unavailable. Ask the driver to keep the page open and sharing.';
      trackingMap?.updateDriver(connected && fresh ? latest : null);
    };
    trackingMap.ready.then(renderLocation);
    trackingStaleTimer = setInterval(renderLocation, 1000);
    const apply = (update) => {
      latest = update.location;
      renderLocation();
      const text = document.querySelector('#rideStatusText'),
        pill = document.querySelector('#rideStatusPill');
      if (text) text.textContent = statusName(update.status);
      if (pill) {
        pill.textContent = statusName(update.status);
        pill.className = 'status-pill status-' + update.status;
      }
    };
    socket.on('connect', () => {
      connected = true;
      socket.emit('watch_ride', { rideId: id }, (result) => {
        if (!result?.ok) {
          connected = false;
          renderLocation();
          note('Live updates are unavailable for this ride.');
        } else apply(result);
      });
    });
    socket.on('disconnect', () => {
      connected = false;
      renderLocation();
    });
    socket.on('connect_error', () => {
      connected = false;
      renderLocation();
    });
    socket.on('ride_update', apply);
    socket.on('watch_error', () => {
      connected = false;
      latest = null;
      renderLocation();
      note('Live updates paused. Refresh to check access.');
    });
  } catch (err) {
    const host = document.querySelector('#trackingContent');
    host.textContent = err.message;
    const button = document.createElement('button');
    button.className = 'button button-dark';
    button.textContent = err.status === 401 ? 'Sign in to view ride' : 'Retry';
    button.onclick = err.status === 401 ? showPhoneModal : mountTracking;
    host.append(button);
  }
}
if (location.pathname.startsWith('/admin')) mountAdmin();
else if (location.pathname.startsWith('/driver')) mountDriver();
else if (location.pathname.startsWith('/track')) mountTracking();
else mountCustomer();

window.addEventListener('hashchange', () => {
  if (location.pathname.startsWith('/profile')) mountCustomer();
});

import { portalIcons } from './icons.js';
const iconRoot = document.querySelector('#portalRoot');
let scheduled = false;
const updatePortalIcons = () => {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    observer.disconnect();
    portalIcons();
    observer.observe(iconRoot, { childList: true, subtree: true });
    scheduled = false;
  });
};
const observer = new MutationObserver(updatePortalIcons);
observer.observe(iconRoot, { childList: true, subtree: true });
portalIcons();

addNotificationSettings(document.body);
