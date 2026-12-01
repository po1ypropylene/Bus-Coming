# Liquid Glass controls

Bus Coming uses the published React package and stylesheet from [Liquid Glass](https://github.com/zakisheriff/Liquid-Glass). The bottom navigation uses `GlassNav`, the operator filter uses `GlassSegmented`, and the expanded route heading uses circular `GlassButton` actions. The package owns the highlights, lens movement and refraction. Transit lists, the keypad and the native save dialog use solid surfaces.

Automatic follows the device, including changes during an open session. Light and Dark override it for the application, library and native controls. A neutral surface palette uses blue for interaction and separate semantic colours for operators and status. The navigation uses a larger label and contrast-adjusted blue. The operator selector has 44px touch targets. Reduced transparency and increased contrast use opaque materials.

For visual comparison, capture the four-tab example on the [upstream demo](https://liquidglass.theatom.lk/) and the app with the same installed Safari. Follow the fixture, geometry and settling procedure in [Development](DEVELOPMENT.md). Compare the capsule, rim and selection against the actual content behind each bar.

On 1 December 2026, desktop Safari screenshots of the upstream four-tab example and the fixture-backed Bus Coming screen showed the same rounded capsule, inset selection and soft edge. The app's outlined icons, larger labels and neutral backdrop give it a quieter appearance. The comparison used a private Safari window after WebDriver timed out. The screenshots compare resting controls. Physical iPhone rendering and frame-by-frame motion were not verified.
