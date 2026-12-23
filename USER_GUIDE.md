# Motion Ahead 2.3.0 · User guide

## Start here

Use the project website or extract the release ZIP and open **MotionAhead.html** in a recent desktop Chrome or Edge browser. Open **START-HERE.html** inside the full ZIP for a menu of the app, printable lessons, test results and terms. For an audience, test the downloaded edition on the presentation device in advance. You can try the first three activities with the camera off.

| Goal | Steps | What to expect |
| --- | --- | --- |
| Check a five-second prediction | **Start here → Watch a 5 s forecast**. Wait about 15 seconds. Choose **Replay 5 s → Largest error**. | The yellow ring shows the outcome. The distance from purple to yellow is the miss. |
| Surprise the predictor | Choose **Pointer**, draw a circle, then suddenly stop or switch direction. Keep your finger down on a touch screen. | The purple ghost initially follows the earlier motion. |
| Recognize a new object | Choose **Objects → Try sample video → Show the block → Teach object**. Name it, select **Teach**, then **Play motion**. | The block leaves and comes back larger. Watch for your label. |

If the example is paused because you prefer reduced motion, press **Play** when ready. The replay shortcut appears under the example once a long prediction has an observed result. You can also choose **Motion → Try a rhythm** and set a time yourself.

For a guided presentation choose **Help → Demo guide**. Open **Demo-Guide.pdf** for the same 18 topics in print. The separate **User-Test.html** records an anonymous first-use test. **Validation.html** explains the benchmarks. In a source checkout, these three files are in the `docs` folder. Open **Help → How it works & license** for a summary of the components and terms.

## Motion and timing

Mint shows the observed position. Purple shows a forecast. A dotted line joins estimated positions, while the trail shows earlier observations. A repeating path may be drawn as a single cycle. Turn **Forecast path** or **Trail** off to simplify the view.

Choose 100, 200, 300, 500 or 750 milliseconds, or 1, 3 or 5 seconds. Wait for continuous motion for at least the selected duration. **Auto** needs 20 matching observations and favors the longest time where at least 75% of predictions fall within 5% of the view width. You can override it at any time.

**Replay** uses tracked points from recent motion. Choose a time, step through a turn, or play at 0.25×. **Compare forecast times** uses the same starting observations for all eight times. The alternatives assume the point stays still or continues at a constant velocity. In a 1,000-pixel-wide view, a 3% error means 30 pixels.

## Camera and video

- **Start camera** requests video only. Use front lighting and a stable camera. Keep both wrists visible for **Both hands** or step back for **Full body**. Try **Body & hands** on faster devices.
- The settings next to **Tracking** control camera, resolution, mirroring, the background image and active hand. **Gaze** is optional. Follow six dots while holding your head still. Recalibrate after moving or resizing the window.
- **Open video** accepts a local file the browser can play. The included `samples/ColorBlock.webm` is a useful check. Playback at half speed needs ten real seconds to reveal a five-second outcome. Seeking starts a new measurement segment.
- **Pause** keeps a live camera open. Choose **Stop camera** and check the camera indicator before leaving. Use **Close video** to finish a local clip.

## Objects and reaches

With a fixed camera, choose **Objects → Detect objects**. Try a book or a cup. For something unfamiliar, clear the view and select **Capture background**, then introduce the item. Remove your hand and wait. Shadows and changing light can also trigger a new item.

To recognize it later, select **Teach object** and drag around a distinctive pattern. Adjust the box with the controls or the arrow and plus/minus keys. Name it, then choose **Teach**. **My objects** can save, open or retrain up to eight learned patterns. Try a similar angle and light when bringing one back.

**Add** places a manual target. Give it a unique name and radius. You can move, remove or undo a change. Start outside every target and reach toward one. A purple ring marks a locked guess. Enter a different circle to challenge it. The score is a direction cue, not a probability. You can use up to 12 target circles.

## Games and gestures

- **Fake-out** rewards a different hit after the first guess locks. Start at the center, wait for the cue and change direction after the guess. **Two players** gives each player five attempts.
- **Reaction** lights a target after a random delay. Reach for it only after the cue. A false start requires a retry. The median uses successful attempts.
- **Gestures** recognizes left and right swipes. Use **Teach** and repeat a named stroke three times. Try the shape at another speed and compare **First guess** to **Full gesture**. Up to three custom gestures live in the current tab.
- For keyboard play, choose **Pointer**, focus the view and press Enter to center. Use the arrow keys to move. Esc cancels many dialogs and placement actions.

## Results and files

**Export CSV** downloads verified results for the current activity. **Export comparison CSV** exports all eight times at matched starts. Use UTF-8, commas and decimal points. Timing columns use milliseconds. **Results** keeps the current experiment and up to six past runs. Export before closing the tab.

In **My profile**, save or open a JSON motion profile. Importing a valid profile replaces the current learning. **Clear learned data** clears profile learning. A fresh tab starts a fresh session. Downloaded files remain on the device. Read [Privacy](PRIVACY.md) before sharing.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| Camera blocked | Check the lens cover, browser and system permissions. Close competing camera apps. Try the HTTPS site if the browser blocks local camera access. |
| Tracking starts slowly | Allow model files to finish loading. Try the downloaded edition, one tracking model and **Use light mode**. Check WebAssembly and WebGL support. |
| Video cannot open | Try the supplied block clip. Browser codec support varies. Use a short supported file and keep this tab visible. |
| Empty chart | Keep one track visible continuously for 10–15 seconds. Avoid seeking or lifting your finger. |
| False object | Stabilize the camera and lighting. Capture an empty background again or retrain with a distinctive edge. |
| A profile or collection will not import | Choose the correct JSON type exported by the app. Keep a backup before replacing learned data. |

## Permissions

Use the [personal license](LICENSE) for private non-commercial use or evaluation. For business use, see [Commercial licensing](COMMERCIAL.md). See [Data formats](DATA_FORMATS.md) for all exported fields.
