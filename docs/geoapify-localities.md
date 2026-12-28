# Geoapify locality integration

Preserves the currently deployed town/city/province input and aliases. The local catalogue is instant and remains the default. When no direct local name or alias matches, the reusable input automatically searches Geoapify after a 500ms typing pause. It cancels stale work, reuses bounded five-minute in-memory results, and merges local suggestions. The suggestion endpoint uses Geoapify autocomplete; coordinate lookups use forward geocoding. Both are filtered to South Africa and locality-level results. The existing coordinate lookup retains Nominatim as a failure/unconfigured fallback. No GPS, precise address collection, location tracking, marketplace maps or routing have been reactivated.

## Activation

1. Create a project and key in https://myprojects.geoapify.com/ (use the free plan if it meets your usage and attribution requirements).
2. In the existing marketplace project on Vercel, add a sensitive **server-only** variable named `GEOAPIFY_API_KEY`. Select Production; optionally select Preview for a separate test key. Never use a NEXT_PUBLIC prefix or commit a key.
3. Build and deploy the reviewed commit. Verify in the same environment before considering the provider operational.

## Acceptance

- Run `node --test tests/geoapify-locality.test.cjs`, TypeScript verification, a complete production build and the existing regressions.
- Request `/api/location-coordinates?mode=localities&place=Johannesburg`: verify HTTP 200 and `X-LoadLink-Location-Provider: geoapify`, with South African town/province data and no sensitive credentials or coordinates in the suggestions response.
- Request `/api/location-coordinates?place=Johannesburg`: verify coordinates and provider header; never treat fallback as Geoapify success.
- Search a known local alias (e.g. JHB), then a small town missing in the built-in catalogue. Choose a result on desktop and mobile (including light/dark mode). Check that closing and changing the query never displays a stale result. Preserve manual entry when there is no result or the provider is unavailable.
- Confirm no exact-address/GPS widgets or map routes were enabled by this work. Verify Geoapify and the source attribution remains visible near extended results.
- Monitor the Geoapify account quota at launch. The existing per-client throttle, local-first debounce, cancellation and cache reduce usage; they are not a global distributed quota guarantee.

Provider documentation: https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/ and https://www.geoapify.com/pricing/

The location chooser adapts its height and direction to the mobile visual viewport, supports touch and keyboard selection, and dismisses the mobile keyboard after selection. Profile onboarding and driver vacancies preserve their recognised-city validation while accepting an explicitly selected provider result.
