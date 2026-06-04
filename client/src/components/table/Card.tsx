import React from 'react';

const RANK_DISPLAY: Record<string, string> = {
  'T': '10', 'J': 'J', 'Q': 'Q', 'K': 'K', 'A': 'A',
};

const SUIT_SYMBOL: Record<string, string> = {
  'h': '♥', 'd': '♦', 'c': '♣', 's': '♠',
};

const SUIT_COLOR: Record<string, string> = {
  'h': '#e74c3c', 'd': '#e74c3c', 'c': '#e0e0e0', 's': '#e0e0e0',
};

interface CardProps {
  card: string; // e.g. "Ah", "Kd", "2c"
  faceDown?: boolean;
  small?: boolean;
  dealDelay?: number; // ms — if set, card animates in with this delay
}

export default function Card({ card, faceDown, small, dealDelay }: CardProps) {
  const size = small ? 36 : 56;
  const fontSize = small ? 10 : 14;
  const anim: React.CSSProperties = dealDelay !== undefined
    ? { animation: `dealIn 0.38s cubic-bezier(0.34, 1.4, 0.64, 1) ${dealDelay}ms both` }
    : {};

  if (faceDown) {
    return (
      <div style={{
        width: size, height: size * 1.4, background: '#1a3a5c',
        borderRadius: 5, border: '1px solid #2a5a8c',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        ...anim,
      }}>
        <span style={{ color: '#2a5a8c', fontSize: small ? 16 : 22 }}>🂠</span>
      </div>
    );
  }

  const rank = card.slice(0, -1);
  const suit = card.slice(-1);
  const displayRank = RANK_DISPLAY[rank] || rank;
  const symbol = SUIT_SYMBOL[suit] || suit;
  const color = SUIT_COLOR[suit] || '#e0e0e0';

  return (
    <div style={{
      width: size, height: size * 1.4, background: '#fff',
      borderRadius: 5, border: '1px solid #ddd',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', color,
      boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
      userSelect: 'none',
      ...anim,
    }}>
      <span style={{ fontSize, fontWeight: 700, lineHeight: 1 }}>{displayRank}</span>
      <span style={{ fontSize: fontSize + 2, lineHeight: 1 }}>{symbol}</span>
    </div>
  );
}
