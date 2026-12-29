# Product design and discoverability

The folded blue parcel with lime tape ties the storefront to the native icon. Instrument Serif sets the product name and DM Sans carries its details. The desktop row combines Shop, Collections, Help, predictive search and a sun and moon control. On mobile, search stays in a dedicated row. A circular reveal begins at the control when the browser supports view transitions. Reduced motion changes the theme immediately and keeps the opening composition still. The footer links to departments, saved items, orders and support.

A porcelain and ink palette frames the cobalt Halo Dome. The opening lamp links to the selected finish. Choosing another finish rotates the shade and shifts the key light. Reduced motion uses a still render. Left and right arrow keys also change the finish when a swatch has focus. Scrolling moves the lamp and title at different speeds in browsers with view timelines. Section links account for the sticky header. Large vertical wheel steps ease into position on fine pointers. Touch, small trackpad movements, keyboard scrolling, nested lists and reduced motion keep native behavior. Supporting browsers reveal new pages in staggered blocks with a cross-document View Transition. Regular links remain usable without transition support.

On studio product pages, a finish change updates the address, product information, shopping controls and structured data in place. The GLB viewer turns through 360 degrees while changing the finish. Newer selections cancel outstanding requests. Back and Forward restore the corresponding variant. Still images remain available without WebGL or with data saving enabled.

Each marker in the glacier photograph links to a catalog item. Keyboard focus reveals its name and price. The same items appear in the grid. A Three.js parcel appears below the photo and between the digits on missing pages. Its first animation stops within five seconds. Touch and reduced-motion settings keep it still. An SVG stands in when WebGL is unavailable.

The glacier hero and all 12 matching cool-toned catalog images were generated for this synthetic product concept. There are no third-party product marks in the final generated catalog. Fonts are hosted locally under their included SIL Open Font License files in `public/fonts` and bundled with the native app. The SVG mark and native icon are original project assets.

## Visual references and decisions

- The [Awwwards commerce gallery](https://www.awwwards.com/websites/e-commerce/) informed the use of one focal object with room around its silhouette. [Muuto](https://www.muuto.com/) informed the emphasis on material, finish and clear product information. Cartfletch pairs a lit plinth with a finish selector and a single link showing the selected finish and price. On small screens the title moves above the lamp and the controls sit within thumb reach below it.
- The catalog keeps product names and buying controls aligned. Empty bags and lists pair a product image with a way back to shopping. Customer care pages share a section index, numbered questions and a visible current location. Account forms and staff tables retain denser layouts so people can compare values without scrolling past promotional artwork.

- [Awwwards e-commerce gallery](https://www.awwwards.com/websites/e-commerce/) informed the grouped discovery menu. The opening composition takes cues from [VONDER](https://www.awwwards.com/sites/vonder) for the scale of the lettering, [MODE.](https://www.awwwards.com/sites/mode-2) for the connection between variant and background, and [drape tokyo](https://www.awwwards.com/sites/drape-tokyo) for motion tied to the identity. The parametric Three.js models in `scripts/designs.js` use distinct profiles, details and materials. Run `node scripts/render-gallery.mjs --proof` to inspect the silhouettes with Playwright Chromium, then omit `--proof` to rebuild the GLBs, product images and hero posters.

- [The Ecom Awards furniture and home design examples](https://www.theecomawards.com/journal/furniture-website-design-examples) informed the editorial typography, whitespace, and product imagery.
- [Ecommier ecommerce design collection](https://ecommier.com/) informed the concise navigation and product-first hierarchy.
- [WAKA WAKA editorial product presentation](https://assets.awwwards.com/awards/gallery/2020/09/live-presentation-jonas-bruno.pdf#page=9) informed the typography and image-led product composition.
- [Awwwards mobile excellence guidance](https://www.awwwards.com/mobile-excellence-guidelines.pdf) informed touch navigation, responsive layouts and restrained interactions.

The visual references informed Cartfletch?s original brand and storefront layout.

## Accessibility and interaction

Keyboard-focus styles, form labels, descriptive placeholders, semantic headings, alt text, live status updates, reduced-motion handling, explicit light and dark themes, a custom thin scrollbar and text selection colors are implemented. Primary headings are non-selectable. The account page uses a single focused login, registration, or recovery flow. Password controls include an accessible visibility toggle, a strength indicator for new passwords, and a six-digit code entry with expiration and resend feedback. All select controls use the current palette, the native keyboard interface and animated customizable pickers where supported. The responsive commerce surfaces reflow into a two-column product grid and stacked checkout summary on small screens. Wishlist buttons reflect saved state with a filled heart, updated action label and persistent Save/Saved text on product details. Native uses the saved light or dark preference, safe areas, touch-friendly actions, and an explicit camera permission prompt.

## Discoverability

- Server-rendered public titles, descriptions, canonical URLs and social metadata.
- WebSite, Organization, CollectionPage, Product and BreadcrumbList JSON-LD derived from visible content.
- Public product routes and category pages, generated sitemap and robots instructions for the configured canonical origin.
- Public-only `llms.txt` and `llms-full.txt` served by the app.
- Private routes carry noindex; private API data is separately protected by session and role checks.
- Asset and catalog ETags, immutable fingerprinted CSS/JS, Brotli/gzip responses, localized fonts and optimized JPEGs.

## Administration

The admin workspace uses DM Sans, ink and violet in both themes. Account security pairs each sign-in method with its current state. Password and authenticator fields open on demand. Session actions stay aligned at the end of the row. The shield illustrates account protection, while the text reports whether the authenticator is enabled. Owner tools groups related tasks in a single selector. On narrow screens, wide tables present a labeled record at a time.

When adding a pane, compare its rendered state with Account security and Catalog at 1440 and 390 pixels in both themes. Include long labels, an empty queue, an expanded form and keyboard focus. Check the primary action without horizontal scrolling and verify that canceling a sensitive form clears its fields.

## Design verification

Desktop and mobile Chromium browser tests capture the storefront and order workflow. Native exports compile the Android and iOS bundles. Native device interactions, assistive technology coverage and independent award judging are separate verification activities.
