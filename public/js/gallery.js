// The arrows and the "Mynd n af m" count for an event's images (BR-27, AGENT_START §6, §11).
// Without this script the images still scroll sideways, by swipe, scroll bar or the arrow keys.
//
// The arrows go round, and the images always move the way the arrow points. To do that, the
// script puts a copy of the last image before the first and a copy of the first after the last.
// "Next" on the last image moves on to the copy of the first, from the right; once it is there,
// the strip jumps without animation to the real first image, which looks exactly the same. The
// copies are hidden from screen readers, cannot be focused and are never counted.
for (const gallery of document.querySelectorAll('[data-gallery]')) {
  const strip = gallery.querySelector('[data-gallery-strip]');
  const count = gallery.querySelector('[data-gallery-count]');
  const slides = [...strip.children];
  const total = slides.length;
  // One step takes this long, whichever way and from wherever it starts.
  const duration = 350;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const copyOf = (slide) => {
    const copy = slide.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    copy.dataset.galleryCopy = '';
    for (const image of copy.querySelectorAll('img')) {
      image.alt = '';
      image.removeAttribute('loading');
    }
    return copy;
  };
  strip.prepend(copyOf(slides[total - 1]));
  strip.append(copyOf(slides[0]));

  // Places in the strip: 0 is the copy of the last image, 1 to total the real images, and
  // total + 1 the copy of the first. `place` is where the strip is, or is on its way to.
  let place = 1;
  let frame = 0;
  let settleTimer = 0;
  let touching = false;

  const width = () => strip.firstElementChild.getBoundingClientRect().width;
  const real = (at) => (((at - 1) % total) + total) % total;
  // From a copy, the real image it stands for; anywhere else, the same place.
  const unwrap = (at) => real(at) + 1;

  function jumpTo(left) {
    strip.scrollLeft = left;
  }

  function update() {
    const text = count.dataset.label.replace('{n}', real(Math.round(strip.scrollLeft / width())) + 1);
    if (count.textContent !== text) count.textContent = text;
  }

  function cancelFrame() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function stopAnimation() {
    cancelFrame();
    strip.classList.remove('gallery__strip--moving');
  }

  // On a copy, jump to the real image without animation. The strip moves by whole rounds of
  // images, so what is on the screen does not change.
  function leaveCopy() {
    const to = unwrap(place);
    if (to !== place) {
      jumpTo(strip.scrollLeft + (to - place) * width());
      place = to;
    }
  }

  function animateTo(to) {
    cancelFrame();
    place = to;
    if (reducedMotion.matches) {
      strip.classList.remove('gallery__strip--moving');
      place = unwrap(to);
      jumpTo(place * width());
      return;
    }
    const from = strip.scrollLeft;
    const distance = to * width() - from;
    const start = performance.now();
    // Without snapping while the script moves the strip, or it would pull towards an image.
    strip.classList.add('gallery__strip--moving');
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      jumpTo(from + distance * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        jumpTo(to * width());
        leaveCopy();
        strip.classList.remove('gallery__strip--moving');
      }
    };
    frame = requestAnimationFrame(tick);
  }

  function step(by) {
    // A press during a step goes on from where that step is heading. If that is a copy, the strip
    // first moves by a whole round, which keeps the picture on the screen the same. After a swipe,
    // it goes on from the image in view. Snapping stays off between the two steps.
    if (frame) cancelFrame();
    else place = Math.round(strip.scrollLeft / width());
    leaveCopy();
    animateTo(place + by);
  }

  // A swipe or a scroll by hand. When it has stopped on a copy, the strip jumps to the real image.
  // "scrollend" is missing in some browsers, so a short pause in the scroll events counts too.
  function settled() {
    clearTimeout(settleTimer);
    if (frame || touching) return;
    const at = Math.round(strip.scrollLeft / width());
    if (Math.abs(strip.scrollLeft - at * width()) > 1) return;
    place = at;
    leaveCopy();
  }

  for (const [selector, by] of [['[data-gallery-previous]', -1], ['[data-gallery-next]', 1]]) {
    const button = gallery.querySelector(selector);
    button.hidden = false;
    button.addEventListener('click', () => step(by));
  }
  // With focus on the images, the arrow keys step one whole image at a time.
  strip.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  // A finger or the wheel on the strip takes over from a step that is under way.
  strip.addEventListener('touchstart', () => {
    touching = true;
    stopAnimation();
  }, { passive: true });
  strip.addEventListener('touchend', () => {
    touching = false;
    settleTimer = setTimeout(settled, 150);
  }, { passive: true });
  strip.addEventListener('touchcancel', () => {
    touching = false;
  }, { passive: true });
  strip.addEventListener('wheel', () => {
    if (frame) stopAnimation();
  }, { passive: true });
  strip.addEventListener('scroll', () => {
    update();
    if (frame) return;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settled, 150);
  }, { passive: true });
  strip.addEventListener('scrollend', settled);
  // A new width, from a resized window or a turned phone, keeps the same image in view.
  new ResizeObserver(() => {
    stopAnimation();
    place = unwrap(place);
    jumpTo(place * width());
  }).observe(strip);

  jumpTo(width());
  update();
}
