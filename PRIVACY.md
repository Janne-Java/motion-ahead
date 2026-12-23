# Privacy and local data

Motion Ahead analyzes input in the browser running the app. The application has no user accounts, analytics scripts, advertising, cloud inference endpoint or results database.

## What leaves the device?

- **Offline download.** MotionAhead.html embeds its code, fonts, sample and vision resources. It runs with the network disconnected. Downloading the ZIP itself is a request to its host.
- **Website.** Your browser requests static files, including optional model files when a feature needs them. GitHub Pages [logs visitor IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). A request may indicate which feature was loaded. The app does not upload frames, movement results, selected files or profile contents.
- **External links.** Following a link to GitHub or another website takes you to that service. Its own policies apply.

## What stays in the session?

Camera access starts with **Start camera**. The app requests video with audio disabled. It processes frames in memory for tracking, optional gaze estimation, pattern matching or comparison against a captured background. Replay uses a short buffer of tracked positions. No camera recording is created.

**Pause keeps the webcam active.** Hiding its image also keeps the webcam active. Select **Stop camera** and check the indicator. Ask everyone in view for permission. Use Pointer or the sample if anyone prefers to stay off camera.

Learning, saved-in-tab results, gesture examples, objects and test notes are held in memory. Close the tab and open a fresh one between participants. This does not revoke permissions remembered by the browser or clear the browser’s download history, file cache or operating-system backups.

## Files you choose to export

| File | Possible contents |
| --- | --- |
| Results CSV | Times, positions, scores, target or gesture names, track labels and errors |
| Profile JSON | Fitted motion statistics and counts for different tracks and times |
| Object JSON | Names, sizes, mirror settings and a 10 × 10 color sample of each learned item |
| First-use CSV | Task outcomes, time spent and the notes typed by the observer |

Store these files privately and delete them when no longer needed. Avoid sensitive images, names or notes. Clearing the app cannot remove copies you have downloaded, synchronized or shared. Use synthetic data when reporting a problem.
