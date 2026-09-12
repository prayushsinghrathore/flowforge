# FlowForge Identity and Tenancy Verification Record

## Responsive identity workshop inspection

The unauthenticated identity workshop was visually inspected in the managed development preview after the responsive layout correction. At a **1280 × 720** viewport, the dark workshop introduction occupies the left column and the off-white authentication panel occupies the right column. The welcome heading, tab selector, fields, submit control, and explanatory copy are fully contained within the right panel, with no collision with the introductory geometry.

At a **375 × 812** viewport, the layout changes from two columns to a single vertical flow. The dark introduction occupies the first approximately 414 pixels of the page, followed by a separate off-white authentication panel. The sign-in selector, labels, inputs, action, and explanatory note remain visible at the full narrow content width. No desktop-column overlap or clipped form content was present.

## Authenticated top-bar responsive contract

The browser extension was unavailable for a cookie-backed authenticated screenshot. The authenticated workshop is therefore rendered with a real `IdentityContext` value in `client/src/pages/FoundationHome.test.ts`, which verifies that the workspace name, room creation control, logout affordance, and current identity milestone appear in the server-backed shell. The same test reads the deployed stylesheet source and asserts the narrow `max-width: 620px` contract: the top bar uses `flex-wrap`, the identity controls receive their own full-width row, the workspace switcher is allowed to shrink, and its native select has a maximum width of `100%`. This is a reproducible source-level layout contract rather than a claim of an unobserved authenticated screenshot.

## Runtime security verification status

Runtime tests used temporary accounts and were executed against the running development server. Registration produced no `passwordHash` in responses; an authenticated `/auth/me` returned `200`; a forged workspace header returned `403`; unrelated-workspace GET, PUT, DELETE, and execution-start attempts against a persisted workflow each returned `404`; logout returned `204`; and `/auth/me` with the invalidated cookie returned `401`. A separately disabled temporary user was rejected at password login with `401` and the generic `INVALID_CREDENTIALS` response.

The temporary records used by these checks are removed before the checkpoint. The final milestone report will include the complete test, build, schema, runtime, and rollback evidence.
