// The single source of truth for what the AI is doing. The 3D layer, the
// status line, and the media player all read from this; nothing invents
// activity that the application is not actually performing.

export const AIState = Object.freeze({
  IDLE: 'IDLE',
  LISTENING: 'LISTENING',
  THINKING: 'THINKING',
  PROCESSING: 'PROCESSING',
  SPEAKING: 'SPEAKING',
  TEXT_RESPONSE: 'TEXT_RESPONSE',
  IMAGE_PREPARATION: 'IMAGE_PREPARATION',
  MORPHING_TO_IMAGE: 'MORPHING_TO_IMAGE',
  IMAGE_DISPLAY: 'IMAGE_DISPLAY',
  VIDEO_PREPARATION: 'VIDEO_PREPARATION',
  MORPHING_TO_VIDEO: 'MORPHING_TO_VIDEO',
  VIDEO_PLAYING: 'VIDEO_PLAYING',
  MEDIA_PAUSED: 'MEDIA_PAUSED',
  MORPHING_TO_CORE: 'MORPHING_TO_CORE',
  ERROR: 'ERROR',
});

export const STATE_LABELS = Object.freeze({
  IDLE: 'Idle',
  LISTENING: 'Listening',
  THINKING: 'Thinking',
  PROCESSING: 'Processing',
  SPEAKING: 'Speaking',
  TEXT_RESPONSE: 'Responding',
  IMAGE_PREPARATION: 'Preparing image',
  MORPHING_TO_IMAGE: 'Forming image display',
  IMAGE_DISPLAY: 'Image',
  VIDEO_PREPARATION: 'Preparing video',
  MORPHING_TO_VIDEO: 'Forming video display',
  VIDEO_PLAYING: 'Playing',
  MEDIA_PAUSED: 'Paused',
  MORPHING_TO_CORE: 'Returning',
  ERROR: 'Something went wrong',
});

export const MEDIA_STATES = Object.freeze([
  AIState.IMAGE_PREPARATION,
  AIState.MORPHING_TO_IMAGE,
  AIState.IMAGE_DISPLAY,
  AIState.VIDEO_PREPARATION,
  AIState.MORPHING_TO_VIDEO,
  AIState.VIDEO_PLAYING,
  AIState.MEDIA_PAUSED,
]);

export class AIAnimationState {
  constructor() {
    this.current = AIState.IDLE;
    this.previous = AIState.IDLE;
    this.detail = {};
    this.history = [];
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(next, detail = {}) {
    this.detail = detail;
    if (next === this.current) {
      this.emit('update');
      return;
    }
    this.previous = this.current;
    this.current = next;
    this.history.push({ state: next, previous: this.previous, at: performance.now() });
    if (this.history.length > 40) this.history.shift();
    this.emit('change');
  }

  emit(type) {
    const payload = {
      type,
      state: this.current,
      previous: this.previous,
      detail: this.detail,
      isMedia: MEDIA_STATES.includes(this.current),
    };
    for (const listener of this.listeners) listener(payload);
  }

  get label() {
    return STATE_LABELS[this.current] ?? this.current;
  }
}
