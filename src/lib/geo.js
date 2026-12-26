export const IN_OUTLET_RADIUS_M = 200;

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function getBrowserLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracy: Math.round(pos.coords.accuracy || 0)
        });
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}

export function evaluateOutletLocation(gps, outlet) {
  if (!gps) {
    return { distanceMeters: null, status: 'Location Unavailable' };
  }
  const oLat = Number(outlet?.latitude);
  const oLon = Number(outlet?.longitude);
  if (!outlet || !Number.isFinite(oLat) || !Number.isFinite(oLon) || (oLat === 0 && oLon === 0)) {
    return { distanceMeters: null, status: 'No Outlet GPS' };
  }
  const distanceMeters = haversineMeters(gps.latitude, gps.longitude, oLat, oLon);
  return {
    distanceMeters,
    status: distanceMeters <= IN_OUTLET_RADIUS_M ? 'In Outlet' : 'Outside Outlet'
  };
}

export function formatDistance(meters) {
  if (meters === null || meters === undefined) return '';
  if (meters < 1000) return `${meters}m`;
  return `${(meters / 1000).toFixed(2)} km`;
}
