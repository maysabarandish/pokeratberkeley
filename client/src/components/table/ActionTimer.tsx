import React, { useEffect, useState } from 'react';

interface Props {
  startedAt: number | null;
  totalSeconds: number;
}

export default function ActionTimer({ startedAt, totalSeconds }: Props) {
  const [remaining, setRemaining] = useState(totalSeconds);

  useEffect(() => {
    if (!startedAt) { setRemaining(totalSeconds); return; }
    const update = () => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setRemaining(Math.max(0, totalSeconds - elapsed));
    };
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [startedAt, totalSeconds]);

  if (!startedAt) return null;

  const pct = remaining / totalSeconds;
  const color = pct > 0.5 ? '#4caf50' : pct > 0.25 ? '#f5c842' : '#e74c3c';
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dash = circ * pct;

  return (
    <div style={{ position: 'relative', width: 48, height: 48 }}>
      <svg width={48} height={48} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={24} cy={24} r={r} fill="none" stroke="#333" strokeWidth={4} />
        <circle cx={24} cy={24} r={r} fill="none" stroke={color} strokeWidth={4}
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" />
      </svg>
      <span style={{
        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 14, fontWeight: 700, color,
      }}>
        {Math.ceil(remaining)}
      </span>
    </div>
  );
}
