import type { CollectionEntry } from "astro:content";

/**
 * Returns true when the game gets its own page at `/games/<id>`.
 *
 * A game gets a page when both conditions are true:
 *
 *   - The Markdown body of the entry has notes.
 *   - The entry is not a draft. In dev, drafts also get a page.
 *
 * Use this function for both the link to a game page and the build of that
 * page. Then a link never points to a page that does not exist.
 */
export const hasPage = (game: CollectionEntry<"games">) => {
  const hasNotes = Boolean(game.body?.trim());
  const isVisible = !import.meta.env.PROD || !game.data.draft;
  return hasNotes && isVisible;
};
