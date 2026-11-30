# VidyaSarthi — Design Direction

## Product character

VidyaSarthi is a calm, capable workspace for students who are balancing coursework, projects, and career preparation. The interface should make the next useful action easy to see while keeping the student in control. It should feel warm and human, organized without feeling institutional, and intelligent without looking like a generic AI chat product.

The product is a workspace first. AI supports study, planning, and drafting inside the student's existing context; it should not dominate the interface or imply that work happens without the student's review.

## Design principles

1. **Make progress legible.** Show current work, deadlines, suggested next steps, and where recommendations came from.
2. **Keep the student in control.** Present drafts as drafts. Make approval, edit, and cancel states clear before actions that affect external services or workspace data.
3. **Reduce cognitive load.** Use clear hierarchy, short labels, familiar navigation, and focused page layouts. Avoid dashboards packed with decorative metrics.
4. **Connect the workspace.** Notes, files, courses, assignments, projects, and agents should feel like related parts of one place.
5. **Teach before taking over.** Study and coding experiences should favor explanation, hints, practice, and reflection.
6. **Be honest about confidence and sources.** Make uncertainty, citations, and unavailable integrations visible in plain language.

## Visual identity

### Color palette

The palette is warm paper and ink, anchored by a deep green brand color and a bright yellow highlight. Use the CSS custom properties in `src/app/globals.css` as the source of truth.

| Token | Value | Use |
| --- | --- | --- |
| Ink | `#17202A` | Primary text, strong buttons |
| Navy | `#26394D` | Dark feature surfaces and contrast sections |
| Muted | `#6F777F` | Supporting text |
| Paper | `#F7F5F0` | Page background |
| Card | `#FFFDF9` | Warm card and workspace surfaces |
| Line | `#E6E1D7` | Borders and separators |
| Brand green | `#06402B` | Brand, primary highlights, progress |
| Brand yellow | `#FFD34D` | Small emphasis and active accents |
| Study | `#F4D35E` | Study agent category |
| Project | `#9BD8E5` | Project agent category |
| Career | `#B7DCB2` | Career agent category |
| Writing | `#EAD9F2` | Writing agent category |
| Code | `#FFD2B4` | Code agent category |
| Interview | `#D6D4F7` | Interview agent category |

Use category colors as gentle identifiers for agent types, not as large competing brand colors. Maintain readable text contrast, especially when placing text over tinted cards.

### Typography

Use the existing sans-serif font setup (`var(--font-sans)`). Keep headings confident and compact, with tight line-height and tracking for large display text. Body copy should be relaxed and readable; supporting labels should remain clear at small sizes. Use weight and spacing to establish hierarchy before adding more colors.

### Shape, borders, and depth

- Prefer rounded cards and controls, generally in the 10–22px radius range; reserve larger radii for hero and promotional surfaces.
- Use thin warm-gray borders to define cards and sections.
- Keep shadows soft and infrequent. Most workspace separation should come from spacing, surface color, and borders.
- Use pill shapes for compact calls to action, category labels, and status chips.
- Keep iconography simple and consistent. The logo is a deep-green rounded square with a white “V” and yellow dot; use the existing `LogoMark` component rather than recreating it.

## Layout and components

### Public pages

Public pages use a centered content wrap, a clear header with primary links and one prominent call to action, and generous section spacing. The landing page can use more expressive layouts, category color, and editorial storytelling than the signed-in workspace. Keep mobile navigation accessible and avoid relying on hover for important content.

### Student workspace

The signed-in app uses a persistent left sidebar on desktop, a top bar, and a mobile navigation pattern on smaller screens. The main content area should prioritize the page's primary task. Use cards for distinct work items, but group related content rather than nesting cards repeatedly. Preserve a consistent location for account and workspace navigation.

### Agent and AI experiences

- Make the agent's role and the current conversation or task obvious.
- Keep composer controls, attachments, citations, and response actions easy to find.
- Show run progress as meaningful steps and statuses, including paused, failed, and awaiting approval states.
- Distinguish assistant suggestions from saved or executed changes.
- Use approval cards to explain what will happen and provide a clear decision point.

### Forms and feedback

Use persistent labels, useful inline validation, and clear success or error feedback. Explain why a permission or integration is needed at the point where it matters. Loading, empty, and failure states should tell the student what is happening and what they can do next.

## Interaction and accessibility

- Support keyboard navigation and visible focus states throughout.
- Use semantic headings, buttons, links, and form labels; provide accessible names for icon-only controls.
- Respect reduced-motion preferences. Motion should clarify state or add subtle feedback, never delay access to content.
- Keep touch targets comfortable on mobile and ensure navigation and dialogs work without a mouse.
- Do not communicate status through color alone; pair color with text, icons, or shape.
- Avoid surprise actions. Confirm consequential actions, make cancellation available where practical, and report completion clearly.

## Responsive behavior

Design from narrow screens upward. At smaller widths, collapse desktop navigation into the existing mobile pattern, stack multi-column content, keep primary actions visible, and let dense tables or timelines scroll or reflow deliberately. Prevent dialogs, forms, and chat composers from being clipped by the viewport or on-screen keyboard.

## Content tone

Use direct, encouraging, non-judgmental language. Prefer concrete next steps over motivational slogans. Explain academic concepts in a supportive voice and avoid suggesting that the product guarantees grades, admissions, or job outcomes. Be explicit when a feature is a preview, a draft, or unavailable.

## Implementation references

- Global visual tokens and public styles: `src/app/globals.css`
- Brand mark: `src/components/Logo.tsx` and `public/logo.svg`
- Public landing-page patterns: `src/app/page.tsx`
- Signed-in shell and navigation: `src/components/AppShell.tsx` and `src/components/SideNav.tsx`
- Product behavior and current limitations: `README.md`

When this document and the implementation disagree, treat the current implementation as evidence of what exists and update this guide when an intentional design decision changes.
