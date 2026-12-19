# Luma Photo Editor

[![Verify Luma](https://github.com/ash-heinz/luma/actions/workflows/verify.yml/badge.svg)](https://github.com/ash-heinz/luma/actions/workflows/verify.yml)

Luma is a local photo editor for people who want manual control over tone and color. It develops camera files, edits images without changing the originals, and exports individual photos or a ZIP. Photos stay on your device. The editor has no account, analytics, remote API or AI features.

![Desktop editor with the histogram, Light and Color controls, and ten sample photos](docs/desktop.jpg)

## Run Luma

Use **Node.js 22 or newer**. The app has no runtime packages to install.

```sh
git clone https://github.com/ash-heinz/luma.git
cd luma
npm start
```

Open [the editor](http://127.0.0.1:4173) in a current Chrome or Edge browser. Select **Import**, drag in a photo, or start with the included samples. Use **More → Check this browser** to test the camera decoder, monochrome export, ZIP generation and storage. To work offline, open the hosted editor once over HTTPS or localhost and let it finish installing. A new version takes over after you close the old tabs.

For a portable copy, run `npm run build` and open **Luma.html**. It includes all ten sample images and the camera decoder. The web and standalone copies use separate browser storage. Keep your originals and export any finished edits before switching.

- [Deployment and rollback](DEPLOYMENT.md)
- [Validation and limitations](VALIDATION.md)
- [Phone layout](docs/phone.jpg)

Use the **Profile** menu and **B&W** switch above Light for a starting point. Hold the eye beside a changed section to check its effect. Press **T** to focus on the photograph. Tab and Shift+Tab move through controls. If the status says **Session only**, choose **Local storage → Retry saving** or export your work before closing the tab.

To try batch editing straight away, press **B**, choose **Golden Hour** under **Edit source**, and select a few photos. Use **Before edits** and **Show preview** to compare. **Export ZIP** produces edited copies without changing the library. **Apply edits** saves the settings to each selected photo.

## Editing tools

- **Edit** now includes profiles, independent profile strength, four parametric curve ranges, curve presets, saturation refinement, targeted color edits, an eight-channel monochrome mix and Point Color. Hold the eye next to a changed section to preview the photo without that section. The effect returns when you release.
- **Masks** supports adding, subtracting and intersecting components, rotating radial masks, setting brush density, renaming, duplicating and inverting. Local controls include color grading, colorize, hue, Point Color, glow, grain, sharpness, blur, noise, moiré reduction and defringe.
- **History** can save named versions. **More → Reference view** compares the current result with an original, a saved version or another photo. Click either image to zoom both views around the same position.
- **More → Organize photo** stores an album, keywords, caption, copyright note, flag and color label locally. Press **G** to search and filter them. Choose **Batch edit results** for the filtered set. Press **X** to reject and **U** to clear a flag. Rejecting a photo leaves it in the library.
- In **Presets**, adjust a selected look from 0 to 200 percent. At zero the previous settings return. **Save to file** exports the current global adjustments as JSON. **Import** reads Luma JSON files and a subset of Camera Raw XMP settings. The XMP reader handles common numeric tone, color, effects, sharpening, noise and HSL attributes. Adobe profiles, masks, embedded LUTs and other unsupported settings are ignored. Rendering is approximate.

## Import and develop

1. Choose **Import**, press **Ctrl+O**, or drag photos onto the editor. You can import multiple files. The latest import is automatically selected for batch work.
2. Luma imports baseline 8-bit and 16-bit RGB or grayscale TIFF strips with no compression or Deflate. It reads the first image. Tiled, layered, LZW and CMYK TIFF files are outside the supported subset. JPEG, PNG, WebP, AVIF, BMP and GIF import depend on your browser's still-image support. Luma tries local sensor decoding for camera formats including DNG, NEF, CR2, CR3, ARW, KDC, RAF, ORF and RW2. Support varies by model and compression. A file extension alone cannot guarantee compatibility.
3. A **RAW** badge means the decoder processed camera data. In **Edit**, choose **Develop RAW** to change camera, daylight or auto white balance, highlight handling, demosaicing quality, automatic or manual brightness, and exposure compensation. Developing reads the original file again and keeps your other edits. History lets you revisit a previous development during the session.
4. A **PREVIEW** badge means only an embedded JPEG could be opened. The preview remains editable at its own resolution and the RAW controls are unavailable. The import summary identifies these files and any unreadable files separately. If a camera file is unsupported, try a compatible DNG or a high-quality JPEG.
5. Press **I** for dimensions and available camera metadata. The same panel can duplicate a photo or remove a local import from Luma. The source file on disk stays intact.

## Editing a photo

- Scroll through **Edit** for Light, Color, Tone Curve, Color Mixer, Color Grading, Effects, Detail, Optics, Geometry and Calibration. Click a numeric value to type it. Double-click a slider to reset it.
- In the tone curve, click to add a point and drag to move it. Double-click an interior point to remove it. In the mixer, choose one of eight color ranges. In grading, pick shadows, midtones, highlights or global color. Angle sets hue and distance from center sets saturation.
- In **Crop**, choose an aspect ratio, rotate, straighten or flip. Drag a corner to resize. Drag inside the box to reposition. Choose **Done** to return to the edited view.
- In **Masks**, choose brush, linear gradient, radial gradient, color range or luminance range. Paint, drag or sample on the photo. Hide the overlay to judge the effect. A new mask starts with neutral settings.
- In **Heal**, click a spot and drag the source circle to a clean patch. Choose **Clone** for a direct copy. Set brush options before applying a new spot.
- **Presets** lets you save global looks. **More** includes copy and paste for transferring settings from one photo to another.
- **Compare** shows a draggable split. Hold the backslash key to inspect original tones. **Export** saves one edited copy with optional resizing and a text watermark.

## Precise controls

- **Histogram** shows the RGB distribution. Move over a photo to see percentage readouts. Drag left or right in one of the histogram's five zones to change blacks, shadows, exposure, highlights or whites. Double-click a zone to reset.
- **Color Mixer** includes on-image Hue, Sat and Luma targets. Choose a target, then drag horizontally across a color. Press **V** for monochrome. In monochrome, the mixer controls how bright each original color appears.
- **Point Color** starts from a sample on the original. Add up to eight swatches and select each to refine hue, saturation, luminance and range. Temporarily turn on **Visualize range** to check isolation. Only the edits export. For a selection confined to one area, use Point Color inside a mask. A local mask holds one sample.
- **Effects** adds glow radius and threshold, vignette style, roundness and highlight protection, and grain size and roughness. Change the corresponding amount first. **Detail** adds sharpening detail, luminance detail and contrast, and color detail and smoothness. Inspect these at actual pixels.
- **Optics** corrects lens falloff, distortion, red/cyan and blue/yellow displacement. Use the fringe picker on a purple or green edge. **Geometry → Guided perspective** takes two lines on parallel edges, both vertical or both horizontal. It replaces perspective settings and uses a constrained crop. **Crop → Level** rotates a drawn line toward horizontal or vertical. Choose a custom ratio or a different grid as needed.
- In **Heal**, enable **Visualize spots** to inspect small blemishes. For red eye or pet eye set the pupil size and click its center. Each repair is reversible. The visualization never exports.

## Merge photos

Under **More → Photo merge**, select 2 to 9 images with a common aspect ratio. Luma uses the current edits on each input. Choose **Preview** and inspect the alignment. **Merge to new photo** adds an sRGB PNG to your library.

- **Exposure fusion** blends different exposures of the same view. Use the middle exposure as the reference for movement reduction. The result is a tone-mapped standard-dynamic-range image. It does not store a scene-linear HDR negative.
- **Panorama** joins overlapping frames in click order from left to right. Use a level horizon and similar exposure and scale. Auto align estimates translations by normalized correlation. Disable it to set overlap manually. Rotation, large perspective differences or parallax can leave visible seams. Panorama projection choices are limited to a flat stitch.
- The largest selectable input edge is 4096 pixels. The merge limits are 52 million input and 28 million output pixels. Smaller sizes use less memory.

## Batch workflow

1. Start on the photo whose edits you want to copy and press **B**. Click thumbnails to select or deselect them. Shift-click to change a range. Use **All**, **Imports**, **Flagged** or **Clear** to replace your selection. Selection spans pages. Inside Batch, **Ctrl+A** selects all photos when focus is outside a form field.
2. Choose **Keep individual edits**, **Match** the active photo, or a built-in or saved preset. Select which adjustment groups to sync. The checked groups replace those settings on each target. Other groups, crop, rotation, local masks, repairs and RAW development stay specific to each photo.
3. **Before edits** previews original tones with the crop and orientation retained. Switch back to **Show preview** before applying or exporting.
4. **Apply edits** records a history step on each photo that changed. **Undo last batch** restores the last group in the current session. It skips photos with later edits. Individual history is still available.
5. **Export ZIP** renders the selected previews without requiring Apply. Set JPEG, PNG, WebP or TIFF, size, quality where applicable and optional credit. Duplicate filenames receive numeric suffixes. Large sets split into separate ZIP downloads around 480 MB. You can cancel a running export. If some files fail, Luma lists them and offers the successful exports.

## Shortcuts

| Action | Key |
| --- | --- |
| Import, batch, export | Ctrl+O, B, Ctrl+Shift+E |
| Undo, redo | Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y |
| Copy, paste global edits | Ctrl+C, Ctrl+V |
| Previous or next photo | Left or right arrow |
| Filmstrip, all photos, info | F, G, I |
| Rate, clear rating, flag | 1 to 5, 0, P |
| Crop, edit, mask overlay | R, E, O |
| Compare, clipping warnings | Y, J |
| Fit, actual pixels, focus view | Ctrl+0, Z, T |
| Open shortcut help | ? |

## Export choices

The regular **Export** button writes the edited image in 8-bit sRGB. TIFF preserves alpha without lossy compression. Individual and batch exports offer output sharpening and text watermark position and opacity. **Save untouched original** downloads the source file. On a supported camera file, **Developed 16-bit TIFF** uses the camera's white balance, demosaicing, brightness, highlight and exposure settings at full resolution. It runs a separate high-precision RAW conversion before cropping, masking or other editor adjustments.

## Storage and limits

The browser profile holds imported photos in IndexedDB and settings and custom presets in local storage. Keep your original files and export copies you need. Clearing storage, private browsing or moving the HTML file may make saved work unavailable. Undo history is session-only. For an upgrade, use the same browser profile and keep the offline editor at the same location when possible.

The development stage uses LibRaw and creates a lossless PNG of the developed 8-bit sRGB pixels for subsequent editing. The original RAW is kept for reprocessing. This is an 8-bit editing pipeline. Exports omit the original metadata. A browser that lacks a requested encoder may save PNG instead. The maximum RAW file size is 320 MiB. Full sensor processing and export are limited to 64 megapixels and 16,384 pixels per side. Lower limits can apply with constrained memory. A shorter long edge, fewer photos per batch or fewer detail effects can help. Previews use reduced resolution, so grain, sharpening and other fine detail can differ slightly at export size.

## Source and checks

- The HTML, CSS and icons in **dist** define the workspace. **app.js** manages photo selection, controls, history and persistence.
- **studio.js** defines the additional adjustment and masking controls. **library.js** manages reference views, versions, preset exchange, catalog filters and TIFF support. **merge.js** implements the alignment and merging tools.
- **engine.js** implements the pixel pipeline. **raw.js** runs the camera decoder and **batch.js** handles selection, previews, synchronization and ZIP export.
- **vendor** contains the unmodified LibRaw-Wasm module, WebAssembly binary and notices. Decoder notices are also accessible from **More**. **decoder.js** is generated from these assets and the synthetic test chart in **diagnostic.cjs**. The ten sample photos are generated examples. No camera test files or personal photos are bundled.
- From this directory, run `node bundle.cjs` to regenerate **dist/decoder.js** and **Luma.html**. Run `node verify.cjs` for the dependency-free tests of pixel adjustments, persistence and editing controls.
- For native canvas checks, install `@napi-rs/canvas` in the development environment and run `node audit.cjs` followed by `node visual-qa.cjs`. An example with additional camera fixtures is `node visual-qa.cjs photo.nef photo.cr2`. These files must be supplied locally. The script writes rendered proofs and a sample ZIP to **qa-output**. Use `node diagnostic.cjs test.dng` to create a small Bayer test file.
- **VALIDATION.md** describes the results, limitations and test environment.
- The native checks execute the bundled rendering and worker programs with test adapters. The browser suite runs the hosted app and the standalone HTML in Chrome. See **DEPLOYMENT.md** for test instructions.
