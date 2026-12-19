# Luma verification notes

## What was measured

The first audit on the preceding editor found 14 failures in 31 checks. Multiple checks measured the same property at different brightnesses. After the fixes all 31 passed. The expanded suite now passes 212 numerical or directional checks.

| Area | Evidence |
| --- | --- |
| Exposure | Converted the unedited and edited ramps back to linear light. One positive or negative stop doubles or halves the measured light within quantization tolerance. |
| Tone and color | Tested neutral ramps, extreme slider settings, curve channels, hue bands, mixer isolation, black and white behavior, grading zones, temperature, tint, profile strength and full desaturation. |
| Spatial adjustments | Tested local contrast, glow above and below threshold, sharpening radius, noise controls, grain, vignette, perspective and matching geometry before and after a crop. |
| Masks and repairs | Checked brush coverage and erasing, range selection independent of white balance, mask add/subtract/intersect, inversion, amount, visibility, individual local controls, red eye, pet eye and cloning from outside a crop. |
| Merge | Matched known overlap on synthetic and photographic inputs, compared a reconstructed strip with its source and inspected an exposure blend. |
| Sliders and output | Checked 174 distinct data bindings from the generated controls for numeric range, current value, change handling and valid reset defaults. Compared the main worker's output to an export at the same dimensions with combined edits. |
| Persistence | Exercised session history, saved settings, named version restore, filters, undo after batch edits, selective sync, custom presets, partial XMP, and rejection of malformed preset curves. |
| Files | Decoded four real camera inputs and a synthetic Bayer DNG. Verified 8-bit and 16-bit TIFF files with an independent reader. Checked the ZIP directory, CRCs, duplicate and Unicode names and decoded JPEG, PNG and WebP export entries. |

## Real camera test inputs

| Camera | Type | Decoded pixels |
| --- | --- | --- |
| Kodak DC50 | KDC | 768 × 512 |
| Nikon D3S | NEF | 4284 × 2844 |
| Canon EOS 40D | CR2 | 1944 × 1296 |
| Sony ILME-FX30 | ARW | 6240 × 4168 |

These tests required sensor decoding. Embedded JPEG fallback was disabled. Test photographs are excluded from the archive. The 16-bit TIFF made from the Kodak input contained 1,169,639 channel samples that were not multiples of 257. This confirms that the separate development export retained precision beyond 8 bits.

## Reproducing the checks

Use a recent Node.js with built-in Blob and WebAssembly support. No npm installation is required to run the editor. Install @napi-rs/canvas for the two native raster tests.

```sh
node bundle.cjs
node verify.cjs
node audit.cjs
node visual-qa.cjs
```

To include camera data, provide paths after the last command. The first RAW fixture also exercises changing development settings and making a 16-bit TIFF. The visual tests create a directory called qa-output. It may contain derivatives of any photos you supply. Keep those local unless you have permission to share them.

## Limits

The checks execute the editor and its worker programs using native canvas and test adapters for browser services. They do not demonstrate that every pointing gesture, device-specific layout, file permission or browser download works. Browser policy prevented a live page check in this environment. **More → Check this browser** runs a small local diagnostic with an internally generated DNG and an included sample photo.

The editor uses original approximations for photographic controls. A setting with the same name and value as another editor can produce a different result. There is no Adobe camera or lens database, cloud catalog sync, scene-linear HDR editing, full XMP compatibility or AI processing. The main pixel pipeline is 8-bit sRGB. The 16-bit TIFF export is specific to RAW development.
