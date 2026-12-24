let loader;
export function decodePolyline(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 200000)
    throw new Error('Invalid route geometry');
  let i = 0,
    lat = 0,
    lng = 0;
  const path = [];
  const read = () => {
    let result = 0,
      shift = 0,
      byte;
    do {
      if (i >= encoded.length || shift > 30) throw new Error('Invalid route geometry');
      byte = encoded.charCodeAt(i++) - 63;
      if (byte < 0 || byte > 63) throw new Error('Invalid route geometry');
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += read();
    lng += read();
    if (Math.abs(lat) > 9000000 || Math.abs(lng) > 18000000)
      throw new Error('Invalid route geometry');
    path.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return path;
}
export function loadMaps(key, win = window, doc = document) {
  if (!key)
    return Promise.reject(
      new Error('Map display is not configured. Use Edit route to adjust your pickup.'),
    );
  if (win.google?.maps?.Map) return Promise.resolve(win.google.maps);
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    let timer;
    const fail = () => {
      clearTimeout(timer);
      delete win.milewayMapsReady;
      script.remove();
      loader = null;
      reject(
        new Error('Map could not load. You can still review the addresses or edit your route.'),
      );
    };
    win.milewayMapsReady = () => {
      clearTimeout(timer);
      delete win.milewayMapsReady;
      resolve(win.google.maps);
    };
    script.src =
      'https://maps.googleapis.com/maps/api/js?' +
      new URLSearchParams({ key, callback: 'milewayMapsReady', loading: 'async', v: 'quarterly' });
    script.async = true;
    script.onerror = fail;
    timer = setTimeout(fail, 12000);
    doc.head.append(script);
  });
  return loader;
}
// No geocoding, directions or Roads request in this rendering path.
export function mountRouteMap({
  root,
  pickup,
  dropoff,
  encodedPolyline,
  key,
  mapsLoader = loadMaps,
}) {
  let map,
    mapsApi,
    driver,
    disposed = false;
  const overlays = [];
  const doc = root.ownerDocument;
  root.className = 'route-map';
  root.textContent = 'Loading route map…';
  root.setAttribute('aria-label', 'Pickup and destination map');
  const ready = mapsLoader(key)
    .then((maps) => {
      if (disposed || !root.isConnected) return;
      const path = encodedPolyline ? decodePolyline(encodedPolyline) : [];
      mapsApi = maps;
      root.replaceChildren();
      map = new maps.Map(root, {
        center: pickup,
        zoom: 12,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      const bounds = new maps.LatLngBounds();
      for (const [point, label] of [
        [pickup, 'Pickup'],
        [dropoff, 'Destination'],
      ]) {
        bounds.extend(point);
        const marker = new maps.Circle({
          map,
          center: point,
          radius: 45,
          fillColor: label === 'Pickup' ? '#146c55' : '#142a27',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
        });
        overlays.push(marker);
      }
      if (path.length) {
        const line = new maps.Polyline({ map, path, strokeColor: '#146c55', strokeWeight: 5 });
        overlays.push(line);
        path.forEach((point) => bounds.extend(point));
      }
      map.fitBounds(bounds, 40);
    })
    .catch((error) => {
      if (!disposed) {
        root.className = 'review-map-note';
        root.textContent = error.message;
      }
    });
  return {
    ready,
    updateDriver(point) {
      if (disposed || !map) return;
      if (!point) {
        driver?.setMap(null);
        driver = null;
        return;
      }
      if (!driver) {
        driver = new mapsApi.Circle({
          map,
          center: point,
          radius: 35,
          fillColor: '#2364c4',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 3,
        });
        overlays.push(driver);
      } else driver.setCenter(point);
    },
    dispose() {
      disposed = true;
      for (const item of overlays) item.setMap(null);
      root.replaceChildren();
    },
  };
}
