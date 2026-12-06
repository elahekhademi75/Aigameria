// HTML overlay for the media player. It is positioned from the projected
// corners of the 3D display, so the controls sit on the frame as it moves
// and resizes, and it stays out of the 3D scene's render loop.

const TIME_FORMAT = new Intl.NumberFormat(undefined, { minimumIntegerDigits: 1 });

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${TIME_FORMAT.format(minutes)}:${rest < 10 ? '0' : ''}${rest}`;
}

export class MediaHud {
  constructor({ root, onPlayToggle, onSeek, onMute, onExpand, onClose, getUiTop }) {
    this.root = root;
    this.onPlayToggle = onPlayToggle;
    this.onSeek = onSeek;
    this.onMute = onMute;
    this.onExpand = onExpand;
    this.onClose = onClose;
    this.getUiTop = getUiTop ?? (() => window.innerHeight - 260);

    this.titleEl = root.querySelector('[data-hud="title"]');
    this.playBtn = root.querySelector('[data-hud="play"]');
    this.seekEl = root.querySelector('[data-hud="seek"]');
    this.timeEl = root.querySelector('[data-hud="time"]');
    this.muteBtn = root.querySelector('[data-hud="mute"]');
    this.fullBtn = root.querySelector('[data-hud="full"]');
    this.expandBtn = root.querySelector('[data-hud="expand"]');
    this.closeBtn = root.querySelector('[data-hud="close"]');
    this.videoRow = root.querySelector('[data-hud="video"]');
    this.imageRow = root.querySelector('[data-hud="image"]');

    this.hidden = true;
    this.seeking = false;
    this.cache = { title: null, play: null, mute: null, time: null, value: null };

    this.playBtn?.addEventListener('click', () => this.onPlayToggle?.());
    this.muteBtn?.addEventListener('click', () => this.onMute?.());
    this.fullBtn?.addEventListener('click', () => this.onExpand?.());
    this.expandBtn?.addEventListener('click', () => this.onExpand?.());
    this.closeBtn?.addEventListener('click', () => this.onClose?.());

    if (this.seekEl) {
      this.seekEl.addEventListener('input', () => {
        this.onSeek?.(Number(this.seekEl.value) / 1000);
      });
      this.seekEl.addEventListener('pointerdown', () => {
        this.seeking = true;
      });
      const stop = () => {
        this.seeking = false;
      };
      this.seekEl.addEventListener('pointerup', stop);
      this.seekEl.addEventListener('pointercancel', stop);
      this.seekEl.addEventListener('change', stop);
    }
  }

  sync(rect, info) {
    const visible = !!rect && !!info?.visible && rect.width > 80 && rect.height > 60;
    if (!visible) {
      this.hide();
      return;
    }

    if (this.hidden) {
      this.root.hidden = false;
      this.hidden = false;
    }

    const pad = 12;
    const viewport = Math.max(0, window.innerWidth - pad * 2);
    const width = Math.round(Math.min(620, Math.max(248, Math.min(rect.width, viewport))));
    const centerX = rect.x + rect.width / 2;
    let x = Math.round(centerX - width / 2);
    x = Math.max(pad, Math.min(window.innerWidth - width - pad, x));

    this.root.style.width = `${width}px`;
    const height = this.root.offsetHeight || (info.kind === 'video' ? 108 : 62);
    const uiTop = this.getUiTop();
    const below = rect.y + rect.height + 14;
    let y;
    if (below + height <= uiTop - 16) {
      y = below;
    } else if (rect.y - height - 18 >= pad) {
      y = rect.y - height - 18;
    } else {
      // Sit on the lower edge of the display, like a player in its frame.
      y = rect.y + rect.height - height - 12;
    }
    y = Math.round(Math.max(pad, Math.min(window.innerHeight - height - pad, y)));

    this.root.style.width = `${width}px`;
    this.root.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.root.style.visibility = 'visible';
    this.root.dataset.kind = info.kind ?? 'image';

    const isVideo = info.kind === 'video';
    if (this.videoRow) this.videoRow.hidden = !isVideo;
    if (this.imageRow) this.imageRow.hidden = isVideo;

    const title = info.title || (isVideo ? 'Video' : 'Image');
    if (this.cache.title !== title && this.titleEl) {
      this.titleEl.textContent = title;
      this.cache.title = title;
    }

    const playLabel = info.playing ? 'Pause' : 'Play';
    if (this.cache.play !== playLabel && this.playBtn) {
      this.playBtn.textContent = playLabel;
      this.playBtn.setAttribute('aria-label', info.playing ? 'Pause video' : 'Play video');
      this.cache.play = playLabel;
    }

    const muteLabel = info.muted ? 'Unmute' : 'Mute';
    if (this.cache.mute !== muteLabel && this.muteBtn) {
      this.muteBtn.textContent = muteLabel;
      this.muteBtn.setAttribute('aria-label', info.muted ? 'Unmute video' : 'Mute video');
      this.cache.mute = muteLabel;
    }

    if (isVideo) {
      if (this.timeEl) {
        const label = `${formatTime(info.time)} / ${formatTime(info.duration)}`;
        if (this.cache.time !== label) {
          this.timeEl.textContent = label;
          this.cache.time = label;
        }
      }
      if (this.seekEl && !this.seeking) {
        const value = info.duration > 0 ? Math.round((info.time / info.duration) * 1000) : 0;
        if (this.cache.value !== value) {
          this.seekEl.value = String(value);
          this.seekEl.style.setProperty('--progress', `${value / 10}%`);
          this.cache.value = value;
        }
      }
    }
  }

  hide() {
    if (this.hidden) return;
    this.root.hidden = true;
    this.hidden = true;
    this.cache = { title: null, play: null, mute: null, time: null, value: null };
  }
}
