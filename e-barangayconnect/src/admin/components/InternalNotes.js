import React from 'react';
import { formatDate } from '../utils';

function InternalNotes({ notes = [] }) {
  return (
    <>
      <h3>Internal notes</h3>
      {notes.length ? notes.map((note) => (
        <p className="admin-internal-note" key={note.id}>
          {note.note}
          <small>{note.author || 'Staff'} · {formatDate(note.createdAt)}</small>
        </p>
      )) : <p className="admin-empty">No internal notes yet.</p>}
    </>
  );
}

export default InternalNotes;
