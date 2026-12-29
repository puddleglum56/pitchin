# Pitcheon

Pitcheon is a collection of pigeon faces in one shifting mass of feathers. A single project's volunteers can work independently and come together to make a change.

## The station monitor

The live [WebGL renderer](../site/hydra/renderer.mjs) is original procedural art. A continuous feathered surface swells around five moving centers. Each beak has two curved halves, a cere and nostrils. The eyes are green and pupil-free. A depth pass hides the back of the surface. The visible image is made of points sampled in 3D, plus drifting specks and a phosphor glow.

The board renders a [still frame](../site/assets/hydra.webp) first. [Playback](../site/monitor.mjs) pauses when the viewport leaves the screen, a dialog opens, or the tab is hidden. With reduced motion or data saving enabled, the viewer can opt in with **Play**. The [project mark](../site/assets/mark.svg) is unchanged.

### Reproduce the assets

With development dependencies, Playwright Chromium and ImageMagick installed, run these commands from the repository root.

```sh
node scripts/portrait.mjs /tmp/pitcheon-frame.png 0 536
magick /tmp/pitcheon-frame.png -strip -quality 50 site/assets/hydra.avif
magick /tmp/pitcheon-frame.png -strip -quality 77 site/assets/hydra.webp
npm run build
node scripts/social.mjs
npm run build
```

## Original concept

An earlier [four-headed cartoon study](../site/assets/pitcheon.svg) is preserved as editable SVG paths, drawn from a concept made with the built-in OpenAI image generator. [The original concept prompt](concept-prompt.txt) documents that iteration. The station monitor uses its own geometry and shaders.
