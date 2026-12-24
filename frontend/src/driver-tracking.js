// Foreground only. Keep one watch and at most one HTTP request in flight.
export function createDriverTracking({
  navigator,
  document,
  send,
  onStatus,
  now = Date.now,
  sessionId = () => crypto.randomUUID(),
}) {
  let watch = null,
    running = false,
    busy = false,
    lastSent = 0,
    seq = 0,
    session,
    epoch = 0;
  const report = (text, active = running) => onStatus(text, active);
  function clearWatch() {
    if (watch !== null) navigator.geolocation?.clearWatch(watch);
    watch = null;
  }
  function stop(text = 'Location sharing stopped') {
    running = false;
    epoch++;
    clearWatch();
    report(text, false);
  }
  function begin() {
    if (!running || document.visibilityState === 'hidden') return;
    const watchEpoch = epoch;
    watch = navigator.geolocation.watchPosition(
      async (position) => {
        if (
          watchEpoch !== epoch ||
          !running ||
          document.visibilityState === 'hidden' ||
          busy ||
          now() - lastSent < 3000
        )
          return;
        if (
          !Number.isFinite(position.timestamp) ||
          now() - position.timestamp > 30000 ||
          position.coords.accuracy > 100
        ) {
          report('Waiting for an accurate, recent GPS signal…');
          return;
        }
        const e = epoch;
        busy = true;
        lastSent = now();
        const payload = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          seq: ++seq,
          sessionId: session,
          clientTs: Math.round(position.timestamp),
        };
        if (Number.isFinite(position.coords.heading)) payload.heading = position.coords.heading;
        try {
          await send(payload);
          if (e === epoch && running)
            report('Sharing location. Keep this driver page open and visible.');
        } catch (error) {
          if (e !== epoch) return;
          if (error.status === 401 || error.status === 403)
            stop('Assignment or sign-in ended. Location sharing stopped.');
          else report('Location update failed. Waiting for the next GPS reading…');
        } finally {
          busy = false;
        }
      },
      (error) => {
        if (watchEpoch !== epoch || !running) return;
        if (error.code === 1)
          stop('Location permission denied. Enable it in browser settings to share location.');
        else report('GPS is unavailable. Waiting for a new reading…');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
    );
  }
  const visibility = () => {
    if (!running) return;
    clearWatch();
    epoch++;
    if (document.visibilityState === 'hidden')
      report('Tracking paused while this page is hidden. Rider location will become stale.');
    else {
      report('Resuming foreground location sharing…');
      begin();
    }
  };
  document.addEventListener('visibilitychange', visibility);
  return {
    start() {
      if (running) return;
      if (!navigator.geolocation) {
        report('This browser does not provide location.', false);
        return;
      }
      running = true;
      session = sessionId();
      seq = 0;
      lastSent = 0;
      epoch++;
      report('Starting location sharing. Keep this page open and visible.');
      begin();
    },
    stop,
    dispose() {
      stop();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
