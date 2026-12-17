# Vehicle skins

The runtime reads textures from `assets-src/models/<vehicle-id>/skins/<skin-id>.webp`. The model configuration specifies the skin folder; `src/constants/vehicleSkins.ts` defines available skin IDs and swatches.

## Add a skin

1. Create a texture matching the vehicle UV layout and material arrangement. Existing folders contain `base-color.png`, masks, preset JSON and authoring references.
2. Optionally use the vehicle's `generate-skin.py` script. Install Pillow and NumPy in a Python virtual environment:

```bash
python -m venv .venv
source .venv/bin/activate
pip install pillow numpy
cd assets-src/models/brixen
python generate-skin.py presets/sakura.json skins/sakura.webp --size 1024
```

This example regenerates an existing skin. For a new one, create a new preset and use a new filename; do not overwrite existing artwork unintentionally. The Brixen and Ryvex scripts are model-specific, so check the available part masks and arguments for each.

3. Register a new standard colour in `VEHICLE_COLORS` or a custom design in `VEHICLE_SPECIAL_SKINS`, then check `VEHICLE_AVAILABLE_SKINS`. If a skin is listed for both models, supply matching textures for both or restrict availability explicitly.
4. Select the skin in Settings and test the car in a practice scene. Check material seams, colour space, wheels and fallback appearance.

Run `npm run assets:audit` to confirm that the new texture is configured for the runtime catalog. Unregistered skin files are retained for authoring but excluded from both development asset delivery and the production pack.
