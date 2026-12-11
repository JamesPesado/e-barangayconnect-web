import React, { useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import LocationMap, { DEFAULT_LOCATION } from './LocationMap';

function LocationPicker({ address, onAddressChange, location, onLocationChange, label }) {
  const { t } = usePublicLanguage();
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const point = location || DEFAULT_LOCATION;

  const useCurrentLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError(t('features.locationDenied'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onLocationChange({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocating(false);
      },
      () => {
        setError(t('features.locationDenied'));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="feature-location">
      <label className="feature-label" htmlFor={`${label}-address`}>{t('features.address')}</label>
      <input id={`${label}-address`} className="feature-control" value={address} onChange={(event) => onAddressChange(event.target.value)} required />
      <button className="feature-button secondary" type="button" onClick={useCurrentLocation} disabled={locating}>
        {locating ? t('features.locating') : t('features.currentLocation')}
      </button>
      {error && <p className="feature-error" role="alert">{error}</p>}
      <p className="feature-map-help">{t('features.mapHelp')}</p>
      <LocationMap lat={point.lat} lng={point.lng} onChange={onLocationChange} label={label} />
      <div className="feature-coordinates">
        <span>{t('features.latitude')}: {Number(point.lat).toFixed(5)}</span>
        <span>{t('features.longitude')}: {Number(point.lng).toFixed(5)}</span>
      </div>
    </div>
  );
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The selected image could not be read.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('The selected image could not be previewed.'));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function PhotoPicker({ photos, onChange, multiple = true, id = 'feature-photos' }) {
  const { t } = usePublicLanguage();
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const maxCount = multiple ? 3 : 1;
  const processFiles = async (files) => {
    setError('');
    if (!files.length) return;
    if (files.length + photos.length > maxCount) {
      setError(t(multiple ? 'features.photoLimitError' : 'features.photoSingleLimitError'));
      return;
    }
    if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      setError(t('features.photoTypeError'));
      return;
    }
    if (files.some((file) => file.size > 5 * 1024 * 1024)) {
      setError(t('features.photoSizeError'));
      return;
    }
    try {
      const next = await Promise.all(files.map(async (file) => ({
        name: file.name,
        file,
        data: await resizeImage(file),
      })));
      onChange([...photos, ...next]);
    } catch (readError) {
      console.error('Unable to prepare the selected photo.', readError);
      setError(t('features.photoPrepareError'));
    }
  };
  const handleFiles = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    processFiles(files);
  };
  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    processFiles(Array.from(event.dataTransfer.files || []));
  };

  return (
    <div className="feature-photo-picker">
      <div
        className={`feature-photo-dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <p>{t('features.photoDropHint')}</p>
        <button className="feature-button secondary feature-file-button" type="button" onClick={() => document.getElementById(id)?.click()}>{t('features.photo')}</button>
        <small>{t(multiple ? 'features.photoRules' : 'features.photoSingleRules')}</small>
        <input id={id} type="file" accept="image/*" capture="environment" multiple={multiple} onChange={handleFiles} aria-label={t('features.photo')} />
      </div>
      {error && <p className="feature-error" role="alert">{error}</p>}
      <div className="feature-photo-list">
        {photos.map((photo, index) => (
          <div className="feature-photo-preview" key={`${photo.name}-${index}`}>
            <img src={photo.data} alt={photo.name} />
            <button type="button" aria-label={`${t('features.removePhoto')}: ${photo.name}`} onClick={() => onChange(photos.filter((_, itemIndex) => itemIndex !== index))}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export { LocationPicker, PhotoPicker };
