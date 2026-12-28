# KDLMS Frontend

React 19, TypeScript, Vite, React Router 8, Zustand, Tailwind 3.4, Vitest. Shared priorities are in `../CLAUDE.md`.

## Commands

- `npm run dev`: dev server on port 5173, proxying the API to port 8080
- `npm run build`: type check and build
- `npm run lint`
- `npm test`: all tests
- `npx vitest run src/api/client.test.ts`: one file

On Node 26, run tests with `NODE_OPTIONS=--no-experimental-webstorage`.

CI only builds before deploying, so run lint and tests yourself. Format only the files you changed: `npx prettier --write <files>`.

## Structure

- `src/api/`: one file per backend resource, with its types and calls
- `src/features/<feature>/`: pages, with `components/` beside them
- `src/components/ui/`: shared UI (Button, Table, Modal, FormField and more)
- `src/stores/`: Zustand stores for state shared across pages
- `src/auth/permissions.ts`: what each role can see and do
- `src/routes/`: routes and guards
- `src/hooks/`, `src/utils/`: shared helpers

Import with `@/`, not long relative paths.

## Conventions

- Call the API only through `src/api/`, which uses `client.ts` for tokens, refresh and errors.
- Show errors with `getErrorMessage(error, fallback)`.
- Load page data with `useEffect` and `useState`. Use a store only for shared state. Don't add a data-fetching or form library.
- Handle loading, empty and error states on every page.
- Use `src/components/ui` before building a new component.
- Keep components small and direct. Extract a hook or component when it is reused or a file gets hard to read.
- The Fees & Bills help guide, `src/features/billing/billingTopics.tsx`, describes the billing screens step by step. The AI Agent answers from it too. When a billing change alters what staff see or do (a tab, button, column, field label, flow or who can use it), update the guide in the same change, using the exact on-screen wording. Do the same for tutor screens in `src/features/agent/tutorGuides.ts`.

## Security

- Check roles through `can` in `permissions.ts`, not inline comparisons. The backend must enforce the same rule.
- Never use `dangerouslySetInnerHTML` on user content. Render rich text with `RichContent`.
- Never put secrets in `VITE_` variables; they ship to the browser.
- Reset any new store holding user or school data on logout, as `authStore` does for the others.

## Performance

- Use server-side pagination and filtering for lists that grow. Use `SearchInput` for search; it debounces.
- Don't call the API once per row. Ask for a bulk endpoint.
- Lazy-load heavy features such as editors and video, as the `src/routes/*Route.tsx` files do.

## Styling

- Use the Tailwind tokens in `tailwind.config.js`: `brand`, `accent`, and `control`, `panel` and `card` radii. No one-off hex colors.
- Colors change with the light or dark theme by themselves; their values are in `tailwind.palette.js`. Never use `dark:`. Check pages in both themes.
- Put `theme-light` on areas that must keep fixed colors: report cards, documents, email previews, themed quizzes, whiteboards, and video or call screens.
- Use `logo-plate` behind school logos, `image-plate` behind content images, and `sticky-edge` on a table's sticky first column. All are in `src/index.css`.
- Use `accent` only for the main action on a page.
- Stay on Tailwind 3.4. Schools use old tablets (Chrome 64, iOS 12), and v4 breaks on them.
- Every page must work on a phone.
