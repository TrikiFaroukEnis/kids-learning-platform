import { useState } from 'preact/hooks';
import { emojiUrl } from '../content/pictures';
import type { Picture as PictureData } from '../content/types';

type Size = 'sm' | 'md' | 'lg' | 'xl';

export function Emoji({ emoji, size = 'md', label }: { emoji: string; size?: Size; label?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <span class={`emoji emoji-${size} emoji-text`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>{emoji}</span>;
  }
  return (
    <img class={`emoji emoji-${size}`} src={emojiUrl(emoji)} alt={label ?? ''} draggable={false}
      onError={() => setFailed(true)} aria-hidden={!label} />
  );
}

export function Picture({ picture, size = 'md', label }: { picture: PictureData; size?: Size; label?: string }) {
  if (picture.emoji) return <Emoji emoji={picture.emoji} size={size} label={label} />;
  const role = label ? 'img' : undefined;
  if (picture.color) {
    return <span class={`swatch emoji-${size}`} style={{ background: picture.color }} role={role} aria-label={label} aria-hidden={!label} />;
  }
  return (
    <span class={`dots emoji-${size}`} role={role} aria-label={label} aria-hidden={!label}>
      {Array.from({ length: picture.count ?? 0 }, (_, index) => <span key={index} class="dot" />)}
    </span>
  );
}

export function Stars({ count, size = 'sm' }: { count: number; size?: 'sm' | 'lg' }) {
  return (
    <span class={`stars stars-${size}`} aria-label={`${count}/3`}>
      {[1, 2, 3].map(star => <span key={star} class={star <= count ? 'star on' : 'star'} aria-hidden="true">★</span>)}
    </span>
  );
}
