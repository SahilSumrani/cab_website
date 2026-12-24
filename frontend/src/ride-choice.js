export const vehicles = [
  { code: 'auto', name: 'Auto', image: 'auto', description: 'Auto-rickshaw', supported: false },
  { code: 'hatchback', name: 'Hatchback', image: 'mini', description: 'Compact cab' },
  { code: 'bike', name: 'Bike', image: 'bike', description: 'Motorcycle ride', supported: false },
  { code: 'sedan', name: 'Sedan', image: 'prime', description: 'Sedan cab' },
  { code: 'suv', name: 'SUV', image: 'suv', description: 'Larger cab' },
];
export const money = (paise) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export function mountRideChoices({ root, quotes = [], loading = false, onSelect }) {
  const doc = root.ownerDocument;
  root.replaceChildren();
  for (const vehicle of vehicles) {
    const quote = quotes.find((q) => q.category === vehicle.code);
    const row = doc.createElement('button');
    row.type = 'button';
    row.className = 'vehicle-row';
    row.disabled = loading || !quote || vehicle.supported === false;
    const img = doc.createElement('img');
    img.src = `/vehicles/${vehicle.image}.png`;
    img.alt = '';
    img.width = 76;
    img.height = 56;
    const copy = doc.createElement('span');
    copy.className = 'vehicle-copy';
    const title = doc.createElement('strong');
    title.textContent = vehicle.name;
    const description = doc.createElement('span');
    description.textContent =
      vehicle.supported === false
        ? 'Not offered on Mileway yet'
        : quote
          ? `${quote.seats} seats. Subject to operator confirmation`
          : loading
            ? vehicle.description
            : 'Pricing unavailable for this route';
    copy.append(title, description);
    const price = doc.createElement('span');
    price.className = 'vehicle-price';
    if (loading && vehicle.supported !== false) {
      price.classList.add('fare-skeleton');
      price.setAttribute('aria-label', 'Loading fare');
    } else
      price.textContent =
        quote && vehicle.supported !== false ? money(quote.farePaise) : 'Unavailable';
    row.append(img, copy, price);
    if (!row.disabled) row.addEventListener('click', () => onSelect(quote));
    root.append(row);
  }
  root.setAttribute('aria-busy', String(loading));
}
