'use client';
import { useEffect, useRef, useState } from 'react';
import { errorText } from '../api';
import type { Place, DriverLocation } from '../types';
let mapsPromise: Promise<void> | null = null;
function loadGoogleMaps(key: string) {
  if (window.google?.maps) return Promise.resolve();
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(
      () => reject(new Error('Map loading timed out. Your addresses remain available.')),
      12000,
    );
    script.src =
      'https://maps.googleapis.com/maps/api/js?' +
      new URLSearchParams({
        key,
        libraries: 'geometry',
        loading: 'async',
        callback: 'milewayNextMapsReady',
        v: 'quarterly',
      });
    script.async = true;
    Object.assign(window, {
      milewayNextMapsReady: () => {
        clearTimeout(timer);
        resolve();
      },
    });
    script.onerror = () => {
      clearTimeout(timer);
      mapsPromise = null;
      reject(new Error('Map could not load. Please retry later.'));
    };
    document.head.append(script);
  });
  return mapsPromise;
}
export function RouteMap({
  pickup,
  dropoff,
  polyline,
  driver,
  onPin,
}: {
  pickup: Place;
  dropoff: Place;
  polyline?: string;
  driver?: DriverLocation | null;
  onPin?: (point: { lat: number; lng: number }) => void;
}) {
  const element = useRef<HTMLDivElement>(null),
    map = useRef<google.maps.Map | null>(null),
    marker = useRef<google.maps.Circle | null>(null),
    pin = useRef(onPin),
    [error, setError] = useState('');
  pin.current = onPin;
  useEffect(() => {
    let disposed = false;
    let click: google.maps.MapsEventListener | undefined;
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
    if (!key) {
      setError(
        'Map display is not configured. Review the addresses below, or use address search to adjust pickup.',
      );
      return;
    }
    void loadGoogleMaps(key)
      .then(() => {
        if (disposed || !element.current) return;
        const current = new google.maps.Map(element.current, {
          center: pickup,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        map.current = current;
        const bounds = new google.maps.LatLngBounds();
        for (const [point, color] of [
          [pickup, '#146c55'],
          [dropoff, '#142a27'],
        ] as const) {
          bounds.extend(point);
          new google.maps.Circle({
            map: current,
            center: point,
            radius: 45,
            strokeWeight: 3,
            strokeColor: '#fff',
            fillColor: color,
            fillOpacity: 1,
          });
        }
        if (polyline) {
          const path = google.maps.geometry.encoding.decodePath(polyline);
          new google.maps.Polyline({
            map: current,
            path,
            strokeColor: '#146c55',
            strokeWeight: 5,
          });
          path.forEach((point) => bounds.extend(point));
        }
        current.fitBounds(bounds, 40);
        if (pin.current)
          click = current.addListener('click', (event: google.maps.MapMouseEvent) => {
            if (event.latLng) pin.current?.(event.latLng.toJSON());
          });
      })
      .catch((e) => {
        if (!disposed) setError(errorText(e));
      });
    return () => {
      disposed = true;
      click?.remove();
      marker.current?.setMap(null);
      marker.current = null;
      map.current = null;
    };
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng, polyline]);
  useEffect(() => {
    if (!map.current) return;
    if (!driver) {
      marker.current?.setMap(null);
      marker.current = null;
      return;
    }
    if (!marker.current)
      marker.current = new google.maps.Circle({
        map: map.current,
        center: driver,
        radius: 35,
        strokeColor: '#fff',
        strokeWeight: 3,
        fillColor: '#2364c4',
        fillOpacity: 1,
      });
    else marker.current.setCenter(driver);
  }, [driver]);
  return error ? (
    <p className="map-fallback" role="status">
      {error}
    </p>
  ) : (
    <div
      ref={element}
      className="route-map"
      aria-label="Pickup, destination and quoted road route"
    />
  );
}
