/** File name of an emoji image in public/images/emoji (code points without U+FE0F, see tools/sync-images.mjs). */
export const emojiKey = (emoji: string) =>
  [...emoji].map(char => char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).filter(code => code !== 'FE0F').join('-');

export const emojiUrl = (emoji: string) => `${import.meta.env.BASE_URL}images/emoji/${emojiKey(emoji)}.svg`;
