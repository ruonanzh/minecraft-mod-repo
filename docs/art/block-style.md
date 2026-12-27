# Block textures

Choose a pixel density that fits neighboring blocks. A new vanilla-style full face commonly starts at 16 by 16.
Match the actual PNG and frame size for replacements. Confirm which model faces share the texture.

For a continuous surface, compare the left edge with the right edge and the top with the bottom.
A 3 by 3 tile preview reveals borders, repeating highlights and diagonal patterns.
For framed panels, keep intended borders consistent. Vary local contrast to avoid an accidental repeating focal point.

Compare grain direction and details across corners. Check each rotated state and the item representation.
An opaque face needs complete coverage. For holes or translucent pixels, check the model and render type.
For related states, preserve landmarks so the change reads as a change in the same block.

The cube preview uses the input on the front. Optional top and right textures replace the other faces.
It uses simple lighting and full faces. It cannot reproduce custom UVs, transparency sorting, world lighting or model rotation.
