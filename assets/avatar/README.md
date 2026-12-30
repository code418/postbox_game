# Avatar art

One SVG per part. **These drawings are AI-made templates, here to be replaced.**
Redraw any of them by hand and save over the file.

## Redraw a part

1. Open the file, for example `hat/postman.svg`, in Inkscape, Figma,
   Illustrator or Affinity.
2. Draw whatever you like on the same canvas.
3. Save over the file with the same name and rebuild the app. No code changes.

Then run `flutter test test/avatar`, which says what's wrong if the app can't
use a file.

## Before and after launch

A saved avatar is only a list of part names, and the drawings ship inside the
app. So saving over a file changes the face of every player already using that
part, once they update.

- **Before the first release with avatars** (app or web): redraw anything.
- **After it, small fixes** that keep the same look: save over the file.
- **After it, a new design:** add it as a new part (see the end of this guide)
  and leave the old one in place. Players on older versions see that slot's
  first option, such as "No Hat", until they update.

## The canvas

Every file is 200 x 200 with `viewBox="0 0 200 200"`, and the parts are laid on
top of each other unmoved. So draw a hat where it sits on the head, not in the
middle. The final picture is cropped to a circle.

| Landmark (template head) | Position |
|---|---|
| Middle of the face | x = 100 |
| Top of the head | y = 46 |
| Eyes | (82, 90) and (118, 90) |
| Nose | around (100, 105) |
| Mouth | around (100, 126) |
| Chin | y = 132 |
| Shoulders | y = 146 and down |

Every part has to work with every head, so check against the widest
(`head/chubby.svg`) and the thinnest (`head/narrow.svg`).

Layers, back to front:

`base/body`, `head`, `base/cheeks`, `facial`, `base/mouth`, `nose`,
`base/brows`, `eyes`, `hair`, `glasses`, `hat`

## Colours the player picks

Use these exact colours where the player's choice should go. They look garish
in the drawing program on purpose; the app swaps them.

| Draw with | Becomes |
|---|---|
| `#00FF00` | skin |
| `#00CC00` | darker skin, for shading |
| `#FF00FF` | hair, brows and beard |

Transparency is kept. All other colours appear exactly as drawn. Don't put a
placeholder in a gradient with another colour unless that is the effect you
want.

## Saving

- Save as plain SVG ("Plain SVG" in Inkscape).
- Illustrator: choose Styling > Presentation Attributes, not Internal CSS.
- Turn text into outlines.
- No embedded photos or bitmaps, filters (blur, drop shadow) or CSS classes.
- Painted in Procreate, Photoshop or on paper? Trace it to vector first, for
  example with Inkscape's Path > Trace Bitmap.

## Add or remove a part

- **Add:** save `<folder>/<id>.svg`, then add a line with the same id to
  `lib/avatar/avatar_parts.dart`. Ids are letters, digits, `-` and `_`, up to
  32 characters.
- **Remove:** delete the file and its line. Players wearing it get the first
  option in that slot.
- Never rename an id or reuse an old one: saved avatars refer to them.
