# Aigameria — Morphing AI Core

A living, non-human 3D AI identity. The core is a single indexed icosphere that
is deformed on the GPU into a rounded display slab, so an image or a film is
shown *by the AI itself* rather than in a card beside it.

## Run

The app is plain static files (no build step). Serve the folder at the repo
root; `index.html` loads `src/main.js` as an ES module and maps `three` to the
vendored copy.

## Architecture

```
src/
  main.js                 chat, speech, mic, lightbox, wiring
  styles.css              shell, media HUD, lightbox
  chat/aigameria-adapter.js   text/media response adapter
  ai/
    ai-core-scene.js      renderer, camera rig, palette, render loop, perf
    ai-core-geometry.js   indexed icosphere + display extents per aspect
    shaders/core.js       vertex morph (blob <-> rounded box) + surface shading
    shaders/particles.js  orbiting particles that settle on the frame edge
    shaders/media.js      picture/video surface, rounded corners, glare
    particles.js          one Points draw call
    media-frame.js        image/video textures, playback, projected HUD rect
    morph-controller.js   phase machine + springs + shader uniforms
    animation-state.js    AIState and subscriptions
    performance.js        adaptive DPR and particle budget
    springs.js            fixed-step springs
    glare.js, glow.js     generated textures
  ui/media-hud.js         player controls anchored to the 3D frame
```

### How the morph works

Both shapes are radial functions of the same unit direction. The core is
`dir * (1 + simplex noise)`. The display is the ray/rounded-box hit: the exact
per-axis extents with an exponential smooth-min, so the corners and edges form
as the rounding term rises. The vertex shader blends the two and recomputes
normals by finite differences, so shading is continuous through the whole
transition. Particles share the same `uFrame` and travel from orbit to the
frame perimeter. The camera fits the current frame extents with a spring.

## States

`IDLE, LISTENING, THINKING, PROCESSING, SPEAKING, TEXT_RESPONSE,
IMAGE_PREPARATION, MORPHING_TO_IMAGE, IMAGE_DISPLAY, VIDEO_PREPARATION,
MORPHING_TO_VIDEO, VIDEO_PLAYING, MEDIA_PAUSED, MORPHING_TO_CORE, ERROR`

The state is semantic only; the visual mode (core / preparing / media /
returning) lives in the morph controller, so speech can pulse the core while a
film is on the display without tearing the frame down.

## Responding with media

A message that contains an image or video URL is answered with that real URL
(`Aigameria` local responder), which the core morphs to show. A host page can
also provide a backend:

```js
window.AigameriaBackend = {
  async send(text) {
    return { text: '…', media: { kind: 'image', url, title } };
  }
};
```

`window.Aigameria` exposes `submit`, `presentMedia`, `dismissMedia` and
`setPalette` for the same purpose.

## Notes and limits

- No server or model is bundled; the repo's original behaviour (speak what you
  type) is preserved, now with media URLs opening the display.
- Images and videos must be CORS-enabled to be used as WebGL textures.
- Video sound starts muted (muted autoplay); the HUD unmutes.
- WebGL failure falls back to a message; chat and the lightbox keep working.
