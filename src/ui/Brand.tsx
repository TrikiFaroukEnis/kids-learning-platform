/** BrightNest header mark: emblem + wordmark, as on the original BrightNest pages. */
export function BrandMark({ subtitle }: { subtitle?: string }) {
  return (
    <span class="brand">
      <img class="brand-emblem" src={`${import.meta.env.BASE_URL}brand/brand-emblem.png`} alt="" width="40" height="40" />
      <span class="brand-mark">BrightNest{subtitle && <small>{subtitle}</small>}</span>
    </span>
  );
}
