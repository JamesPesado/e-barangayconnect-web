import React, { useEffect, useRef, useState } from 'react';
import './IdUploadField.css';

function readMagicBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsArrayBuffer(file.slice(0, 12));
  });
}

function hasExpectedSignature(type, bytes) {
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  if (type === 'image/webp') {
    return bytes.length >= 12
      && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
      && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }
  return false;
}

export default function IdUploadField({ value, onChange, disabled = false, name = 'idAttachment', required = true }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const selectFile = async (file) => {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPG, PNG, or WEBP images are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('The ID image must not exceed 5 MB.');
      return;
    }
    let bytes;
    try {
      bytes = await readMagicBytes(file);
    } catch (readError) {
      setError(readError.message);
      return;
    }
    if (!hasExpectedSignature(file.type, bytes)) {
      setError('The file contents do not match a valid JPG, PNG, or WEBP image.');
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    const nextPreview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
    setPreview(nextPreview);
    onChange(file);
  };

  const remove = () => {
    setError('');
    if (preview) URL.revokeObjectURL(preview);
    setPreview('');
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="id-upload-field">
      <label className="id-upload-label" htmlFor={`${name}-input`}>Valid Government-Issued ID{required ? ' *' : ''}</label>
      <p className="id-upload-help">{required
        ? 'Upload a clear photo of your valid ID (front side).'
        : 'Optional. Maaaring ipakita ang valid ID sa barangay hall bago i-release ang dokumento.'}</p>
      <input
        ref={inputRef}
        id={`${name}-input`}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        capture="environment"
        disabled={disabled}
        onChange={(event) => selectFile(event.target.files?.[0])}
      />
      {preview && <div className="id-upload-preview">
        <img src={preview} alt="Preview of uploaded government-issued ID" />
        <button type="button" className="feature-button secondary" onClick={remove} disabled={disabled}>Remove / Replace</button>
      </div>}
      {value && !preview && <p className="id-upload-ready" role="status">Valid ID selected.</p>}
      <p className="id-upload-error" role="alert">{error}</p>
      <p className="id-upload-privacy">Your ID is used only for verification and is deleted/archived according to barangay policy.</p>
    </div>
  );
}
