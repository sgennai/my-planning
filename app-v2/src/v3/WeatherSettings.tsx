// V3.1 (1.2): the weather's place, set from This week or from Settings. The browser is asked for the position
// only when "Use my current location" is pressed; a refusal keeps a place already chosen, and a place can
// always be typed instead.
import { useId, useState } from 'react';

import { weatherState, type Weather } from './settings-utils';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function WeatherSettings({ weather, onSave }: { weather: any; onSave: (w: Weather) => void }) {
  const now = weatherState(weather);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const [label, setLabel] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [problem, setProblem] = useState('');
  const id = useId();
  const locate = () => {
    if (!navigator.geolocation) { setMessage('This browser cannot share a location. Type a place below.'); return; }
    setAsking(true);
    setMessage('');
    navigator.geolocation.getCurrentPosition(
      pos => {
        setAsking(false);
        const la = pos.coords.latitude, lo = pos.coords.longitude;
        onSave({ lat: la, lon: lo, label: `${la.toFixed(2)}°, ${lo.toFixed(2)}°`, source: 'geolocation' });
        setMessage('Location saved.');
      },
      () => {
        setAsking(false);
        // A place already chosen is kept; with none, the refusal is remembered so nothing asks again by itself.
        if (!now.set) onSave({ ...(weather || {}), lat: null, lon: null, label: '', source: 'declined' });
        setMessage(now.set ? `Location wasn't shared. ${now.label} is kept.` : "Location wasn't shared. You can type a place below.");
      },
      { timeout: 10000, maximumAge: 24 * 60 * 60 * 1000 },
    );
  };
  const saveManual = () => {
    const la = parseFloat(lat.replace(',', '.')), lo = parseFloat(lon.replace(',', '.'));
    if (Number.isNaN(la) || la < -90 || la > 90) { setProblem('Latitude is a number between -90 and 90.'); return; }
    if (Number.isNaN(lo) || lo < -180 || lo > 180) { setProblem('Longitude is a number between -180 and 180.'); return; }
    onSave({ lat: la, lon: lo, label: label.trim() || `${la.toFixed(2)}°, ${lo.toFixed(2)}°`, source: 'manual' });
    setProblem('');
    setMessage('Place saved.');
    setLabel(''); setLat(''); setLon('');
  };
  return (
    <>
      <p className={`v3g-state is-${now.set ? 'ok' : 'off'}`} role="status"><span aria-hidden className="v3g-dot" />
        {now.set ? now.label : weather?.source === 'declined' ? 'Not set up · location not shared' : 'Not set up'}
      </p>
      <p className="v3g-note">The forecast shows in This week. Your position is asked for only when you press the button below.</p>
      <div className="v3g-card">
        <button type="button" className="v3c-btn" onClick={locate} disabled={asking}>{asking ? 'Asking your browser…' : 'Use my current location'}</button>
        {message && <p className="v3g-note" role="status">{message}</p>}
      </div>
      <div className="v3g-card">
        <p className="v3g-label">Or type a place</p>
        <label className="v3g-field-label" htmlFor={`${id}-l`}>Name (optional)</label>
        <input id={`${id}-l`} className="v3c-field v3g-input" value={label} onChange={e => setLabel(e.target.value)} placeholder="Plouhinec" />
        <div className="v3g-pair">
          <span>
            <label className="v3g-field-label" htmlFor={`${id}-a`}>Latitude</label>
            <input id={`${id}-a`} className="v3c-field v3g-input" inputMode="decimal" value={lat} onChange={e => { setLat(e.target.value); setProblem(''); }} placeholder="47.99" aria-describedby={`${id}-h`} />
          </span>
          <span>
            <label className="v3g-field-label" htmlFor={`${id}-o`}>Longitude</label>
            <input id={`${id}-o`} className="v3c-field v3g-input" inputMode="decimal" value={lon} onChange={e => { setLon(e.target.value); setProblem(''); }} placeholder="-4.49" aria-describedby={`${id}-h`} />
          </span>
        </div>
        <p className={`v3c-help${problem ? ' is-error' : ''}`} id={`${id}-h`} role={problem ? 'alert' : undefined}>{problem || 'Saved for all your devices.'}</p>
        <div className="v3g-actions"><button type="button" className="v3c-btn is-primary" onClick={saveManual}>Save place</button></div>
      </div>
    </>
  );
}
