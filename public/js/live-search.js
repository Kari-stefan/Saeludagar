// The front page's lists follow their search field while the person types (BR-63, AGENT_START
// §11). Without this script the field is part of a plain GET form, and "Leita" opens the very
// address this script fetches. The server stays the only source of truth: each list's results, the
// active choices, the other list's kept choices and the "Sía" button's count are those of the page
// "Leita" would open, put in place of the old ones. Nothing else is replaced, so the field keeps
// its focus, caret and text, an open menu stays open, and whatever is typed into "Sía" but not yet
// applied stays there. The listeners are on the document, because card-signup.js replaces the
// page's content after "Skrá" or "Afskrá".
if (document.querySelector('[data-home-content]')) {
  // A quarter of a second after the last key (§11).
  const DELAY_MS = 250;
  const homeContent = document.querySelector('[data-home-content]');
  const homeFlash = document.querySelector('[data-home-flash]');
  // The waiting timer of each form, by the form's id.
  const timers = new Map();
  // The one request on its way, if any: { controller, form (its id), text }.
  let inFlight = null;
  // Counts requests, so an answer that is no longer the newest is never shown.
  let newest = 0;
  // True while card-signup.js sends "Skrá" or "Afskrá": its answer replaces the page's content, so
  // nothing is sent until it is in.
  let cardSending = false;

  // What the list shows for this field: the field's value attribute, which the server rendered and
  // this script updates after each live update. Typing changes only the value, not the attribute.
  const shownText = (field) => field.defaultValue.trim();

  const stopRequest = () => {
    inFlight?.controller.abort();
    inFlight = null;
  };

  const stopAll = () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    stopRequest();
  };

  // The address "Leita" would open: the form's fields without the empty ones, on the form's action
  // path, without the fragment.
  const addressOf = (form) => {
    const url = new URL(form.getAttribute('action'), location.href);
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (typeof value === 'string' && value !== '') query.append(name, value);
    }
    url.search = query.toString();
    url.hash = '';
    return url;
  };

  // Puts the fetched page's parts in place of the old: every list's results that changed, and in
  // every browse form its kept fields, its chips and the "Sía" button's text.
  const update = (page, address, form, field) => {
    // The hidden returnTo fields (the cards', and the header's language and theme switches) name the
    // address the page now shows. Setting them first means a list whose cards did not change
    // compares equal and is left alone.
    for (const input of document.querySelectorAll('input[name="returnTo"]')) input.value = address;
    for (const fresh of page.querySelectorAll('[data-results]')) {
      const old = homeContent.querySelector(`[data-results="${fresh.dataset.results}"]`);
      if (!old) continue;
      old.dataset.resultCount = fresh.dataset.resultCount;
      if (old.innerHTML !== fresh.innerHTML) old.replaceChildren(...document.adoptNode(fresh).childNodes);
    }
    for (const fresh of page.querySelectorAll('form.browse[id]')) {
      const old = document.getElementById(fresh.id);
      if (!old?.matches('form.browse')) continue;
      for (const part of ['[data-browse-kept]', '[data-browse-chips]']) {
        const from = fresh.querySelector(part);
        const to = old.querySelector(part);
        if (from && to && from.innerHTML !== to.innerHTML) to.replaceChildren(...document.adoptNode(from).childNodes);
      }
      const summary = old.querySelector('[data-browse-filter] > summary');
      const text = fresh.querySelector('[data-browse-filter] > summary')?.textContent;
      if (summary && text !== undefined && summary.textContent !== text) summary.textContent = text;
    }
    const freshField = page.getElementById(field.id);
    if (freshField) field.defaultValue = freshField.defaultValue;
    // Screen readers read out how many events the list now shows.
    const name = form.dataset.liveSearch;
    const status = homeContent.querySelector(`[data-results-status="${name}"]`);
    const count = homeContent.querySelector(`[data-results="${name}"]`)?.dataset.resultCount;
    if (status && count) status.textContent = count;
    history.replaceState(history.state, '', address);
  };

  const send = async (field) => {
    const form = field.form;
    timers.delete(form.id);
    if (cardSending || !form.isConnected) return;
    const text = field.value.trim();
    if (inFlight?.form === form.id && inFlight.text === text) return;
    // Back to what the list shows: whatever was on its way for this list is no longer wanted.
    if (text === shownText(field)) {
      if (inFlight?.form === form.id) stopRequest();
      return;
    }
    stopRequest();
    const url = addressOf(form);
    const address = url.pathname + url.search;
    const controller = new AbortController();
    const request = { controller, form: form.id, text };
    const number = ++newest;
    inFlight = request;
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/html' } });
      if (!res.ok) throw new Error(String(res.status));
      const html = await res.text();
      if (number !== newest || cardSending) return;
      const page = new DOMParser().parseFromString(html, 'text/html');
      // A different page came back, such as a guest's after the login ended: show it as it is.
      if (!page.querySelector(`[data-results="${form.dataset.liveSearch}"]`)) {
        location.assign(url);
        return;
      }
      update(page, address, form, field);
    } catch {
      // Aborted, or the network failed: the list stays as it is, and "Leita" still works.
      return;
    } finally {
      if (inFlight === request) inFlight = null;
    }
    recheck();
  };

  const schedule = (field) => {
    clearTimeout(timers.get(field.form.id));
    timers.set(field.form.id, setTimeout(() => send(field), DELAY_MS));
  };

  // A field whose text is not what its list shows, and that nothing is on its way for, is sent
  // again: one typed in while the other list's answer or a card's sign-up was on its way.
  const recheck = () => {
    for (const field of homeContent.querySelectorAll('form.browse[data-live-search] input.browse__search')) {
      const id = field.form.id;
      if (field.value.trim() !== shownText(field) && !timers.has(id) && inFlight?.form !== id) schedule(field);
    }
  };

  document.addEventListener('input', (event) => {
    const field = event.target;
    if (!field.matches?.('input.browse__search') || !field.form?.matches('form.browse[data-live-search]')) return;
    schedule(field);
  });

  // "Leita" or Enter opens the page itself, and a card's "Skrá" or "Afskrá" brings new content:
  // nothing of this script's may land on top of either. Capture runs this before card-signup.js.
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (form.matches?.('form[data-card-signup]')) {
      cardSending = true;
      stopAll();
    } else if (form.matches?.('form.browse[data-live-search]')) {
      stopAll();
    }
  }, true);

  // card-signup.js has put the server's answer in place (new content, or a message alone when it
  // failed). The list now shows its form's address again, so any field typed in meanwhile is sent.
  const settled = () => {
    if (!cardSending) return;
    cardSending = false;
    recheck();
  };
  const observer = new MutationObserver(settled);
  observer.observe(homeContent, { childList: true });
  if (homeFlash) observer.observe(homeFlash, { childList: true });
}
