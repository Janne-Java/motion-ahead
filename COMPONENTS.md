# Motion Ahead 2.3.0 · Components and provenance

This inventory separates the application, assets included in the release, optional development tools and hosting. All runtime code and model payloads ship with the project. The release includes the full project in `Source/`. The paths below are relative to that directory or the repository root.

[Source URLs and original hashes](docs/licenses/SOURCES.txt) · [Machine-readable inventory](docs/licenses/Components.json) · [Third-party notices](docs/licenses/Third-Party-Notices.txt) · [Project terms](LICENSE)

## Application code

| File | Responsibility |
| --- | --- |
| [page.html.in](src/page.html.in), [style.css](src/style.css) | Page structure, inline SVG controls, responsive layout, focus, reduced motion and themes |
| [start.js](src/start.js), [app.js](src/app.js) | Entry links, interaction state, keyboard and touch, dialogs, measurement history and local exports |
| [motion.js](src/motion.js) | Short-window dynamics, trajectory analysis, adaptive regression, rhythm detection, long forecasts and the Fake-out challenge |
| [engine.js](src/engine.js) | Track assignment, body and gaze cues, profiles, eight horizons, replay, reach decisions and matched comparisons |
| [objects.js](src/objects.js) | Template validation, appearance matching, change detection and moving target tracks |
| [activities.js](src/activities.js) | Reaction game, gesture learning and early recognition |
| [media.js](src/media.js), [vision.js](src/vision.js) | Video and camera lifecycle, decoding, frame scheduling, model workers and fallback |
| [render.js](src/render.js) | Canvas drawing, simulated examples, charts and replay visualization |
| [resources.js](src/resources.js), [resources.html.in](src/resources.html.in) | Same-site resource loading, embedded fonts and offline payload slots |
| [guide.js](src/guide.js) | English content used by in-app help and the printable guide |
| [build.py](src/build.py), [inventory.py](src/inventory.py), [package.py](src/package.py) | Build, resource verification and release assembly |

The website in [docs](docs/) also contains the project homepage, project information, a test report and a timed first-use checklist. They are static HTML, CSS and JavaScript. No server API, accounts, remote inference endpoint, advertising, external analytics or package download is required while using the extracted app.

## Vision runtime and models

| Component | Version and format | Use and provenance |
| --- | --- | --- |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) | [@mediapipe/tasks-vision 0.10.35](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz) | JavaScript vision bundle, WebAssembly loader and WebAssembly binary. CPU delegate, worker when supported. [Upstream clarification](https://github.com/google-ai-edge/mediapipe/issues/6306) |
| [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) | Full, float16 v1 | Palm detector, hand landmarks and handedness metadata. Up to two hands. [Model card](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) |
| [Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) | Lite, float16 v1 | Pose detector and landmark model for one person. [Model card](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) |
| [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) | float16 v1 | Face detector, landmarks, geometry metadata and bundled blendshape model. The app extracts selected eye and reference points for optional gaze. [Model card](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) |
| [Object Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector/web_js) | EfficientDet-Lite0, int8 v1 | TensorFlow Lite model and labels. The app supports 79 object classes and excludes person detections. [Model card](https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0) |

MediaPipe is credited to the MediaPipe Authors. The runtime and model distributions above identify Apache License 2.0. See the [license text](docs/licenses/Apache-2.0.txt) and linked sources. The app stores the upstream payloads in base64 and gzip wrappers under [docs/models](docs/models/). It restores the original bytes at runtime. The network weights have not been retrained. The gesture and color-template features use local examples independently of these weights.

The original 0.10.35 package used here did not include a separate NOTICE file. The supplied [supplemental notices](docs/licenses/Third-Party-Notices.txt) come from the third-party acknowledgments of a different distribution, MediaPipe Tasks Vision 1.5.0. The inventory preserves all 129 notice section headings in order. **Those headings are not a verified list of libraries linked into 0.10.35.** A complete exact transitive dependency graph for the precompiled WebAssembly binary was unavailable. The project does not load a second MediaPipe runtime.

## Fonts and project assets

| Resource | Version or format | Where it is used |
| --- | --- | --- |
| [Manrope](https://github.com/google/fonts/tree/main/ofl/manrope) | 4.505, variable and Bold | Interface and PDF headings. [SIL OFL 1.1](docs/licenses/OFL-Manrope.txt) |
| [IBM Plex Mono](https://github.com/google/fonts/tree/main/ofl/ibmplexmono) | Medium 2.3 | Timing and status labels. [SIL OFL 1.1](docs/licenses/OFL-Plex.txt) |
| [IBM Plex Sans](https://github.com/google/fonts/tree/main/ofl/ibmplexsans) | Regular and Bold 3.201 | PDF navigation and body. [SIL OFL 1.1](docs/licenses/OFL-PlexSans.txt) |
| [ColorBlock.webm](docs/samples/ColorBlock.webm) | VP8, 900 × 540, 24 frames/s, 24 s | Pre-rendered synthetic practice sequence. No camera footage or audio. The standalone app includes the same bytes. |
| [forecast.svg](docs/forecast.svg), [Preview.png](docs/Preview.png) | SVG and PNG | Explanatory vector graphic and share card based on the simulated hand view. No personal photograph. |
| [Demo-Guide.pdf](docs/Demo-Guide.pdf) | 18 A4 pages | English demonstrations with internal navigation. Built from the in-app guide with [build_guide.py](tools/build_guide.py). |

The finished clip and preview image are distributed as static assets. Rebuilding the app reuses these files. The release does not require the original rendering environment.

## Platform and optional development tools

- The browser provides JavaScript, the DOM, SVG, Canvas 2D, WebAssembly, Web Workers, WebGL support for vision, Blob URLs, DecompressionStream, ImageBitmap, media playback, MediaDevices, pointer events, keyboard input, downloads and the Fullscreen API where available. Hardware and codec support vary. No browser binary ships in the release.
- The packaged application build uses Python 3.10+ and its standard library. The release check used Python 3.12.16. Recreating the PDF separately used ReportLab 4.4.10 and the font files in [tools/fonts](tools/fonts/).
- The test suite uses Node.js built-ins. Browser testing used Node.js 24.24.0, Playwright 1.62.1 and Chromium 131.0.6778.0 with software graphics. Additional checks used a virtual camera, axe-core 4.14.1, Poppler, pypdf, fontTools, FFprobe, Pillow and lxml. These are development and inspection tools, outside the browser payload.
- Sample trajectories and browser fixtures are programmatically generated. Earlier motion implementations in [tests](tests/) are reference code for comparison runs. Tests do not require private recordings. See [the test instructions](TECHNICAL.md#tests).
- GitHub hosts the public repository, serves the optional static project site through GitHub Pages and distributes named release assets through GitHub Releases. Visitors run the code locally. GitHub receives ordinary hosting requests as described in [Privacy](PRIVACY.md).

## Checking the inventory

Run `python3 src/inventory.py` from the repository root. The check decodes the seven vision payloads, compares original SHA-256 values, inspects task members and labels, inventories the fonts and project assets, and checks the supplemental index. The inventory is a project-specific JSON file. It describes the artifacts and their provenance, without claiming that every compiled dependency was independently audited.

Third-party licenses continue to apply independently. The [commercial licensing policy](COMMERCIAL.md) applies to original protected Motion Ahead materials.
