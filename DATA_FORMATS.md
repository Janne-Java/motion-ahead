# Export formats and interpretation

The app generates local downloads. Use a spreadsheet import dialog with **UTF-8**, comma-separated columns and a period as the decimal separator. Text fields are quoted. A leading apostrophe guards labels that might otherwise be interpreted as spreadsheet formulas. Values in tables exported by the app can be rounded to three decimal places.

## Motion and comparison CSV

| Column group | Meaning |
| --- | --- |
| `source`, `tracking`, `track` | Input type, detector or activity context, and track key. A track label is local to the session. |
| `segment` | A continuous portion of a session. A seek or lost track can interrupt it. |
| `start_ms`, `target_ms`, `horizon_ms` | Time of the prediction, target time, and requested delay, all in milliseconds on the source timeline. |
| `start_x`, `start_y` | Observed point when the prediction was issued. |
| `forecast_x`, `forecast_y` | Position predicted before the target time. |
| `actual_x`, `actual_y` | Later observation, interpolated when a target falls between valid frames. |
| `error_pct`, `still_error_pct`, `linear_error_pct` | Distance error divided by view width and expressed as a percentage, for the model and the two baselines. |
| `gaze_used`, `arm_used` | Flags indicating whether the corresponding cue was used. These are not measurements of intent. |
| `method`, `period_ms` | Estimator selected at prediction time and period of a detected cycle when available. |
| `early`, `arm_launch` | Flags for a forecast near movement onset and a launch cue derived from the arm. |

The analysis view is 1,000 units wide and 600 units high. Coordinates start at the upper left and increase rightward and downward. One view unit is not a physical distance. Test a five-second row by checking that `target_ms - start_ms` is approximately 5,000. For a forecast at (400, 180) and a later point at (430, 220), the miss is 50 units, or 5% of the view width.

**Export CSV** in Motion uses the selected time. **Export comparison CSV** groups starts with all eight valid outcomes. To match rows, use segment, track and start time within one run. A saved Motion run exported through Results can include multiple times. Missing or invalid observations are excluded. Export while the results you need are available. Histories are bounded.

## Other CSV files

- **Objects** records a locked reach prediction, later target, timing and cues. A purple diamond is a visual extrapolation of an object. The reach CSV is an event log, not an object trajectory table.
- **Fake-out** records first and second guesses, target, lead and player. A model miss can count as a point for the player.
- **Reaction** separates movement onset, time to target, target success and prediction. A false start requires another attempt.
- **Gestures** records the early and complete labels and the observed lead. A missing early guess can mean the first part was ambiguous.
- **First-use test** stores task number, prompt title, outcome, elapsed seconds and optional note. A skipped task has no completion time.

## Importable JSON files

**My profile** saves aggregate motion learning by track and time, including counts and fitted-model statistics. Opening a valid profile replaces existing learning and starts a fresh measurement. **My objects** saves up to eight named appearance templates, dimensions, mirror information and small RGB samples. Import adds eligible names subject to capacity. Use a separate copy before retraining or clearing an item.

The current type identifiers are `MotionAhead-motion` and `MotionAhead-objects`. Both use format version 1. The loader also accepts compatible profiles and collections from the previous edition. A CSV cannot restore a session. Custom gesture templates remain in the tab. Read [Privacy](PRIVACY.md) before sharing any export.
