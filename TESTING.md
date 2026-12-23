# Release checks and manual testing

## Automated checks

Run the commands in [Technical notes](TECHNICAL.md#tests) from a clean working copy. A successful run ends with a passed-test count for each suite. Run the synthetic benchmark separately. Large errors after unpredictable changes are expected and must remain visible.

| Suite | Coverage |
| --- | --- |
| `tests/core.cjs` | Temporal causality, gesture recognition, reaction scoring, eye cues and target logic |
| `tests/tracking.cjs` | Object mapping, names, motion, template validation, lighting and occlusion |
| `tests/horizons.cjs` | 1, 3 and 5 second timing, independent hand rhythms, interruptions and stops |
| `tests/browser.cjs` | Touch, keyboard, dialogs, permission failures, comparison, games and exports |
| `tests/demo.cjs` | All 18 lessons, built-in practice video, teaching and return at a larger size |
| `tests/objects.cjs` | Synthetic video input, learned objects, undo, collections and interrupted tracking |
| `tests/site.cjs` | Project hosting at a subpath, loading on demand, retry, camera consent and checklist CSV |
| `tests/release.cjs` | First-run guidance, timing labels, selected-time replay, accessibility preferences and cancellation |
| `tests/camera.cjs` | Virtual camera startup, switching detectors, optional gaze, pause, light mode and stream release |

## Before sharing a release

1. Extract the named asset to a fresh folder. Disable the network and open **MotionAhead.html**. Check **Start here → Watch a 5 s forecast**. If reduced motion is enabled, use Play when prompted.
2. Wait about 15 seconds. Open **Replay 5 s**, select **Largest error** and inspect the purple prediction against the yellow result. Repeat with a sharp reversal in Pointer mode.
3. Use **Objects → Try sample video → Show the block**. Teach a distinctive name. Play motion and confirm whether the block is recognized on return. Repeat with a new tab to check that the learned pattern is gone.
4. Test with an actual camera in the intended environment. Grant or deny access. Try both hands, a full-body view, low light and a manual stop. Verify the browser camera indicator is off after **Stop camera**. Never use a private recording as a public fixture.
5. On a phone, check the timing buttons and use one finger to draw. On a desktop, navigate the controls with Tab, press Enter to activate a control and close dialogs with Escape. Check zoomed text and high-contrast settings.
6. Export a comparison table and open it in a spreadsheet. Check that the 5,000 ms rows use a target exactly five seconds after the start within rounding tolerance.
7. In a signed-out window, verify the live project site, repository, license, download, ZIP extraction and release checksum. Test again with the publishing computer off.

## Human evaluation

Open **User-Test.html** beside the app. Give a first-time participant one task at a time. Avoid teaching the interface before they try. Record independent completion, help, a failed attempt or a skip. Ask what the colors mean. Export anonymous notes, then close both tabs.

Browser automation, synthetic tests and virtual cameras check behavior in controlled conditions. They do not measure real user comprehension or establish accuracy on a particular camera. No independent human study, production traffic test or public deployment is claimed.
