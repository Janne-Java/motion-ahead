# Architecture and development

Motion Ahead is a static application. Only the visitor's device performs inference, tracks objects and scores predictions. A static host serves the files. There is no application backend, remote model endpoint, account service or project-specific build runner.

## Data flow

1. **Acquire.** `src/media.js` reads a local video or a video-only camera stream. It avoids stacking work when a frame is still being processed. Pointer input and deterministic examples enter without a vision model.
2. **Detect.** `src/vision.js` runs MediaPipe Tasks Vision using local WebAssembly assets. It attempts worker-based execution and has a main-thread fallback. The selected mode loads hand, pose, face or object models as needed. The object detector excludes people.
3. **Associate.** `src/engine.js` assigns observations to tracks. Palm centers use the wrist and four knuckle landmarks. Optional body and gaze signals can influence a forecast. A gap over 230 ms breaks continuity. A webcam offers a 2D image plane and no calibrated physical scale.
4. **Predict.** `src/motion.js` combines short-window velocity, curvature, braking, learned corrections and longer-term motion. It looks for repeated trajectories and angular motion. Outcomes update the weighting of candidates. A recently stable cycle can become misleading after an abrupt reversal.
5. **Verify.** Each prediction records a start, target time and predicted point before the future observation exists. The evaluator waits for the target time, interpolates bracketing observations and rejects gaps beyond its tolerance. It stores error against the original prediction and updates the learner. Different time settings have separate prediction states.
6. **Present.** `src/render.js` draws the current observation, ghost, trajectory and replay. `src/app.js` coordinates activities, dialogs and exports. `src/objects.js` handles detection association, background changes and small user-defined color templates. `src/activities.js` handles interactive challenges.

Vision models locate points and objects. The motion estimator is a separate adaptive algorithm. Teaching a gesture or color pattern does not retrain the vision networks. Unique object identity, future intent and individual finger articulation are outside the scope of the predictor.

## Measurement

For each verified point, divide the Euclidean distance between prediction and observation by the analysis width (1,000 units), then multiply by 100. The on-screen chart uses up to 120 recent verified forecasts for the selected time. Comparisons group by continuous segment, track and start time, and require results at every horizon. Missing tracks can reduce this sample. The longest extrapolation is 5,000 ms.

The command `node tests/benchmark.cjs` outputs JSON with mean error and two baselines for the matched starts. The still baseline holds the original point in place. The linear baseline extends the initial velocity.

| Simulated movement | Matched starts | 1 s | 3 s | 5 s | Still, 5 s | Linear, 5 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Straight line | 76 | 0.17 | 0.65 | 1.15 | 48.54 | 0.00 |
| Steady orbit | 584 | 2.15 | 2.00 | 1.53 | 22.79 | 44.27 |
| Steady orbit after two cycles | 497 | 0.18 | 0.22 | 0.17 | 22.78 | 44.40 |
| Variable orbit with noise | 584 | 3.19 | 6.13 | 6.48 | 21.92 | 44.95 |
| Changing targets and stops | 413 | 18.98 | 20.92 | 20.29 | 23.34 | 53.15 |

Values are percentages of image width. Starts overlap in time. The third row is the second row restricted to starts at or after 4.5 s. The straight segment is 9 s long. All other runs last 35 s. Sampling intervals vary between 19 and 48 ms. The orbit period is 2.173 s. A fixed seed controls the noise and target sequence. Results describe these inputs only. They are unsuitable as estimates of human success rates or end-to-end camera latency.

Reach and game scores use observed events. A first guess must precede the hit. Lead time is the actual time between these events. A selected horizon does not determine the lead time. The position error chart evaluates hand, wrist or pointer positions. It is not a benchmark for gaze, object identification or reaction time.

## Run and rebuild

Open `docs/index.html` in a browser to preview the site. For a loopback-only development server run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and visit `http://127.0.0.1:8000/`. Stop it with Ctrl+C. Visitors to the published site do not use this server.

The checked-in site is ready to serve. With Python 3.10+ and the standard library, run these from the repository root. On Windows, `py -3` can replace `python3`.

```sh
python3 src/inventory.py
python3 src/build.py
python3 src/build.py --offline
python3 src/package.py
```

- `build.py` builds `docs/app.html` from the templates and source modules. Edit `src` before regenerating this file. The landing page and supporting documents in `docs` are separate static files.
- `--offline` writes `dist/MotionAhead.html` with the vision runtime, models, fonts and clip embedded. `package.py` builds this edition and the named release ZIP. Keep generated `dist` files out of the source tree you publish.
- `docs/models` stores local JavaScript resource wrappers. The builder checks their structure and the sample against `docs/samples/ColorBlock.webm`. `src/resources.js` loads required files once per page and permits retry after failure. [Original files and checksums](docs/licenses/SOURCES.txt).
- Use a project site rooted in `docs`. Direct links end with `app.html#five`, `app.html#pointer`, `app.html#sample` or `app.html#guide`. On a standard GitHub Pages project domain, the homepage derives the release link from the hostname and first path segment. A custom domain needs an explicit download link.

## Tests

Pure Node.js tests use built-in modules. The browser suites require Playwright and Chromium. Run the following in a development copy with Node.js 24. Installation is needed only for development tests.

```sh
node tests/core.cjs
node tests/tracking.cjs
node tests/horizons.cjs
node tests/benchmark.cjs
npm install --no-save --no-package-lock playwright@1.62.1
npx playwright install chromium
node tests/browser.cjs
node tests/demo.cjs
node tests/objects.cjs
node tests/site.cjs
node tests/release.cjs
node tests/camera.cjs
```

Set `CHROMIUM_PATH` to use an existing compatible Chromium executable. Tests use synthetic inputs, local files or intercepted HTTP requests. The site test intentionally fails a sample request to exercise retry. No GitHub account or physical camera is required. The counts for the six app suites are 47, 21, 16, 42, 15 and 16. The site, first-run and virtual camera suites add 10 checks each, giving 187 in total. The release checks ran on Linux with Node.js 24 and headless Chromium 131 using software graphics. Test a real camera separately.

Optional experiments in `tests/launches.cjs`, `stops.cjs`, `variation.cjs` and `comparison.cjs` print comparisons with earlier reference implementations. They are diagnostics, not additional pass counts.

## Building the complete distribution

- [Component inventory](COMPONENTS.md) documents the runtime, exact distributed payloads, optional tools and external notices. `src/inventory.py` verifies the checked-in assets independently of the assembled HTML. Run `python3 src/inventory.py --write` only after reviewing changes to the upstream sources, model files, credits and license terms.
- The [PDF guide](docs/Demo-Guide.pdf) is prebuilt. To regenerate it after editing `src/guide.js`, use a separate Python environment with `reportlab==4.4.10` and run `python3 tools/build_guide.py`. The guide builder uses the three redistributable font files in `tools/fonts/`. The application and normal release build need no ReportLab installation.
- `python3 src/package.py` verifies the inventory, rebuilds both HTML editions and creates `dist/MotionAhead_2.3.0.zip`. The visitor folder has a start page, standalone app, documentation, license notices and a copy of every file listed in `DISTRIBUTION.txt` under `Source/`. The release includes a SHA-256 manifest for its contents. Check your local files for personal data before building. Add any intended new files to the allowlist. Do not put generated archives, profiles or recordings on that list.
- To exercise a specific standalone build, set the environment variable `MOTION_APP` to the absolute path of its `MotionAhead.html` before running the browser, demo, objects, release or virtual camera tests. Leave it unset for normal website testing. The site test always simulates an HTTPS project subdirectory.
- The website is published from the public repository’s `docs` directory. The standard Pages domain is used only for source and download links. Downloads use tag `v2.3.0` and asset `MotionAhead_2.3.0.zip`. Release filenames and links are case-sensitive. Check the [release checklist](TESTING.md) before announcing a new version.
- [Project license](LICENSE) and [commercial terms](COMMERCIAL.md) apply to the original project materials. Rebuilding the project does not grant rights to publish or relicense a modified copy.
