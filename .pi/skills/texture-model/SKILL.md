---
name: texture-model
description: "Use for tinting the lit pane of the single-player Waystation Lamp."
---

# Lit pane

## Inputs

Confirm the cooler tint. Keep the frame, unlit state and held item unchanged.
Follow `mod-creator` for proposal approval, project binding and the meaning of `NAME`.

## Procedure

1. Follow the lit state to `lamp_on.json`. Check that `pane` references `pi_lamp:block/honey`.
2. Run `node tools/mod-dev/run.ts tint-pane NAME`. Limit the texture change to `assets/pi_lamp/textures/block/honey.png`.

## Acceptance

Run the matching build, validation and single-player test in `mod-creator`.
Compare held, unlit and lit views against the original. Only the lit pane should change.
Check model references, pixel dimensions and opacity.

## Recovery

If the texture already differs, stop and resolve the conflict. Fix missing textures or broken references before delivery.
After a fix, rebuild and repeat acceptance.
