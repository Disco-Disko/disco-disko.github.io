/* Everything that moves or opens on discodisko.com. The pages work without it: clips get ordinary controls, galleries scroll,
   pictures open as files, and the music has a link to YouTube. No cookies, nothing is sent anywhere. */
(function () {
  var root = document.documentElement, all = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  // ---------- one switch for everything that moves. It starts off for visitors who asked their device for less motion or
  // less data. The choice is remembered in the browser (localStorage "still"), as the privacy page says.
  var KEY = 'still', kept = null, onSwitch = [];
  try { kept = localStorage.getItem(KEY); } catch (e) { /* storage is off: the choice lasts for this page */ }
  var still = kept !== null ? kept === '1' : matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator.connection && navigator.connection.saveData);
  var buttons = all('[data-still]');
  function apply() {
    root.classList.toggle('calm', still);
    buttons.forEach(function (b) { b.hidden = false; b.setAttribute('data-now', still ? 'still' : 'moving'); b.lastElementChild.textContent = b.getAttribute(still ? 'data-play' : 'data-pause'); });
    onSwitch.forEach(function (f) { f(); });
  }
  buttons.forEach(function (b) { b.addEventListener('click', function () { still = !still; try { localStorage.setItem(KEY, still ? '1' : '0'); } catch (e) { /* see above */ } apply(); }); });

  // ---------- clips: fetched and played only while they are on screen
  all('video[data-clip]').forEach(function (v) {
    var seen = false; v.controls = false;
    function go() {
      if (still || !seen) { v.pause(); return; }
      var p = v.play(); if (p) p.catch(function (e) { if (e.name === 'NotAllowedError') v.controls = true; });   // e.g. an iPhone in low power mode
    }
    new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; go(); }, { threshold: .3 }).observe(v);
    onSwitch.push(go);
  });

  // ---------- the stage: each lamp swings around the mirror ball, and the ball lights up exactly when a beam crosses it.
  // The swing is known in advance, so the light is worked out once for a whole swing and handed to the browser as an
  // animation of its own. Nothing runs per frame; it is all worked out again when the window changes size.
  (function () {
    var sky = document.querySelector('.sky'), ball = document.querySelector('.ballsvg'), lamps = all('.lamp'); if (!ball || lamps.length < 2 || !ball.animate) return;
    var lights = [document.querySelector('.light-l'), document.querySelector('.light-r')], running = [], away = false;
    var AXIS = Math.atan2(35, 840), AMP = [15, 16], SWING = [11000, 13000], START = [0, -4000], FACES = [177, 2], RAD = Math.PI / 180;   // FACES: which way each ring of light dots was drawn
    function ease(x) { var a = 0, b = 1, t, i; for (i = 0; i < 24; i++) { t = (a + b) / 2; if (3 * (1 - t) * (1 - t) * t * .42 + 3 * (1 - t) * t * t * .58 + t * t * t < x) a = t; else b = t; } return 3 * (1 - t) * t * t + t * t * t; }   // CSS ease-in-out
    function aim() {
      running.forEach(function (a) { a.cancel(); }); running = [];
      var bb = ball.getBoundingClientRect(), cx = bb.left + bb.width / 2, cy = bb.top + bb.height * 190 / 340, r = bb.width * 100 / 320; if (!bb.width) return;
      lamps.forEach(function (lamp, i) {
        // the right lamp is mirrored with CSS, so its place is worked out from its box (Safari's getScreenCTM forgets the mirror)
        var box = lamp.getBoundingClientRect(), s = box.width / 900, flip = lamp.classList.contains('lamp-r'), x0 = flip ? box.right - 60 * s : box.left + 60 * s, y0 = box.top + 60 * s;
        var dx = flip ? x0 - cx : cx - x0, dy = cy - y0, far = Math.hypot(dx, dy), to = Math.atan2(dy, dx), mid = (to - AXIS) / RAD, amp = AMP[i], D = SWING[i];
        var turn = function (d) { return { transform: 'rotate(' + (mid + d).toFixed(2) + 'deg)', easing: 'ease-in-out' }; }, time = { duration: 2 * D, iterations: Infinity, delay: START[i] };
        running.push(lamp.querySelector('.swivel').animate([turn(-amp), turn(amp), turn(-amp)], time));
        var frames = []; for (var k = 0; k <= 60; k++) {
          var p = k / 60, off = Math.abs((2 * ease(p < .5 ? p * 2 : 2 - p * 2) - 1) * amp * RAD), along = far * Math.cos(off), half = along * Math.tan(13.5 * RAD) * .9, hit = Math.max(0, 1 - far * Math.sin(off) / half);
          frames.push({ opacity: (hit * hit * (3 - 2 * hit)).toFixed(3), offset: p });
        }
        running.push(lights[i].animate(frames, time));
        var a = Math.atan2(y0 - cy, x0 - cx), hitAt = lights[i].querySelector('.hit'), dots = lights[i].querySelector('.dots');
        hitAt.setAttribute('cx', ((cx + Math.cos(a) * r * .45 - bb.left) * 320 / bb.width).toFixed(1)); hitAt.setAttribute('cy', ((cy + Math.sin(a) * r * .45 - bb.top) * 340 / bb.height).toFixed(1));
        dots.setAttribute('transform', 'rotate(' + (a / RAD + FACES[i]).toFixed(1) + ' 160 190)');
      });
      if (still) running.forEach(function (a, i) { a.currentTime = SWING[i >> 1] * .42 + START[i >> 1]; });   // a still picture with both beams on the ball
      go();
    }
    function go() { sky.classList.toggle('away', away); running.forEach(function (a) { if (still || away) a.pause(); else a.play(); }); }
    var wait; addEventListener('resize', function () { clearTimeout(wait); wait = setTimeout(aim, 150); });
    new IntersectionObserver(function (e) { away = !e[e.length - 1].isIntersecting; go(); }).observe(sky);
    onSwitch.push(go); aim(); addEventListener('load', aim);
  })();
  apply();

  // ---------- galleries: arrows for the mouse, and a large picture on a click
  var big = document.querySelector('[data-big]');
  all('[data-shots]').forEach(function (box) {
    var rail = box.querySelector('.rail'), steps = all('.step', box), links = all('a', rail), at = 0;
    function ends() { steps[0].disabled = rail.scrollLeft < 8; steps[1].disabled = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8; }
    steps.forEach(function (b) { b.hidden = false; b.addEventListener('click', function () { rail.scrollBy({ left: b.getAttribute('data-step') * rail.clientWidth * .7, behavior: still ? 'auto' : 'smooth' }); }); });
    rail.addEventListener('scroll', ends, { passive: true }); addEventListener('resize', ends); ends();
    if (!big || !big.showModal) return;
    function show(i) { at = (i + links.length) % links.length; var img = links[at].firstElementChild; big.querySelector('img').src = links[at].href; big.querySelector('img').alt = img.alt; big.querySelector('p').textContent = links[at].nextElementSibling.textContent; }
    links.forEach(function (a, i) { a.addEventListener('click', function (e) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); show(i); big.showModal(); }); });
    all('[data-turn]', big).forEach(function (b) { b.addEventListener('click', function () { show(at + +b.getAttribute('data-turn')); }); });
    big.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
    big.addEventListener('click', function (e) { if (e.target === big || e.target.hasAttribute('data-close')) big.close(); });
  });

  // ---------- the music: nothing is fetched from YouTube before this button is pressed
  all('[data-play]').forEach(function (b) {
    b.hidden = false;
    b.addEventListener('click', function () {
      var box = b.closest('[data-mix]'), f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + box.getAttribute('data-mix') + '?list=' + box.getAttribute('data-list') + '&autoplay=1&rel=0';
      f.title = box.getAttribute('data-title'); f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.setAttribute('allowfullscreen', '');
      box.textContent = ''; box.appendChild(f); f.focus();
    });
  });
})();
