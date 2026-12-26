import { useAudioState } from '../app/context';
import { Owl } from './Owl';

/** The owl that "speaks": shows what is being said, so the game also works without sound. */
export function Mascot({ onTap }: { onTap?: () => void }) {
  const { text, lang, voiced } = useAudioState();
  const talking = Boolean(text) && voiced;
  return (
    <div class={`mascot ${talking ? 'talking' : ''}`}>
      <button type="button" class="mascot-owl" onClick={onTap} aria-label="🔊">
        <Owl />
      </button>
      {talking && <p class="bubble" lang={lang ?? undefined} dir="auto" aria-live="polite">{text}</p>}
    </div>
  );
}

/**
 * Instruction that cannot be heard (no voice for this language on the device, sound off…):
 * shown at the top of the game and kept until the next instruction.
 */
export function PromptBanner() {
  const { text, lang, voiced } = useAudioState();
  if (!text || voiced) return null;
  return (
    <p class="prompt-banner" lang={lang ?? undefined} dir="auto" role="status" aria-live="polite">
      <span class="prompt-icon" aria-hidden="true">💬</span>
      <span>{text}</span>
    </p>
  );
}
