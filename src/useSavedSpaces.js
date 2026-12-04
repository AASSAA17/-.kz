import { useEffect, useState } from 'react';
import { SAVED_KEY, NOTES_KEY, savedIds, savedNotes, toggleFavorite, updateSavedNote } from './saved-spaces.mjs';

function read(key, normalize) {
  try { return normalize(JSON.parse(localStorage.getItem(key))); } catch { return normalize(null); }
}
export default function useSavedSpaces() {
  const [saved,setSaved] = useState(() => read(SAVED_KEY,savedIds));
  const [notes,setNotes] = useState(() => read(NOTES_KEY,savedNotes));
  const [temporary,setTemporary] = useState(() => { try { localStorage.getItem(SAVED_KEY); return false; } catch { return true; } }), [error,setError] = useState('');
  function persist(ids, nextNotes) {
    try { localStorage.setItem(SAVED_KEY,JSON.stringify(ids)); localStorage.setItem(NOTES_KEY,JSON.stringify(nextNotes)); setTemporary(false); }
    catch { setTemporary(true); }
  }
  function toggleSaved(id) {
    try { const next=toggleFavorite(saved,id); setSaved(next); persist(next,notes); setError(''); }
    catch(e) { setError(e.message); }
  }
  function note(id,text) {
    const next=updateSavedNote(notes,saved,id,text); setNotes(next); persist(saved,next);
  }
  useEffect(() => {
    const changed = event => {
      if (event.key !== null && ![SAVED_KEY,NOTES_KEY].includes(event.key)) return;
      setSaved(read(SAVED_KEY,savedIds)); setNotes(read(NOTES_KEY,savedNotes));
    };
    window.addEventListener('storage',changed); return () => window.removeEventListener('storage',changed);
  }, []);
  return { saved,notes,temporary,error,toggleSaved,note };
}
