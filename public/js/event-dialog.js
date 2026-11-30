// The event dialogs (AGENT_START §6, §11): "Nýr viðburður" on the front page and "Breyta" on the
// management page. Without this script their buttons are links to the form pages. A <dialog>
// gives the dark backdrop and keeps focus inside. It zooms in when it opens (CSS) and zooms out
// when it closes: by its close button, "Hætta við" or Escape. A person who has asked for reduced
// motion gets no animation. Saving sends the form as the form page does and asks for JSON, so
// errors show next to the fields and nothing entered is lost; the server checks everything again.
// A new event is always a draft (BR-22), and closing its dialog keeps what was entered. Closing
// the edit dialog without saving puts the saved values back. The images are chosen, shown and
// removed by public/js/image-preview.js, which the page loads first.
{
  // Long enough for a 2 MB image on a slow phone connection.
  const SAVE_TIMEOUT_MS = 120000;
  // A save reloads the page. A click this soon after a reload is the second click of a
  // double-click on the save button, which sat where the opening button now is.
  const JUST_RELOADED_MS = 700;
  // The closing animation's length in scss/_teacher.scss.
  const CLOSING_MS = 150;
  const afterReload = performance.getEntriesByType('navigation')[0]?.type === 'reload';

  for (const dialog of document.querySelectorAll('dialog[data-event-dialog]')) {
    const kind = dialog.dataset.eventDialog;
    const prefix = dialog.id.replace(/-dialog$/, '');
    const keepsInput = kind === 'new';
    const form = dialog.querySelector('form[data-event-form]');
    const formError = form.querySelector('[data-form-error]');
    const progress = form.querySelector('[data-progress]');
    const save = form.querySelector('[data-save]');
    const openers = [...document.querySelectorAll('[data-open-event-dialog]')]
      .filter((opener) => (opener.dataset.openEventDialog || 'new') === kind);

    // The closing animation: the class runs it (scss/_teacher.scss), and the dialog closes when it
    // ends, or after its length if no end is reported.
    let closingTimer = null;
    function finishClosing() {
      clearTimeout(closingTimer);
      closingTimer = null;
      dialog.removeEventListener('animationend', onAnimationEnd);
      dialog.classList.remove('is-closing');
      if (dialog.open) dialog.close();
    }
    function onAnimationEnd(event) {
      if (event.target === dialog && !event.pseudoElement) finishClosing();
    }
    function closeDialog() {
      if (!dialog.open || dialog.classList.contains('is-closing')) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        dialog.close();
        return;
      }
      dialog.classList.add('is-closing');
      dialog.addEventListener('animationend', onAnimationEnd);
      closingTimer = setTimeout(finishClosing, CLOSING_MS + 50);
    }

    for (const opener of openers) {
      opener.addEventListener('click', (event) => {
        event.preventDefault();
        if (afterReload && performance.now() < JUST_RELOADED_MS) return;
        if (dialog.classList.contains('is-closing')) finishClosing();
        if (dialog.open) return;
        dialog.showModal();
        form.elements.title_is.focus();
      });
    }

    for (const button of form.querySelectorAll('[data-dialog-close]')) {
      button.addEventListener('click', closeDialog);
    }

    // Escape: the zoom out too, instead of closing at once. Where the browser does not let the
    // close wait, the 'close' handler below tidies up.
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeDialog();
    });

    // The control a message belongs to. The one about brautir goes with the group of braut
    // checkboxes, as on the form page (BR-24).
    const controlFor = (name) => form.querySelector(name === 'brautir' ? '[data-brautir-group]' : `[name="${name}"]`);

    function unlinkError(control) {
      control.removeAttribute('aria-invalid');
      const describedBy = (control.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => !id.endsWith('-error')).join(' ');
      if (describedBy) control.setAttribute('aria-describedby', describedBy);
      else control.removeAttribute('aria-describedby');
    }

    function clearErrors() {
      formError.hidden = true;
      formError.textContent = '';
      for (const message of form.querySelectorAll('.field__error')) message.remove();
      for (const control of form.querySelectorAll('[aria-invalid]')) unlinkError(control);
    }

    function showFormError(text) {
      formError.textContent = text;
      formError.hidden = false;
      formError.scrollIntoView({ block: 'nearest' });
    }

    // A message next to its field, linked to it and read out by screen readers (§11).
    function showFieldError(name, text) {
      const message = document.createElement('p');
      message.className = 'field__error';
      message.id = `${prefix}-${name}-error`;
      message.setAttribute('role', 'alert');
      message.textContent = text;
      const slot = form.querySelector(`[data-error-slot="${name}"]`);
      const control = controlFor(name);
      if (slot) slot.append(message);
      else if (control) control.before(message);
      else {
        showFormError(text);
        return;
      }
      if (control) {
        control.setAttribute('aria-invalid', 'true');
        control.setAttribute('aria-describedby', `${control.getAttribute('aria-describedby') ?? ''} ${message.id}`.trim());
      }
    }

    function setBusy(busy) {
      save.disabled = busy;
      form.setAttribute('aria-busy', String(busy));
      if (!busy) progress.hidden = true;
    }

    // Disabling the save button drops keyboard focus. This puts it somewhere useful, unless the
    // person has moved on to another field in the meantime.
    function focusIfDropped(target) {
      if ([document.body, dialog, null].includes(document.activeElement)) target?.focus({ preventScroll: true });
    }

    // Closing the dialog while the form is still on its way to the server stops the save. Once all
    // of it has been sent, the save goes through and the page shows the result. The edit dialog
    // then goes back to the saved values: reset() puts back what the page was loaded with.
    let sending = null;
    let saved = false;
    dialog.addEventListener('close', () => {
      clearTimeout(closingTimer);
      closingTimer = null;
      dialog.removeEventListener('animationend', onAnimationEnd);
      dialog.classList.remove('is-closing');
      sending?.abort();
      if (!keepsInput && !saved) {
        form.reset();
        clearErrors();
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      clearErrors();
      setBusy(true);

      const request = new XMLHttpRequest();
      request.open('POST', form.action);
      request.timeout = SAVE_TIMEOUT_MS;
      request.setRequestHeader('Accept', 'application/json');
      request.setRequestHeader('X-CSRF-Token', form.elements._csrf.value);
      request.upload.addEventListener('progress', (sent) => {
        if (!sent.lengthComputable) return;
        progress.hidden = false;
        progress.value = (sent.loaded / sent.total) * 100;
      });
      const failed = (text) => {
        setBusy(false);
        showFormError(text);
        focusIfDropped(save);
      };
      request.addEventListener('load', () => {
        let reply = null;
        try {
          reply = JSON.parse(request.responseText);
        } catch {
          // Not JSON: a page, such as the login page or an error page. Handled below.
        }
        if (request.status === 200 && reply?.ok) {
          // The confirmation and the result are on the page that loads next. A new event's form
          // is emptied first, because some browsers fill a form in again after a reload, which
          // would invite saving it twice. The edit dialog closes, and the same page shows the
          // new values.
          saved = true;
          if (keepsInput) form.reset();
          if (dialog.open) dialog.close();
          if (form.dataset.afterSave) location.hash = form.dataset.afterSave;
          location.reload();
          return;
        }
        if (reply?.errors) {
          setBusy(false);
          for (const [name, text] of Object.entries(reply.errors)) showFieldError(name, text);
          focusIfDropped(form.querySelector('[aria-invalid="true"]'));
          form.querySelector('.field__error')?.scrollIntoView({ block: 'center' });
          return;
        }
        // Without a login the server sends the request on to the login page; without the right, or
        // with a token from an earlier login, it answers 403.
        const loginEnded = request.status === 403 || new URL(request.responseURL, location.href).pathname === '/login';
        failed(loginEnded ? form.dataset.sessionEnded : form.dataset.error);
      });
      request.addEventListener('error', () => failed(form.dataset.error));
      request.addEventListener('timeout', () => failed(form.dataset.error));
      request.addEventListener('abort', () => setBusy(false));
      request.upload.addEventListener('loadend', () => {
        sending = null;
      });
      sending = request;
      request.send(new FormData(form));
    });
  }
}
