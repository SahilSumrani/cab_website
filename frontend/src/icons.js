import {
  createIcons,
  Car,
  MapPin,
  Clock,
  Menu,
  ShieldCheck,
  Navigation,
  LocateFixed,
  LayoutDashboard,
  Users,
  IndianRupee,
  Headphones,
  ClipboardList,
  UserRound,
  LogOut,
  Plus,
} from 'lucide';
const icons = {
  Car,
  MapPin,
  Clock,
  Menu,
  ShieldCheck,
  Navigation,
  LocateFixed,
  LayoutDashboard,
  Users,
  IndianRupee,
  Headphones,
  ClipboardList,
  UserRound,
  LogOut,
  Plus,
};
export function refreshIcons() {
  createIcons({
    icons,
    attrs: { 'stroke-width': 1.8, width: 26, height: 26, 'aria-hidden': 'true' },
  });
}
function icon(el, name) {
  el.textContent = '';
  const i = document.createElement('i');
  i.dataset.lucide = name;
  el.append(i);
}
for (const [selector, name] of [
  ['.location-pin', 'map-pin'],
  ['.menu-toggle', 'menu'],
])
  document.querySelectorAll(selector).forEach((el) => icon(el, name));
export function portalIcons() {
  document.querySelectorAll('.side-link:not([data-icons-ready])').forEach((el) => {
    el.dataset.iconsReady = 'true';
    const text = el.textContent
      .trim()
      .replace(/^[^\p{L}]+/u, '')
      .trim();
    el.textContent = text;
    let name = /saved|places/i.test(text)
      ? 'map-pin'
      : /driver|customer/i.test(text)
        ? 'users'
        : /vehicle|fleet/i.test(text)
          ? 'car'
          : /pricing/i.test(text)
            ? 'indian-rupee'
            : /support|help/i.test(text)
              ? 'headphones'
              : /account/i.test(text)
                ? 'user-round'
                : /audit/i.test(text)
                  ? 'clipboard-list'
                  : /overview/i.test(text)
                    ? 'layout-dashboard'
                    : 'clock';
    const i = document.createElement('i');
    i.dataset.lucide = name;
    el.prepend(i);
  });
  document.querySelectorAll('.empty-icon:not([data-icons-ready])').forEach((el) => {
    el.dataset.iconsReady = 'true';
    icon(el, 'user-round');
  });
  refreshIcons();
}
refreshIcons();
