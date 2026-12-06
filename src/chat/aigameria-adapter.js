// Frontend adapter between the chat surface and whatever answers it.
//
// The bundled app has no server: a message is answered by speech synthesis
// (its original behaviour). If the host page provides
//   window.AigameriaBackend = { send(text) -> { text, media } }
// the adapter awaits it and maps the response onto the animation states.
// A media URL pasted into the message is treated as a media response with
// the real URL — nothing is fabricated.

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|gif|avif|bmp)(\?|#|$)/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;

export class AigameriaAdapter {
  constructor({ backend = null } = {}) {
    this.backend = backend;
    this.listeners = new Map();
    this.requestId = 0;
  }

  on(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return () => this.listeners.get(type)?.delete(listener);
  }

  emit(type, payload) {
    const set = this.listeners.get(type);
    if (set) for (const listener of [...set]) listener(payload);
  }

  async submit(text) {
    const message = String(text ?? '').trim();
    if (!message) return;
    const id = ++this.requestId;

    this.emit('thinking');

    // Looked up per request so a host can install its backend after load.
    const backend = this.backend ?? (typeof window !== 'undefined' ? window.AigameriaBackend : null);
    let response;
    try {
      if (backend?.send) {
        response = await withProcessing(this, id, () => backend.send(message));
      } else {
        response = await this.localResponse(message);
      }
    } catch (error) {
      if (id === this.requestId) {
        this.emit('error', error instanceof Error ? error.message : 'The request failed.');
      }
      return;
    }
    if (id !== this.requestId) return;

    const normalized = normalizeResponse(response);
    if (!normalized) {
      this.emit('error', 'The response had no usable content.');
      return;
    }
    this.emit('response', normalized);
  }

  async localResponse(text) {
    let media = extractMedia(text);
    if (!media) {
      const [first] = text.match(URL_PATTERN) ?? [];
      const url = first?.replace(/[.,;!?)\]}]+$/, '');
      if (url && (await this.probeImage(url))) {
        media = { kind: 'image', url, title: titleFromUrl(url) };
      }
    }
    if (media) {
      return { text: text.replace(media.url, ' ').replace(/\s+/g, ' ').trim(), media };
    }
    return { text, media: null };
  }

  // A link without an image or video extension counts as media only if the
  // browser can decode it as an image; otherwise it stays plain text.
  probeImage(url, timeoutMs = 6000) {
    return new Promise((resolve) => {
      const img = new Image();
      const finish = (ok) => {
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = url;
    });
  }
}

function withProcessing(adapter, id, task) {
  let settled = false;
  const timer = setTimeout(() => {
    if (!settled && id === adapter.requestId) adapter.emit('processing');
  }, 90);
  return Promise.resolve()
    .then(task)
    .finally(() => {
      settled = true;
      clearTimeout(timer);
    });
}

export function extractMedia(text) {
  const explicit = text.match(/\b(?:image|img|photo|video|media)\s*[:=]\s*(https?:\/\/\S+)/i);
  const candidates = explicit ? [explicit[1]] : (text.match(URL_PATTERN) ?? []);
  for (const raw of candidates) {
    const url = raw.replace(/[.,;!?)\]}]+$/, '');
    if (IMAGE_EXTENSIONS.test(url)) {
      return { kind: 'image', url, title: titleFromUrl(url) };
    }
    if (VIDEO_EXTENSIONS.test(url)) {
      return { kind: 'video', url, title: titleFromUrl(url) };
    }
  }
  return null;
}

function normalizeResponse(response) {
  if (!response) return null;
  if (typeof response === 'string') {
    return { text: response, media: null };
  }
  const text = typeof response.text === 'string' ? response.text : '';
  const raw = response.media ?? null;
  let media = null;
  if (raw && typeof raw.url === 'string') {
    const kind = raw.kind === 'video' || raw.type === 'video' ? 'video' : 'image';
    media = {
      kind,
      url: raw.url,
      poster: raw.poster ?? null,
      title: raw.title ?? titleFromUrl(raw.url),
    };
  } else if (raw === null && !text) {
    return null;
  }
  return { text, media };
}

// A readable title from the file name. Ids and hashes are dropped; when
// little readable text is left, the host name stands in for the title.
function titleFromUrl(url) {
  try {
    const parsed = new URL(url, window.location.href);
    const name = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() ?? '');
    const words = name
      .replace(/\.[a-z0-9]+$/i, '')
      .split(/[-_\s]+/)
      .filter((w) => /[a-z]/i.test(w) && !/\d{4,}/.test(w) && !/^[a-f0-9]{8,}$/i.test(w));
    if (words.length >= 2) return words.join(' ').slice(0, 64);
    return parsed.hostname.replace(/^www\./, '') || 'Media';
  } catch {
    return 'Media';
  }
}
