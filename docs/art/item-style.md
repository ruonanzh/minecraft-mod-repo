# Item icons

A small silhouette should distinguish the item from similar inventory objects. Check it at actual size against light and dark slots.
Use value changes to separate materials. A narrow highlight can suggest metal or glass.
Keep details that identify the object when zoomed out. A dark outline can help a pale edge disappear less against a bright slot.

For a new vanilla-style icon, 16 by 16 is a useful starting size. For an existing icon, match its actual frame size.
Compare similar items for scale and light direction. Draw an original shape unless the request targets an existing asset.
Preserve transparent space around the silhouette. Avoid a solid background or a fringe from partially transparent pixels.

Check the model's layer order, tint and display transforms. Keep aligned layers on the same canvas.
For animated images, preserve frame order and timing. Preview one frame at a time.
The inventory view approximates a flat icon. It does not apply model transforms, tints or animation.
