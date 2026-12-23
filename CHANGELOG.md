# Release history

## 2.3.0 · Complete project download

- Open a guided five-second example from Start here. A replay shortcut appears once a long forecast can be checked.
- The timing controls display a unit on every button. Replay keeps the chosen forecast time. The linked example respects reduced-motion preferences.
- Changing activities dismisses an outstanding sample load. A late failure cannot replace the feedback for a different source.
- The named release now includes the full source tree, build scripts, test suites, optional printable-guide builder, asset inventory and component notices.
- Added a personal use and evaluation license with a separate written commercial licensing process for the original project materials. Third-party terms are unchanged.
- Added release and virtual camera regression checks. See [Testing](TESTING.md).

## 2.2.0 · Motion Ahead

### For visitors

- English interface, walkthroughs, tooltips, validation messages, game instructions and CSV columns.
- A five-second example, pointer experiment, sample video and 18-part guide accessible directly from the project page.
- Second-based labels for the 1 s, 3 s and 5 s forecasts across the controls, replay and comparison table. CSV timestamps stay in milliseconds.
- A standalone HTML download with the local models, printable guide, first-use checklist and test results.

### For maintainers

- Load the vision runtime and selected models on demand in the hosted edition. Keep the example and pointer paths independent of vision assets.
- Preserve imports of compatible version 1 profile and object JSON files from the previous edition.
- Include build and release scripts, browser tests for project subdirectory hosting and a reproducible synthetic motion benchmark.

### Known limitations

Stable repeated movement can be easier to forecast than a single reach. Abrupt changes, dropped frames, occlusion and poor lighting can cause substantial errors. Browser camera access and video codec support vary. Gaze is experimental. The application cannot determine a person’s future decisions.
