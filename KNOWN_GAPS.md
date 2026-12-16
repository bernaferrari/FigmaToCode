# Known gaps

## Layout

- **Automatic grid rows.** Web, SwiftUI, and supported Compose and Flutter grids can add and remove rows as items flow. Compose and Flutter preserve authored positions for grids with overlays.
- **Responsive breakpoints.** Matching named frames switch at explicit parent widths. The exporter still needs those names to relate separate frames. Each variant has its own generated view, so interaction state shared across variants needs integration.
- **Native overlay constraints.** Native grid overlays resolve center, end, stretch, and scale against the padded frame when its size is known. Compose and Flutter use the grid span on intrinsically sized axes. Some hugging frames and Auto Layout overlays still use authored offsets.
- **Capped Fill.** Flutter and Compose redistribute bounded Fill space when they know the sizes of unwrapped siblings. Wrapped layouts, intrinsic grid measurement, and dynamically sized Hug siblings can still differ.
- **Stroke-inclusive Auto Layout.** Frames that include strokes in their layout calculations can produce different spacing.
- **Right-to-left locales.** Compose and Flutter preserve physical stack placement under right-to-left locales. SwiftUI pins exported containers and their descendants to left-to-right layout. Localized mirroring and bidirectional text still need review.

## Shapes, paint, and effects

- **Masks.** Web and native exports preserve vector geometry and uniform alpha or luminance in supported freeform groups. Luminance uses an sRGB approximation. Web also supports single unrotated linear and radial fades. Native mask positions use authored offsets. Variable native fades, rotated gradient masks, image alpha, strokes, and feathered masks remain open.
- **Vectors and booleans.** The generators can export the resolved outline of a Boolean layer, including holes. Independent editable operands, mixed winding rules, and unsupported path data remain open. Web can use SVG embedding when the outline has unsupported paints.
- **Stars and polygons.** Rounded shapes use Figma's resolved path when available. Flutter otherwise uses its native shapes. Compose, SwiftUI, and editable web outlines fall back to sharp geometry.
- **Arcs, rings, and borders.** Paint support still varies on editable outlines. Editable web and SwiftUI outlines preserve inside and outside alignment. Unequal rounded borders remain approximate in several targets.
- **Line endings and patterns.** HTML and Tailwind use Figma’s resolved stroke paths for line endings when available. Native exports and open vector paths still omit specialized endings. Web lines preserve linear gradients. Other gradient strokes can fall back to the first stop. Flutter preserves dash patterns on editable outlines. Some other non-solid strokes still use an approximate dash pattern.
- **Stacked paints.** Native exports can simplify multiple visible fills, strokes, and their blend modes.
- **Gradients.** SwiftUI supports linear, radial, and angular fills and strokes, with approximations for some handle transforms. Compose supports linear and radial gradients. Flutter maps the two radial handles into the paint bounds and draws a diamond fill as four clipped linear gradients. Degenerate diamond axes, gradient strokes and text remain limited. HTML approximates diamond gradients with CSS.
- **Effects.** Background blur, glass, noise, texture, shadow spread, and blend modes remain incomplete or target-dependent. SwiftUI lacks inner shadows and exact drop-shadow spread.
- **Specialized layers.** Text paths, embeds, media, FigJam objects, widgets, and presentation-specific nodes lack general-purpose exports.
- **SVG reuse.** Inline SVG definitions are isolated across layers of one export. Mounting the same generated component repeatedly can duplicate SVG IDs. Arbitrary SVG stylesheets also exceed the current ID rewrite.

## Typography and semantics

- **Fonts.** Projects rely on installed or registered fonts and platform fallbacks. Exports do not bundle font files.
- **Paragraph formatting.** Web exports preserve paragraph spacing, first-line indentation, wrap styles, and nested lists. Native exports preserve visual list markers, and Flutter preserves positive first-line indents with a shared truncation limit. Compose uses the native balanced and high-quality break strategies. Flutter and SwiftUI use their platform defaults for those modes. Exact Figma line breaks, native list semantics, hanging indents, and paragraph spacing under a shared truncation limit remain open.
- **Font features.** Web, Flutter, Compose, and SwiftUI export variable-font axes for available fonts. SwiftUI's Core Text font uses the exported point size. Dynamic Type scaling for these fonts and full OpenType feature parity remain open.
- **Text measurement.** Mixed-font metrics, fallback, text scaling, and platform line breaking can change the last visible line in a fixed box.
- **Text links.** Native links to other Figma nodes and cross-file navigation need integration. On the web, in-selection links require a generated target element.
- **Accessibility and interaction.** Visual input does not reliably encode heading levels, control roles, alternative text, reading order, keyboard behavior, application state, or navigation.

## Export and plugin workflow

- **Image fidelity.** Crop, tiling, transforms, filters, and stacked image paints are not fully editable. Downloads can preserve the appearance using a raster fill.
- **Image permissions.** Raster fill export uses a temporary rectangle on the active Figma page, which requires write access. The design reference uses a bounded set of thumbnails and falls back to placeholders when preview exports are unavailable. Downloaded native projects carry local assets. Some copied snippets use placeholders.
- **Tailwind spacing.** v4 accepts a positive `--spacing` in rem or px in Advanced Tailwind settings. Clear the field to use 0.25rem. Downloaded projects include the override. Snippets assume the receiving project uses the same theme. Values calculated at runtime and per-token overrides are unsupported. v3 keeps the fixed utility table. Exact utilities take priority even with rounding disabled.
- **Tailwind and Twig.** The offline preview uses inline CSS. The generated Tailwind page or Twig template loads a pinned browser compiler from a CDN. Symfony component tags require corresponding components registered in the receiving app.
- **Native setup.** The ZIP supplies an Xcode project and a checksum-pinned Gradle wrapper. Android still needs a JDK and SDK, Flutter needs platform setup, and physical iOS devices need signing.
- **Reproducible web installs.** Generated web starters do not include package lockfiles, so compatible dependency resolution can vary over time.
- **Tokens and themes.** Selected color variables are supported. Complete token sets, mode switching, and bindings for other properties remain open.
- **Large selections.** Conversion is capped at 4,000 layers. The preview and palette are skipped above 1,200 layers. ZIPs have image and archive size limits. In-flight Figma exports cannot be canceled.
- **Diagnostics coverage.** Design and Dev Mode now report the same conversion diagnostics. Generators report omitted layers, failed vector embeds, and web mask fallbacks when they occur. Some approximations still lack a layer-specific warning.
- **Repository integration.** Component-library mapping, merging into existing code, and repository synchronization remain open.

## Verification

- Chromium browser tests use a simulated Figma host. Live Figma Desktop checks include freeform and Auto Layout frames, a vector, a photo-and-vector JSX export and HTML download, nested text and images, a text-only Compose selection, and clearing the selection. Systematic visual comparisons across export targets remain open.
- The single-file plugin build warns about inline scripts when it scans the isolated preview's content security policy inside a JavaScript string. Chromium tests exercise the built plugin successfully.
- Native tests cover selected fixtures. CI is configured to build and test Flutter, SwiftUI, and Compose. The Compose smoke test builds the downloaded archive and measures constrained child bounds at two host sizes.
- The verification matrix still needs Firefox, Safari, assistive technology, more native devices and locales, and systematic comparisons with Figma.
