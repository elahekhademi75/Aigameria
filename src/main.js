import * as THREE from 'three';
import { AICoreScene } from './ai/ai-core-scene.js';
import { MorphController } from './ai/morph-controller.js';
import { MediaFrame } from './ai/media-frame.js';
import { AIAnimationState, AIState } from './ai/animation-state.js';
import { PerformanceManager } from './ai/performance.js';
import { AigameriaAdapter } from './chat/aigameria-adapter.js';
import { MediaHud } from './ui/media-hud.js';
import { LogoCycle } from './ai/logo-cycle.js';

THREE.ColorManagement.enabled = false;

const CHARS_PER_SEC = 13;
const CORE_PRESETS = { tide: { pitch: 1.05 }, dusk: { pitch: 0.92 } };

const stage = document.getElementById('stage');
const statusText = document.getElementById('statusText');
const captionEl = document.getElementById('caption');
const controlsEl = document.getElementById('controls');
const textEl = document.getElementById('text');
const langSel = document.getElementById('lang');
const muteBtn = document.getElementById('mute');
const listenBtn = document.getElementById('listen');
const speakBtn = document.getElementById('speak');
const logoBtn = document.getElementById('logo');
const lightbox = document.getElementById('lightbox');
const lightboxInner = document.getElementById('lightboxInner');
const lightboxClose = document.getElementById('lightboxClose');

const state = new AIAnimationState();
const adapter = new AigameriaAdapter();

let scene = null;
let mediaFrame = null;
let morph = null;
let hud = null;
let logoCycle = null;

let preset = 'tide';
let muted = false;
let speaking = false;
let spokenText = '';
let anchorIdx = 0;
let anchorTime = 0;
let utter = null;
let mic = null;
let hudFrame = 0;
let settleTimer = 0;
let notifyTimer = 0;

// ---------------------------------------------------------------- media layer

function boot() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const compact = window.matchMedia('(max-width: 760px)').matches;

  try {
    const performanceManager = new PerformanceManager({ isMobile: compact, reducedMotion: reduced });
    scene = new AICoreScene(stage, { performanceManager, reducedMotion: reduced });
    mediaFrame = new MediaFrame({
      parent: scene.coreGroup,
      camera: scene.camera,
      renderer: scene.renderer,
    });
    morph = new MorphController({ scene, mediaFrame, state, reducedMotion: reduced });
    logoCycle = new LogoCycle({
      scene,
      particles: scene.particles,
      onChange: (label) => {
        statusText.textContent = label ? `Logo · ${label}` : state.label;
        syncLogoButton();
      },
    });

    hud = new MediaHud({
      root: document.getElementById('mediaHud'),
      getUiTop: () => document.getElementById('status').getBoundingClientRect().top,
      onPlayToggle: () => mediaFrame?.togglePlay(),
      onSeek: (fraction) => mediaFrame?.seek(fraction),
      onMute: () => mediaFrame?.toggleMute(),
      onExpand: expandCurrent,
      onClose: () => morph?.dismiss(),
    });

    scene.onFrame = (dt) => {
      morph.setMicLevel(mic ? readMic() : 0);
      morph.update(dt, { speechLevel: speechLevel() });
      logoCycle.update(dt);
      if (++hudFrame % 2 === 0) hud.sync(mediaFrame.getScreenRect(), mediaFrame.describe());
    };

    // Tapping the formed image opens the large view.
    stage.addEventListener('click', (event) => {
      if (!mediaFrame?.asset || mediaFrame.asset.kind !== 'image') return;
      if (mediaFrame.opacity < 0.5) return;
      const rect = mediaFrame.getScreenRect();
      if (!rect) return;
      if (
        event.clientX >= rect.x &&
        event.clientX <= rect.x + rect.width &&
        event.clientY >= rect.y &&
        event.clientY <= rect.y + rect.height
      ) {
        openLightbox(mediaFrame.getAsset());
      }
    });
  } catch (error) {
    console.error('AI core could not start:', error);
    stage.classList.add('stage--fallback');
    stage.innerHTML =
      '<div class="stage-fallback"><p>3D display is unavailable on this device.</p><p>Messages still work; media opens in the large view.</p></div>';
  }
}

// ----------------------------------------------------------------------- chat

// Activity states never overwrite a media display that is still on screen:
// the display's own state (playing, paused, image) stays until it changes.
const canShowActivity = () => !mic && (!morph || morph.mode === 'core');

adapter.on('thinking', () => {
  if (canShowActivity()) state.set(AIState.THINKING);
});
adapter.on('processing', () => {
  if (canShowActivity()) state.set(AIState.PROCESSING);
});
adapter.on('response', async (response) => {
  if (logoCycle?.isOn) logoCycle.stop();
  if (response.media) {
    if (response.text) captionEl.textContent = response.text;
    else {
      captionEl.textContent = '';
      captionEl.classList.remove('is-note');
    }
    if (morph) {
      await morph.presentMedia(response.media);
    } else {
      openLightbox(response.media);
    }
    if (response.text) speak(response.text);
    return;
  }
  if (response.text) speak(response.text);
  else settleIdle();
});
adapter.on('error', (message) => {
  if (morph) morph.fail(message);
  else {
    state.set(AIState.ERROR, { message });
    notify(message);
  }
});

function submit() {
  const text = textEl.value.trim();
  if (!text) return;
  textEl.value = '';
  adapter.submit(text);
}

speakBtn.addEventListener('click', submit);
textEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submit();
  }
});

// --------------------------------------------------------------------- speech

function openFor(ch) {
  if (!ch || /[\s.,;:!?'"()\-،؛؟]/.test(ch)) return 0;
  if (/[aeiou]|[اآوی]/i.test(ch)) return 0.9;
  if (/[bmpf]/i.test(ch)) return 0.06;
  return 0.4;
}

function speechLevel() {
  if (!speaking || !spokenText) return 0;
  const idx = Math.min(
    spokenText.length - 1,
    Math.floor(anchorIdx + ((performance.now() - anchorTime) / 1000) * CHARS_PER_SEC),
  );
  return 0.22 + openFor(spokenText[idx]) * 0.5;
}

function speak(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return;
  captionEl.classList.remove('is-note');
  captionEl.textContent = clean;
  clearTimeout(settleTimer);

  if (!('speechSynthesis' in window)) {
    state.set(AIState.TEXT_RESPONSE);
    settleTimer = setTimeout(settleIdle, 1600);
    return;
  }

  window.speechSynthesis.cancel();
  speaking = false;
  if (muted) {
    state.set(AIState.TEXT_RESPONSE);
    settleTimer = setTimeout(settleIdle, 1200);
    return;
  }

  spokenText = clean;
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = langSel.value;
  utterance.rate = 1;
  utterance.pitch = CORE_PRESETS[preset]?.pitch ?? 1;

  utterance.onstart = () => {
    if (utter !== utterance) return;
    speaking = true;
    anchorIdx = 0;
    anchorTime = performance.now();
    state.set(AIState.SPEAKING);
  };
  utterance.onboundary = (event) => {
    if (utter !== utterance || event.name !== 'word') return;
    anchorIdx = event.charIndex;
    anchorTime = performance.now();
  };
  const done = () => {
    if (utter !== utterance) return;
    speaking = false;
    settleIdle();
  };
  utterance.onend = done;
  utterance.onerror = done;

  utter = utterance;
  window.speechSynthesis.speak(utterance);
  state.set(AIState.TEXT_RESPONSE);
}

function settleIdle() {
  if (mic) {
    state.set(AIState.LISTENING);
    return;
  }
  if (!morph) {
    state.set(AIState.IDLE);
    return;
  }
  if (morph.mode === 'media') {
    state.set(morph.displayState());
    return;
  }
  if (morph.mode !== 'core') return;
  state.set(AIState.IDLE);
}

muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.textContent = muted ? 'Unmute' : 'Mute';
  muteBtn.setAttribute('aria-pressed', String(muted));
  if (muted) {
    window.speechSynthesis?.cancel();
    speaking = false;
    utter = null;
    settleIdle();
  }
});

// ------------------------------------------------------------------ microphone

async function toggleMic() {
  if (mic) {
    stopMic();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    notify('Microphone is not available in this browser.');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContextClass();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);
    mic = { stream, context, analyser, data: new Uint8Array(analyser.fftSize) };
    listenBtn.classList.add('is-on');
    listenBtn.setAttribute('aria-pressed', 'true');
    if (context.state === 'suspended') context.resume().catch(() => {});
    state.set(AIState.LISTENING);
  } catch {
    notify('Microphone access was not granted.');
  }
}

function stopMic() {
  if (!mic) return;
  mic.stream.getTracks().forEach((track) => track.stop());
  mic.context.close().catch(() => {});
  mic = null;
  listenBtn.classList.remove('is-on');
  listenBtn.setAttribute('aria-pressed', 'false');
  if (morph?.mode === 'media') state.set(morph.displayState());
  else state.set(AIState.IDLE);
}

function readMic() {
  if (!mic) return 0;
  mic.analyser.getByteTimeDomainData(mic.data);
  let sum = 0;
  for (let i = 0; i < mic.data.length; i++) {
    const v = (mic.data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / mic.data.length) * 3.6);
}

listenBtn.addEventListener('click', toggleMic);

// ------------------------------------------------------------------------ logos

function syncLogoButton() {
  if (!logoBtn) return;
  const on = !!logoCycle?.isOn;
  logoBtn.classList.toggle('is-on', on);
  logoBtn.setAttribute('aria-pressed', String(on));
  logoBtn.textContent = on ? 'Core' : 'Logos';
}

function toggleLogos() {
  if (!logoCycle) return;
  if (!logoCycle.isOn && morph && (morph.mode !== 'core' || morph.phase !== 'idle')) {
    notify('Close the media first to show logos.');
    return;
  }
  if (logoCycle.isOn) logoCycle.stop();
  else logoCycle.start();
}

logoBtn.addEventListener('click', toggleLogos);

// -------------------------------------------------------------------- lightbox

function openLightbox(asset) {
  if (!asset?.url) return;
  lightboxInner.replaceChildren();
  if (asset.kind === 'video') {
    const video = document.createElement('video');
    video.src = asset.url;
    video.controls = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.autoplay = true;
    video.className = 'lb-media';
    lightboxInner.appendChild(video);
    const attempt = video.play();
    if (attempt?.catch) attempt.catch(() => {});
  } else {
    const img = document.createElement('img');
    img.src = asset.url;
    img.alt = asset.title || 'Image';
    img.className = 'lb-media';
    lightboxInner.appendChild(img);
  }
  lightbox.hidden = false;
}

function closeLightbox() {
  const video = lightboxInner.querySelector('video');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      /* ignore */
    }
  }
  lightboxInner.replaceChildren();
  lightbox.hidden = true;
}

function expandCurrent() {
  if (!mediaFrame?.asset) return;
  const asset = mediaFrame.getAsset();
  if (!asset) return;
  if (asset.kind === 'video' && mediaFrame.enterFullscreen()) return;
  openLightbox(asset);
}

lightboxClose.addEventListener('click', closeLightbox);
lightbox.addEventListener('click', (event) => {
  if (event.target === lightbox) closeLightbox();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!lightbox.hidden) {
    closeLightbox();
    return;
  }
  morph?.dismiss();
});

// ------------------------------------------------------------------- interface

document.querySelectorAll('#coreSeg button').forEach((button) => {
  button.addEventListener('click', () => {
    preset = button.dataset.preset;
    document.querySelectorAll('#coreSeg button').forEach((other) => {
      other.classList.toggle('on', other === button);
    });
    scene?.setPalette(preset);
  });
});

window.addEventListener(
  'pointermove',
  (event) => {
    const nx = (event.clientX / window.innerWidth) * 2 - 1;
    const ny = (event.clientY / window.innerHeight) * 2 - 1;
    scene?.setPointer(nx, ny);
  },
  { passive: true },
);

function notify(message) {
  captionEl.textContent = message;
  captionEl.classList.add('is-note');
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => captionEl.classList.remove('is-note'), 5200);
}

state.subscribe((event) => {
  statusText.textContent = state.label;
  document.body.dataset.state = event.state;
  if (event.state === AIState.ERROR && event.detail?.message) notify(event.detail.message);
});

document.body.dataset.state = state.current;
statusText.textContent = state.label;

// A small integration surface: a host page or backend can push real media
// into the core without knowing anything about Three.js.
window.Aigameria = {
  state,
  submit: (text) => adapter.submit(text),
  sendText: (text) => speak(text),
  presentMedia: (media) => {
    logoCycle?.stop();
    return morph?.presentMedia(media) ?? Promise.resolve(false);
  },
  dismissMedia: () => morph?.dismiss(),
  setPalette: (name) => scene?.setPalette(name),
};

boot();
