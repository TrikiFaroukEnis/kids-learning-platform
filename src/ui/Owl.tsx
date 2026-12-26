/** BrightNest owl: the guide character, in the brand colours (green, gold, cream) with the open book of the emblem. */
export function Owl({ size = 76 }: { size?: number }) {
  return (
    <svg class="owl" width={size} height={size * 1.1} viewBox="0 0 120 132" aria-hidden="true" focusable="false">
      <ellipse cx="60" cy="128" rx="34" ry="3.5" fill="var(--bn-line)" />
      <path d="M30 26 L38 8 L49 24 Z" fill="var(--bn-green-deep)" />
      <path d="M90 26 L82 8 L71 24 Z" fill="var(--bn-green-deep)" />
      <ellipse cx="60" cy="72" rx="44" ry="52" fill="var(--bn-green)" />
      <path d="M16 70 C10 92 20 112 36 118 C30 100 30 84 34 70 Z" fill="var(--bn-green-deep)" />
      <path d="M104 70 C110 92 100 112 84 118 C90 100 90 84 86 70 Z" fill="var(--bn-green-deep)" />
      <ellipse cx="60" cy="92" rx="28" ry="30" fill="var(--bn-paper)" />
      <g fill="none" stroke="var(--bn-line)" stroke-width="2.2" stroke-linecap="round">
        <path d="M46 80 q4 4 8 0 M58 80 q4 4 8 0 M70 80 q-2 3 -4 2" />
        <path d="M44 92 q4 4 8 0 M56 92 q4 4 8 0 M68 92 q4 4 8 0" />
      </g>
      <circle cx="41" cy="52" r="19" fill="var(--bn-paper)" stroke="var(--bn-gold)" stroke-width="4" />
      <circle cx="79" cy="52" r="19" fill="var(--bn-paper)" stroke="var(--bn-gold)" stroke-width="4" />
      <circle cx="43" cy="54" r="8.5" fill="var(--bn-green-deep)" />
      <circle cx="77" cy="54" r="8.5" fill="var(--bn-green-deep)" />
      <circle cx="46" cy="51" r="2.8" fill="var(--bn-paper)" />
      <circle cx="80" cy="51" r="2.8" fill="var(--bn-paper)" />
      <g class="owl-lids" fill="var(--bn-green)">
        <ellipse cx="41" cy="52" rx="19" ry="19" />
        <ellipse cx="79" cy="52" rx="19" ry="19" />
      </g>
      <path class="owl-beak" d="M53 64 L67 64 L60 76 Z" fill="var(--bn-gold)" stroke="var(--bn-gold-dark)" stroke-width="1.5" stroke-linejoin="round" />
      <circle cx="27" cy="68" r="5" fill="var(--bn-gold)" opacity="0.35" />
      <circle cx="93" cy="68" r="5" fill="var(--bn-gold)" opacity="0.35" />
      <g stroke="var(--bn-green-deep)" stroke-width="2" stroke-linejoin="round">
        <path d="M60 108 C50 102 38 102 30 106 L30 122 C38 118 50 118 60 124 Z" fill="var(--bn-paper)" />
        <path d="M60 108 C70 102 82 102 90 106 L90 122 C82 118 70 118 60 124 Z" fill="var(--bn-paper)" />
      </g>
      <path d="M38 112 q8 -2 16 1 M66 113 q8 -3 16 -1" stroke="var(--bn-gold)" stroke-width="2" fill="none" stroke-linecap="round" />
      <g fill="var(--bn-gold)">
        <ellipse cx="46" cy="126" rx="7" ry="3.5" />
        <ellipse cx="74" cy="126" rx="7" ry="3.5" />
      </g>
    </svg>
  );
}
