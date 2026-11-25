
'use strict';
(() => {
  const demo = document.querySelector('#demo-video');
  document.addEventListener('play', event => {
    if (event.target === demo) {
      document.querySelectorAll('video,audio').forEach(media => { if (media !== demo) media.pause(); });
    } else if (!demo.paused && !demo.ended && event.target.matches?.('video,audio')) {
      event.target.pause();
    }
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest('#samples button,#comparisons button,#comparisons video,#comparisons audio')) demo.pause();
  }, true);
})();
