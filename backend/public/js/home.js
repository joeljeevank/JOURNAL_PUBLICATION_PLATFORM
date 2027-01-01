/* Home page interactions: real hero videos, CFP scroll reveal, Subject Areas marquee */
(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    // 1. Sequential real looping hero videos
    var heroVideo = document.getElementById('hero-video-el');
    var heroClips = [
      '/assets/hero-video-1.mp4',
      '/assets/hero-video-2.mp4',
    ];
    var clipIndex = 0;

    if (heroVideo) {
      heroVideo.addEventListener('ended', function () {
        clipIndex = (clipIndex + 1) % heroClips.length;
        heroVideo.src = heroClips[clipIndex];
        heroVideo.load();
        heroVideo.play().catch(function () {
          // Ignore autoplay restriction if browser intervenes.
        });
      });
    }

    // 2. Call for Papers flying-in reveal on scroll
    var cfpSection = document.getElementById('call-for-papers');
    if (cfpSection) {
      var prefersReduced =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReduced || !('IntersectionObserver' in window)) {
        cfpSection.classList.add('is-landed');
      } else {
        var observer = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (entry) {
              if (entry.isIntersecting) {
                cfpSection.classList.add('is-landed');
              } else if (entry.boundingClientRect.top > window.innerHeight * 0.9) {
                cfpSection.classList.remove('is-landed');
              }
            });
          },
          { threshold: 0.25, rootMargin: '0px 0px -60px 0px' }
        );
        observer.observe(cfpSection);
      }
    }

    // 3. Seamless bidirectional Subject Areas marquee with center spotlight lift
    var marquee = document.getElementById('subjects-marquee');
    var track = document.getElementById('subjects-track');
    var leftBtn = document.getElementById('marquee-left');
    var rightBtn = document.getElementById('marquee-right');

    if (marquee && track) {
      var offset = 0;
      var nudgeTarget = 0;
      var pausedUntil = 0;
      var isHovered = false;
      var speedPxPerSec = 52;

      var nudge = function (direction) {
        var step = window.innerWidth <= 640 ? 210 : 264;
        nudgeTarget += direction === 'right' ? step : -step;
        pausedUntil = performance.now() + 1800;
      };

      if (leftBtn) leftBtn.addEventListener('click', function () { nudge('left'); });
      if (rightBtn) rightBtn.addEventListener('click', function () { nudge('right'); });

      marquee.addEventListener('mouseenter', function () { isHovered = true; });
      marquee.addEventListener('mouseleave', function () { isHovered = false; });

      var reducedMotion =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!reducedMotion) {
        var lastTime = performance.now();
        var tick = function (now) {
          var dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;

          var halfWidth = track.scrollWidth / 2;
          if (halfWidth > 0) {
            if (Math.abs(nudgeTarget) > 0.4) {
              var delta = nudgeTarget * Math.min(dt * 8.5, 0.35);
              offset += delta;
              nudgeTarget -= delta;
            } else {
              nudgeTarget = 0;
              if (!isHovered && now >= pausedUntil) {
                offset -= speedPxPerSec * dt;
              }
            }

            while (offset <= -halfWidth) offset += halfWidth;
            while (offset > 0) offset -= halfWidth;

            track.style.transform = 'translate3d(' + offset.toFixed(2) + 'px, 0, 0)';
          }

          var containerRect = marquee.getBoundingClientRect();
          var centerX = containerRect.left + containerRect.width / 2;
          var influenceRadius = Math.max(containerRect.width * 0.34, 240);
          var cards = marquee.querySelectorAll('.subject-card');

          cards.forEach(function (card) {
            var rect = card.getBoundingClientRect();
            var dist = Math.abs(rect.left + rect.width / 2 - centerX);
            var norm = Math.min(dist / influenceRadius, 1);
            var focus = 0.5 * (1 + Math.cos(Math.PI * norm));

            var liftY = 12 - focus * 26;
            var scale = 0.94 + focus * 0.12;
            var shadowAlpha = 0.06 + focus * 0.16;

            card.style.transform =
              'translateY(' + liftY.toFixed(2) + 'px) scale(' + scale.toFixed(3) + ')';
            card.style.zIndex = String(Math.round(1 + focus * 10));
            card.style.boxShadow =
              '0 ' + (6 + focus * 14).toFixed(1) + 'px ' +
              (14 + focus * 22).toFixed(1) + 'px rgba(11, 37, 69, ' +
              shadowAlpha.toFixed(3) + ')';
            card.style.borderColor =
              focus > 0.65
                ? 'rgba(224, 165, 38, ' + (0.35 + (focus - 0.65) * 1.8).toFixed(2) + ')'
                : 'transparent';
          });

          window.requestAnimationFrame(tick);
        };

        window.requestAnimationFrame(tick);
      }
    }
  });
})();
