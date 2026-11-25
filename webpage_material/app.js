'use strict';
(() => {
  const grid = document.querySelector('#teaser-grid');
  const pauseButton = document.querySelector('#toggle-previews');
  const status = document.querySelector('#playback-status');
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
  // Source of each clip, parsed from "<11-char YouTube ID>_s<start>_e<end>.mp4" (or explicit ytId/start fields).
  const clipSource = item => {
    const m = String(item.video || '').split('/').pop().match(/^([A-Za-z0-9_-]{11})_s(\d+(?:\.\d+)?)_e/);
    const id = item.ytId || (m && m[1]);
    const start = item.start != null ? Number(item.start) : (m ? Number(m[2]) : NaN);
    if (!id) return null;
    let time = '';
    if (Number.isFinite(start)) {
      time = `${Math.floor(start)}s`; // whole seconds, as used by YouTube's t= offset
    }
    return { id, time };
  };
  const sourceChip = item => {
    const src = clipSource(item);
    if (!src) return '';
    const label = src.time ? `${src.id} · ${src.time}` : src.id;
    const copy = src.time ? `${src.id} @ ${src.time}` : src.id;
    return `<button class="clip-src" type="button" data-copy="${escape(copy)}" title="YouTube ID · start time in seconds (click to copy)" aria-label="YouTube ID ${escape(src.id)}${src.time ? `, starts at ${escape(src.time)}` : ''}. Click to copy.">${escape(label)}</button>`;
  };
  const mediaFor = item => ({ video: item.video, poster: item.poster || '' });
  // Warm the posters of the first rows right away (they are small JPGs).
  window.GENAV_CONTENT.previews.slice(0, 8).forEach(item => {
    const p = mediaFor(item).poster;
    if (p) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'image'; l.href = p; document.head.append(l); }
  });
  grid.innerHTML = window.GENAV_CONTENT.previews.map(item => { const media = mediaFor(item); return `
    <figure class="teaser-tile"${media.poster ? ` style="background-image:url('${escape(media.poster)}')"` : ''}>
      <video muted loop playsinline preload="none" data-src="${escape(media.video)}"${media.poster ? ` poster="${escape(media.poster)}"` : ''} aria-hidden="true"></video>
      <span class="teaser-category">${escape(item.category)}</span>
      <figcaption><span>${escape(item.caption)}</span></figcaption>
      <button class="sample-audio" type="button" aria-label="Hear ${escape(item.title)}" aria-pressed="false" data-title="${escape(item.title)}" title="Click to hear audio"><span class="audio-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4Z"/><path class="sound-muted" d="m16 9 5 6m0-6-5 6"/><g class="sound-playing"><path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></g></svg></span></button>
      ${sourceChip(item)}
    </figure>`; }).join('');

  // Copy "ID @ m:ss" without navigating anywhere.
  grid.addEventListener('click', event => {
    const chip = event.target.closest('.clip-src');
    if (!chip) return;
    event.stopPropagation();
    const text = chip.dataset.copy;
    const done = () => {
      if (!chip.dataset.label) chip.dataset.label = chip.textContent;
      chip.textContent = 'copied';
      chip.classList.add('is-copied');
      clearTimeout(chip._t);
      chip._t = setTimeout(() => { chip.textContent = chip.dataset.label; chip.classList.remove('is-copied'); }, 1200);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, done);
    else {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      ta.remove(); done();
    }
  });

  const tiles = [...grid.querySelectorAll('.teaser-tile')];
  const videos = tiles.map(tile => tile.querySelector('video'));
  const visible = new Set();
  let selected = null;
  let paused = false;

  function announce(message) { status.textContent = message; }
  // Load queue: a few downloads at a time so the first visible tiles start playing quickly
  // instead of 16 videos competing for bandwidth. Visible tiles go first, then the rest in grid order.
  const MAX_LOADING = 4;
  const queue = [];
  let loading = 0;
  function start(video) {
    loading += 1;
    let done = false;
    const finish = () => { if (done) return; done = true; loading -= 1; pump(); };
    video.addEventListener('canplay', finish, { once: true });
    video.addEventListener('error', finish, { once: true });
    setTimeout(finish, 8000); // never let one slow clip block the queue
    video.preload = 'auto';
    video.src = video.dataset.src;
    delete video.dataset.src;
    video.load();
    if (visible.has(video) && !paused && !document.hidden) { const p = video.play(); if (p) p.catch(() => {}); }
  }
  function pump() {
    while (loading < MAX_LOADING && queue.length) {
      queue.sort((a, b) => (visible.has(b) - visible.has(a)) || (videos.indexOf(a) - videos.indexOf(b)));
      start(queue.shift());
    }
  }
  function load(video, now = false) {
    if (!video.dataset.src) return;
    const i = queue.indexOf(video);
    if (now) { if (i >= 0) queue.splice(i, 1); start(video); return; }
    if (i < 0) queue.push(video);
    pump();
  }
  function selectAudio(video, broadcast = true) {
    // Mute every other player synchronously, before requesting playback.
    selected = video;
    if (video && broadcast) document.dispatchEvent(new CustomEvent('genav:audio', { detail: 'grid' }));
    videos.forEach(other => { other.muted = other !== selected; });
    tiles.forEach(tile => {
      const active = tile.querySelector('video') === selected;
      const button = tile.querySelector('.sample-audio');
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', `${active ? 'Mute' : 'Hear'} ${button.dataset.title}`);
      button.title = active ? 'Click to mute audio' : 'Click to hear audio';
    });
  }
  function play(video, fromClick = false) {
    if (document.hidden || (paused && !fromClick)) return;
    if (video.dataset.src) { load(video, fromClick); if (!fromClick) return; }
    const attempt = video.play();
    if (attempt) attempt.catch(() => {
      if (fromClick && selected === video) {
        selectAudio(null);
        announce('Playback was blocked. Click the sample again to retry.');
      }
    });
  }
  function updatePauseButton() {
    pauseButton.textContent = paused ? 'Play videos' : 'Pause videos';
    pauseButton.setAttribute('aria-pressed', String(paused));
  }
  tiles.forEach(tile => {
    const video = tile.querySelector('video');
    video.muted = true;
    video.defaultMuted = true;
    tile.querySelector('.sample-audio').addEventListener('click', () => {
      const next = selected === video ? null : video;
      selectAudio(next);
      if (next) {
        paused = false;
        updatePauseButton();
        play(video, true); // Keep this call inside the user's click for browser audio policies.
        visible.forEach(other => { if (other !== video) play(other); });
        announce(`Sound on: ${tile.querySelector('.sample-audio').dataset.title}.`);
      } else {
        announce('All samples are muted.');
      }
    });
    video.addEventListener('playing', () => tile.classList.add('is-ready'), { once: true });
    video.addEventListener('play', () => {
      if (document.hidden || paused || !visible.has(video)) video.pause();
    });
    video.addEventListener('volumechange', () => {
      if (!video.muted && video !== selected) video.muted = true;
    });
    video.addEventListener('error', () => {
      if (selected === video) selectAudio(null);
      tile.querySelector('.audio-badge').textContent = 'Unavailable';
      tile.querySelector('.sample-audio').disabled = true;
    });
  });
  // Only one sound on the whole page: mute the grid when the comparison section starts one.
  document.addEventListener('genav:audio', e => { if (e.detail !== 'grid' && selected) selectAudio(null, false); });
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    updatePauseButton();
    if (paused) { selectAudio(null); videos.forEach(video => video.pause()); }
    else visible.forEach(video => play(video));
  });

  if ('IntersectionObserver' in window) {
    // Fetch upcoming rows only as they approach the viewport.
    const preload = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { load(entry.target); preload.unobserve(entry.target); }
      });
    }, { rootMargin: '160px 0px' });
    const playback = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const video = entry.target;
        if (entry.isIntersecting) { visible.add(video); play(video); }
        else {
          visible.delete(video);
          video.autoplay = false;
          video.pause();
          if (selected === video) selectAudio(null);
        }
      });
    }, { threshold: 0.01 });
    videos.forEach(video => { preload.observe(video); playback.observe(video); });
  } else {
    videos.forEach(video => { visible.add(video); play(video); });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { selectAudio(null); videos.forEach(video => video.pause()); }
    else if (!paused) visible.forEach(video => play(video));
  });
  window.addEventListener('pagehide', () => { selectAudio(null); videos.forEach(video => video.pause()); });
})();
