/**
 * Horizontal page container shared by the landing page, the app shell (header/footer) and every
 * top-level screen, so the brand, page content and footer line up on the same left/right margins.
 *
 * `px-5` / `sm:px-7` are the screen-edge gutters; `max-w-[1460px]` caps the content area on wide
 * displays so the layout keeps breathing room instead of running edge to edge.
 */
export const PAGE_CONTAINER_CLASS = 'mx-auto w-full max-w-[1460px] px-5 sm:px-7';
