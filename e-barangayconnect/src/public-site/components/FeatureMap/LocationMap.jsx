import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const DEFAULT_LOCATION = { lat: 14.3004, lng: 120.951 };

function LocationMap({ lat, lng, onChange, readOnly = false, label = 'Map location' }) {
  const elementRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const callbackRef = useRef(onChange);
  const coordinatesRef = useRef({ lat, lng });

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    coordinatesRef.current = { lat, lng };
  }, [lat, lng]);

  useEffect(() => {
    if (!elementRef.current || mapRef.current) return undefined;
    const coordinates = coordinatesRef.current;
    const position = [coordinates.lat || DEFAULT_LOCATION.lat, coordinates.lng || DEFAULT_LOCATION.lng];
    const map = L.map(elementRef.current, { scrollWheelZoom: false }).setView(position, 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    const marker = L.marker(position, { draggable: !readOnly }).addTo(map);
    marker.on('dragend', () => {
      const point = marker.getLatLng();
      if (callbackRef.current) callbackRef.current({ lat: point.lat, lng: point.lng });
    });
    map.on('click', (event) => {
      if (readOnly) return;
      marker.setLatLng(event.latlng);
      if (callbackRef.current) callbackRef.current({ lat: event.latlng.lat, lng: event.latlng.lng });
    });
    mapRef.current = map;
    markerRef.current = marker;
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !lat || !lng) return;
    const point = [Number(lat), Number(lng)];
    markerRef.current.setLatLng(point);
    mapRef.current.panTo(point);
  }, [lat, lng]);

  return <div className="feature-map" ref={elementRef} role="application" aria-label={label} />;
}

export { DEFAULT_LOCATION };
export default LocationMap;
