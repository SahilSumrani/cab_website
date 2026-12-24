'use client';
import { useEffect, useRef, useState } from 'react';
import { MapPin, LocateFixed } from 'lucide-react';
import { api, errorText } from '../api';
import type { Place, Prediction } from '../types';
export function PlaceInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
}) {
  const [query, setQuery] = useState(value?.address ?? ''),
    [items, setItems] = useState<Prediction[]>([]),
    [status, setStatus] = useState(''),
    [focused, setFocused] = useState(false),
    [active, setActive] = useState(-1);
  const token = useRef<string | null>(null),
    generation = useRef(0),
    selectedText = useRef(value?.address ?? '');
  useEffect(() => {
    if (value) {
      selectedText.current = value.address;
      setQuery(value.address);
      setItems([]);
    }
  }, [value]);
  useEffect(() => {
    if (query === selectedText.current || query.trim().length < 2) {
      setItems([]);
      return;
    }
    const version = ++generation.current,
      abort = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('Searching addresses…');
      try {
        token.current ??= crypto.randomUUID();
        const result = await api<Prediction[]>(
          '/places/autocomplete',
          { input: query.trim(), sessionToken: token.current },
          'POST',
          abort.signal,
        );
        if (version !== generation.current) return;
        setItems(result);
        setActive(-1);
        setStatus(
          result.length
            ? 'Choose an address from the suggestions.'
            : 'No matching addresses. Try a terminal, locality or landmark.',
        );
      } catch (e) {
        if (!abort.signal.aborted) setStatus(errorText(e));
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query]);
  async function choose(item: Prediction) {
    const version = ++generation.current;
    setItems([]);
    setQuery(item.text);
    selectedText.current = item.text;
    setStatus('Checking service area…');
    try {
      const place = await api<Place>('/places/details', {
        placeId: item.placeId,
        sessionToken: token.current,
      });
      if (version !== generation.current) return;
      if (!place.serviceable) throw new Error('This address is outside the enabled service area.');
      selectedText.current = place.address;
      setQuery(place.address);
      onChange(place);
      setStatus('Address selected.');
    } catch (e) {
      selectedText.current = '';
      onChange(null);
      setStatus(errorText(e));
    } finally {
      token.current = null;
    }
  }
  const listId = 'places-' + label.toLowerCase().replaceAll(' ', '-');
  return (
    <label className="place-field">
      {label}
      <div className="input-icon">
        <MapPin size={24} />
        <input
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={focused && items.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
          autoComplete="off"
          placeholder={
            label === 'Pickup' ? 'Where should we pick you up?' : 'Where are you headed?'
          }
          value={query}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            generation.current++;
            selectedText.current = '';
            setQuery(e.target.value);
            onChange(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setItems([]);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(items.length - 1, i + 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            }
            if (e.key === 'Enter' && items[active]) {
              e.preventDefault();
              void choose(items[active]);
            }
          }}
        />
      </div>
      <span className="field-status" role="status">
        {status}
      </span>
      {focused && items.length > 0 && (
        <ul id={listId} role="listbox" className="place-list">
          {items.map((item, index) => (
            <li
              role="option"
              id={listId + '-' + index}
              aria-selected={active === index}
              key={item.placeId}
              onPointerDown={(e) => e.preventDefault()}
            >
              <button type="button" onClick={() => void choose(item)}>
                {item.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}
export function LocationChoice({ onSelect }: { onSelect: (place: Place) => void }) {
  const [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  const started = useRef(false),
    pending = useRef(false),
    active = useRef(true),
    select = useRef(onSelect);
  select.current = onSelect;
  async function locate() {
    if (pending.current) return;
    if (!window.isSecureContext || !navigator.geolocation) {
      setStatus('Browser location is unavailable. Enter pickup manually.');
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const permission = await navigator.permissions?.query({ name: 'geolocation' });
      if (!active.current) return;
      if (permission?.state === 'denied') {
        setStatus('Location is blocked in browser settings. Enter pickup manually.');
        pending.current = false;
        setBusy(false);
        return;
      }
    } catch {}
    if (!active.current) return;
    setStatus('Finding your pickup…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        pending.current = false;
        if (!active.current) return;
        setBusy(false);
        if (position.coords.accuracy > 100) {
          setStatus('Your position is too approximate. Enter a pickup address manually.');
          return;
        }
        select.current({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          address: 'Current location',
        });
        setStatus('Current location selected. You can change pickup manually.');
      },
      (error) => {
        pending.current = false;
        if (!active.current) return;
        setBusy(false);
        setStatus(
          error.code === 1
            ? 'Location permission was denied. Enter pickup manually.'
            : 'GPS could not provide a position. Try again or enter pickup manually.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 1000 },
    );
  }
  useEffect(() => {
    active.current = true;
    if (!started.current) {
      started.current = true;
      let request = true;
      try {
        request = !sessionStorage.getItem('mileway:native-location-attempt');
        sessionStorage.setItem('mileway:native-location-attempt', '1');
      } catch {}
      if (request) void locate();
    }
    return () => {
      active.current = false;
    };
  }, []);
  return (
    <div>
      <button
        className="location-action"
        type="button"
        disabled={busy}
        onClick={() => void locate()}
      >
        <LocateFixed size={22} />
        {busy ? 'Finding your pickup…' : 'Use my location'}
      </button>
      <span className="field-status" role="status">
        {status}
      </span>
    </div>
  );
}
