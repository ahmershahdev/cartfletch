# Product design and discoverability

The folded blue parcel with lime tape ties the storefront to the native icon. Instrument Serif sets the product name and DM Sans carries its details. A single header row holds a three-by-three discovery menu and a sun and moon control. A circular reveal begins at the control when the browser supports view transitions. Reduced motion changes the theme immediately and keeps the opening composition still. The footer links to departments, saved items, orders and support.

The opening lamp links to the selected finish. Left and right arrow keys also change the finish when a swatch has focus. Scrolling moves the lamp and title at different speeds in browsers with view timelines. Section links account for the sticky header. Wheel, touch and keyboard scrolling stay native.

Each marker in the glacier photograph links to a catalog item. Keyboard focus reveals its name and price. The same items appear in the grid. A Three.js parcel appears below the photo and between the digits on missing pages. Its first animation stops within five seconds. Touch and reduced-motion settings keep it still. An SVG stands in when WebGL is unavailable.

The glacier hero and all 12 matching cool-toned catalog images were generated for this synthetic product concept. There are no third-party product marks in the final generated catalog. Fonts are hosted locally under their included SIL Open Font License files in `public/fonts` and bundled with the native app. The SVG mark and native icon are original project assets.

## Visual references and decisions

- [Awwwards e-commerce gallery](https://www.awwwards.com/websites/e-commerce/) informed the grouped discovery menu. The opening composition takes cues from [VONDER](https://www.awwwards.com/sites/vonder) for the scale of the lettering, [MODE.](https://www.awwwards.com/sites/mode-2) for the connection between variant and background, and [drape tokyo](https://www.awwwards.com/sites/drape-tokyo) for motion tied to the identity. The original Blender models were rendered in five finishes with Three.js.

- [The Ecom Awards furniture and home design examples](https://www.theecomawards.com/journal/furniture-website-design-examples) informed the editorial typography, whitespace, and product imagery.
- [Ecommier ecommerce design collection](https://ecommier.com/) informed the concise navigation and product-first hierarchy.
- [WAKA WAKA editorial product presentation](https://assets.awwwards.com/awards/gallery/2020/09/live-presentation-jonas-bruno.pdf#page=9) informed the typography and image-led product composition.
- [Awwwards mobile excellence guidance](https://www.awwwards.com/mobile-excellence-guidelines.pdf) informed touch navigation, responsive layouts and restrained interactions.

The visual references informed Cartfletch?s original brand and storefront layout.

## Accessibility and interaction

Keyboard-focus styles, form labels, descriptive placeholders, semantic headings, alt text, live status updates, reduced-motion handling, explicit light and dark themes, a custom thin scrollbar and text selection colors are implemented. Primary headings are non-selectable. The account page uses a single focused login, registration, or recovery flow. Password controls include an accessible visibility toggle, a strength indicator for new passwords, and a six-digit code entry with expiration and resend feedback. All select controls use the glacier palette, the native keyboard interface and animated customizable pickers where supported. The responsive commerce surfaces reflow into a two-column product grid and stacked checkout summary on small screens. Wishlist buttons reflect saved state with a filled heart, updated action label and persistent Save/Saved text on product details. Native uses the saved light or dark preference, safe areas, touch-friendly actions, and an explicit camera permission prompt.

## Discoverability

- Server-rendered public titles, descriptions, canonical URLs and social metadata.
- WebSite, Organization, CollectionPage, Product and BreadcrumbList JSON-LD derived from visible content.
- Public product routes and category pages, generated sitemap and robots instructions for the configured canonical origin.
- Public-only `llms.txt` and `llms-full.txt` served by the app.
- Private routes carry noindex; private API data is separately protected by session and role checks.
- Asset and catalog ETags, immutable fingerprinted CSS/JS, Brotli/gzip responses, localized fonts and optimized JPEGs.

## Design verification

Desktop and mobile Chromium browser tests capture the storefront and order workflow. Native exports compile the Android and iOS bundles. Native device interactions, assistive technology coverage and independent award judging are separate verification activities.
