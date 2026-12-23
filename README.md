# Motion Ahead

[Try the live demo](https://janne-java.github.io/motion-ahead/) · [Download the full ZIP](https://github.com/Janne-Java/motion-ahead/releases/download/v2.3.0/MotionAhead_2.3.0.zip) · [User guide](USER_GUIDE.md) · [Components](COMPONENTS.md) · [Commercial licensing](COMMERCIAL.md)

**Where will your hand be in five seconds?** Watch a forecast appear, change direction and replay what actually happened. Motion Ahead is a browser experiment in motion prediction for a mouse, touch screen, webcam or local video.

**Try it online** via the website in the repository’s **About** section. **Run it offline** via **Releases → v2.3.0 → Assets → MotionAhead_2.3.0.zip**. The first demo works without a camera.

**Free for personal use and evaluation.** [License](LICENSE) · [Commercial use](COMMERCIAL.md) · [All components](COMPONENTS.md) · [Privacy](PRIVACY.md)

![Motion Ahead running the five-second example with a mint hand and a purple forecast](docs/Preview.png)

## A 30-second experiment

1. Open **Try the 5 s demo** on the website. In the download, open **MotionAhead.html** after extracting the ZIP and choose **Start here → Watch a 5 s forecast**.
2. Let the example run for 15 seconds. Choose **Replay 5 s → Largest error**. If your device limits motion, press Play first. Purple shows the original prediction. Yellow marks the observation five seconds later.
3. Switch to **Pointer**. Draw a steady circle, then reverse direction. Open **Compare forecast times** to see how quickly the model lost its advantage.

## What you can explore

| Experiment | What to look for |
| --- | --- |
| Motion | Follow palms, wrists and body landmarks. Compare eight forecast times from 100 ms to 5 s against two simple baselines. |
| Objects | Find common objects, compare an empty scene with a new one, or teach a patterned item. Watch it return in the sample clip. |
| Games | Beat a locked prediction in Fake-out or measure reaction time. Take turns with a second player on the same device. |
| Gestures | Teach a motion three times and compare the first guess with the completed gesture. |
| Results | Replay tracked points, compare recent runs, export CSV tables or save a local motion profile. |

## Online and offline

The website loads the vision models on demand. The downloadable edition includes the models, fonts and a sample video in a self-contained HTML file. On a computer, extract **MotionAhead_2.3.0.zip** and open **MotionAhead.html** in a recent Chrome or Edge browser. The automatic **Source code** downloads contain the development project. The named release asset includes both the ready-to-run edition and a complete copy of the source project in **Source/**. Open **START-HERE.html** for the menu of offline resources. No installation is needed.

No sign-in, API key, server process or installation is required to use the app. Your own browser runs the analysis. Video, camera frames and learned patterns stay on your device. The hosting provider receives ordinary web requests when you use the online version. See [Privacy](PRIVACY.md).

## How accurate is it?

The forecast is a position estimate in the image. A model can learn a rhythm and still miss an unexpected change of direction. These are **mean errors as a percentage of the view width** on simulated paths. Lower is better.

| Motion | 1 s | 3 s | 5 s |
| --- | ---: | ---: | ---: |
| Steady orbit, including initial learning | 2.15% | 2.00% | 1.53% |
| Variable orbit with noise | 3.19% | 6.13% | 6.48% |
| Changing targets and stops | 18.98% | 20.92% | 20.29% |

Real people, lighting, occlusion and devices can change these results. A five-second setting does not guarantee five seconds of warning. Keep this experiment out of safety-critical decisions. [Method, limitations and test commands](TECHNICAL.md#measurement).

## What powers the app?

MediaPipe Tasks Vision 0.10.35 locates landmarks and objects on the device. Its four optional model bundles cover hands, pose, face landmarks and EfficientDet-Lite0 object detection. A separate motion estimator uses recent velocity, changes of direction, braking and repeating patterns. Earlier forecasts are saved before actual positions arrive. No remote prediction service is involved.

## Project guide

| I want to… | Read |
| --- | --- |
| Try a feature or solve a problem | [User guide](USER_GUIDE.md) · [18 walkthroughs (PDF)](docs/Demo-Guide.pdf) |
| Understand the predictions and evidence | [Method and benchmark](TECHNICAL.md#measurement) · [Data formats](DATA_FORMATS.md) |
| Inspect the runtime, models, fonts or tools | [Component inventory](COMPONENTS.md) · [Asset hashes and notice index](docs/licenses/Components.json) |
| Rebuild the app or rerun the tests | [Technical notes](TECHNICAL.md) · [Test plan](TESTING.md) · [Version history](CHANGELOG.md) |
| Understand data handling or report a problem | [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Feedback](CONTRIBUTING.md) |

## License and commercial use

You may download, run and privately explore Motion Ahead for personal, non-commercial use under the [project license](LICENSE). Private, non-production evaluation is permitted. You can also share the original project link. Viewing and forking a public repository on GitHub remain subject to GitHub’s terms.

**Commercial use requires a separate written license in advance.** The project seeks a small share of the revenue attributable to the licensed product or service. The rate, any threshold and payment terms are agreed separately. For a private conversation, follow [Commercial licensing](COMMERCIAL.md). The public license does not set an automatic royalty.

This is source-available software. The commercial restriction applies to original protected project materials. [Third-party components](COMPONENTS.md) retain their own licenses.
