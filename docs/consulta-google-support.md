# Consulta a Google Maps Platform Support (borrador en inglés)

> **No enviada.** Es un borrador para que lo revises, completes con los datos de tu proyecto (ID de proyecto y de cuenta de facturación, que no se incluyen aquí a propósito) y lo envíes tú desde la consola (Support) o por «Contact sales». Los enlaces son de documentación oficial consultada el 2026-12-09.

**Subject:** Places UI Kit (Advanced) in the EEA — permitted use for a celiac-safe restaurant discovery app, review-filter counts, and billing/quota questions

Hello,

We are building a commercial mobile/web application for people with celiac disease and gluten-related disorders. It helps them discover restaurants on a **Google Map** using what other diners wrote in Google reviews about gluten (for example "sin gluten", "celiac", "cross-contamination"). Our own team also records independent, in-person verifications of some venues; these are stored as our own content, keyed only by `place_id`.

Our Google Cloud project was **created on 9 December 2026** and our **billing address is in Spain (EEA)**, so the EEA Terms of Service and the EEA Service Specific Terms apply from day one. Because of the EEA Places API Permitted Uses (June 2025), we do **not** want to display Places API content next to the map. We plan to use only **Places UI Kit** components (Advanced Place Search, Advanced Place List, Advanced Place Details) on top of the Maps JavaScript API map, store only `place_id` and lat/lng (≤ 30 days), and keep Google attributions untouched.

We would be grateful for written answers to the following.

**0. Advanced elements behaving as non-advanced (blocking issue)**
In a Cloud project created on 9 Dec 2026 with Spanish billing, using the Maps JavaScript API `weekly` channel (`google.maps.version` 3.67.4d), the **exact sample markup from the Advanced Place Details guide** (`<gmp-advanced-place-details>` containing `<gmp-place-details-place-request>`, `<gmp-place-media query="coffee">` and `<gmp-place-reviews query="coffee" rank-preference="newest">`) renders the container (its `gmp-load` fires in ≈0.4 s) but **`gmp-place-media` and `gmp-place-reviews` never fire `gmp-load`**, and `searchMediaCount` / `searchReviewsCount` stay at the default 0. The console logs: "`<gmp-place-reviews>` is trying to use advanced properties in a non-advanced component" (and the same for `gmp-place-media`). There is no `gmp-error`, and no failing request in the browser Network tab. `customElements.get()` shows all advanced elements defined, and `query`, `searchReviewsCount`, `searchMediaCount` exist on the prototypes. The API key is restricted to Maps JavaScript API and Places UI Kit only. Is something else required to enable the Advanced (Pro) behaviour — a project setting, an additional API, an allowlist, an EEA limitation, or the tier? Could you tell us why the elements are treated as non-advanced?

**1. Review-match counts (`searchReviewsCount` / `searchMediaCount`)**
The Advanced Place Details guide describes the `query` attribute on `gmp-place-reviews` / `gmp-place-media` and the `searchReviewsCount` / `searchMediaCount` properties (read after `gmp-load`). (a) May we use these counts to **filter, highlight or order restaurants** in a commercial application for celiac users, for the duration of the session and without storing them? (b) Are the properties part of the supported public API? We could not find `searchReviewsCount` in the Maps JavaScript API reference for the Places UI Kit classes. (c) Is there a supported way to obtain per-place match counts for **each item of an Advanced Place Search / List element**, or only by instantiating one Advanced Place Details element per place? `gmp-load` does not bubble, so we cannot observe the items inside the list element. (d) Is combining several terms in one `query` supported (for example "gluten OR celiac"), and if so, what is the syntax and semantics?

**2. Combining Places UI Kit results with our own data**
May we show, in the same screen, Places UI Kit elements for a place and **our own verification card** for that `place_id` (clearly labelled as not coming from Google), and may we pin markers on the Google Map using the `Place` objects (`id`, `location`) exposed by the `places` property of the search element? May we merge our verified venues with the Google results in a single visual list, as long as Google elements are not altered or reordered by us? Are there restrictions on ranking or recommending places in an app that provides food-safety information?

**3. Billing of a list with several restaurants**
The documentation states that Places UI Kit Pro elements are "billed per component instantiation, not based on the Places API data included in the response". For an `AdvancedPlaceSearchElement` configured with `max-result-count` 5, 10 or 20, is that **one** billable event regardless of the number of places, or is each rendered place counted? Likewise for `AdvancedPlaceListElement` with N place IDs. Do the `gmp-place-media` / `gmp-place-reviews` content elements inside the item template add events?

**4. Billing of filter changes and re-renders**
Which of the following generate a new billable event for SKU "Places UI Kit (Advanced)": (a) changing `text-query` or `max-result-count` on an existing search request element; (b) changing the `query` attribute of `gmp-place-reviews` / `gmp-place-media`; (c) setting a different `place` on an existing Advanced Place Details element; (d) re-setting the same value; (e) re-creating the element; (f) panning or zooming the map without changing the request; (g) re-opening a place already shown in the same session?

**5. Usage limits and spend control**
Which quotas can we set for Places UI Kit in the Cloud console (per minute, per day)? The Maps JavaScript API usage page lists 6,000 queries per minute per project for UI Kit Query and for UI Kit Session; can a **daily** quota be set for the Pro (Advanced) elements, and does the quota count component instantiations, underlying requests, or something else? Is there a per-user or per-referrer limit? Are the free usage caps (5,000 events per month for "Places UI Kit (Advanced)") applied per SKU and per billing account?

**6. EEA compliance of the proposed model**
Can you confirm that the model described above — Google Map from the Maps JavaScript API, Places UI Kit elements for restaurant discovery and place details, `place_id`/lat-lng storage only, our own verification content shown separately — complies with the Google Maps Platform EEA Terms of Service and the EEA Service Specific Terms (sections 15 and 16) for a new project? Is "discovering restaurants" via Places UI Kit explicitly permitted in the EEA, given that it is not among the Places API Permitted Uses? Is the GA status of the Advanced elements (weekly channel, release 3.66.11a) final, given that the Places UI Kit overview page still shows an "Experimental (pre-GA)" notice?

**7. Important safety context (informational)**
Our application will state clearly that review counts and Google content are **not a guarantee that food is safe** for people with celiac disease. Please tell us if you require any specific wording or disclosure for health-related uses.

Thank you very much. Please reply in writing so that we can keep the answers with our compliance records.

Kind regards,
[Name] · [Company/Project] · [Cloud project ID] · [Billing account ID]
