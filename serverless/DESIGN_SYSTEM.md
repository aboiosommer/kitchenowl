# MANZIL design system

## Brand and typography

Use the existing house-and-check logo and its original forest tile. Give it space equal to the distance between title and slogan. The Arabic slogan is «كل احتياجات بيتك، تحت السيطرة.» and the English slogan is “All your household needs, under control.”

Tajawal 400 and 700 remain the Arabic foundation. The English authentication screen uses the platform sans-serif with the same field and headline sizes. Keep the bilingual wordmark in Tajawal. Use 16 px for form input text, approximately 14 px for labels, 16 px for actions, and 26 px for the sign-in title. Use normal case in English, except for the MANZIL wordmark.

## Core tokens

| Purpose | Light | Dark |
| --- | --- | --- |
| Canvas | #f6f2e9 | #101b16 |
| Surface | #fffdf8 | #192a21 |
| Text | #1f352a | #f0eee1 |
| Subtext | #5d675a | #bdc8b8 |
| Action | #20503d | #c3dfac |
| Focus | #9a5d16 | #f0c070 |
| Error | #8a332c | #ffc2ba |

Use the application spacing scale of 4, 8, 12, 16, 24 and 32 px as a starting point. Keep input and usual action radius around 13 px and larger panels around 21 px. Auth fields and primary actions have a 50 px minimum height. Controls remain reachable at 44 px minimum touch height. Reuse the line-icon sprite with a 24-unit view box. Use semantic labels for actions and hide decorative icons from assistive technology.

## Localization and states

Use inline-start and inline-end for directional layout. Keep email and code strings LTR. Keep entered password characters in LTR order and align the empty Arabic placeholder to its reading direction. Auth UI is confined to its panel and honors system theme and safe-area insets. High-priority actions have one visual hierarchy and receive a labeled busy or error state. Preserve focus restoration when switching between authentication forms. Keep account recovery responses uniform for known and unknown accounts.
