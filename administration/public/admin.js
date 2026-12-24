const $ = (selector) => document.querySelector(selector);

let csrf = '';
let currentPage = '';
let editing = false;
let selected = null;
let frameDoc = null;
let installPrompt = null;
let dirty = false;
let history = [];
let historyIndex = -1;
let historyTimer = null;

async function api(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (options.method && options.method !== 'GET' && csrf) {
    headers['X-KRCS-CSRF'] = csrf;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'same-origin',
    cache: 'no-store'
  });
  const data = await response.json().catch(() => ({ error: 'Unexpected server response' }));
  if (!response.ok) throw Error(data.error || `Request failed (${response.status})`);
  return data;
}

function msg(element, text, ok = false) {
  element.textContent = text;
  element.style.color = ok ? '#13734e' : '#9b3b2e';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]));
}

function markDirty() {
  dirty = true;
  $('#saveBtn').disabled = false;
  $('#publishBtn').disabled = false;
}

function removeEditorMarkers() {
  if (!frameDoc) return;
  frameDoc.querySelectorAll('[contenteditable]').forEach((element) => {
    element.removeAttribute('contenteditable');
  });
  frameDoc.querySelectorAll('.krcs-editor-selected').forEach((element) => {
    element.classList.remove('krcs-editor-selected');
  });
  frameDoc.querySelector('#krcs-editor-styles')?.remove();
}

async function loadPages() {
  const data = await api('/api/pages');
  $('#pageSelect').innerHTML = data.pages
    .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name.replace('.html', '').replaceAll('-', ' '))}</option>`)
    .join('');
  currentPage = data.pages.includes(currentPage) ? currentPage : data.pages[0];
  $('#pageSelect').value = currentPage;
  await loadPage(currentPage);
}

async function loadPage(name) {
  currentPage = name;
  editing = false;
  selected = null;
  dirty = false;
  history = [];
  historyIndex = -1;
  $('#undoBtn').disabled = true;
  $('#redoBtn').disabled = true;
  $('#editStatus').textContent = '· editing off';
  frameDoc = null;
  $('#editToggle').textContent = 'Enable visual editing';
  $('#saveBtn').disabled = true;
  $('#publishBtn').disabled = true;
  disableProps();

  const data = await api('/api/page?name=' + encodeURIComponent(name));
  $('#preview').srcdoc = data.html
    .replace(/<head([^>]*)>/i, '<head$1><base href="/">');
  $('#preview').onload = () => {
    frameDoc = $('#preview').contentDocument;
    wireFrame();
  };
  msg($('#editorMessage'), 'Preview loaded.', true);
}

function wireFrame() {
  if (!frameDoc) return;
  frameDoc.designMode = 'off';

  if (!frameDoc.querySelector('#krcs-editor-styles')) {
    const style = frameDoc.createElement('style');
    style.id = 'krcs-editor-styles';
    style.textContent = `
      .krcs-editor-selected {
        outline: 3px solid #168b65 !important;
        outline-offset: 3px;
      }
      body.krcs-editor-active [contenteditable="true"] {
        cursor: text;
      }
    `;
    frameDoc.head.appendChild(style);
  }

  frameDoc.addEventListener('click', onFrameClick, true);
  frameDoc.addEventListener('input', (event) => {
    if (editing) {
      markDirty();
      clearTimeout(historyTimer);
      historyTimer = setTimeout(() => pushHistory(), 350);
    }
  }, true);
  frameDoc.addEventListener('dragstart', (event) => {
    if (!editing) return;
    const element = event.target.closest('h1,h2,h3,h4,h5,h6,p,a,button,img,li,section,article,div');
    if (!element) return;
    draggedElement = element;
    element.setAttribute('draggable', 'true');
  });
  frameDoc.addEventListener('dragover', onFrameDragOver, true);
  frameDoc.addEventListener('drop', onFrameDrop, true);
  frameDoc.addEventListener('keydown', onFrameKeyDown, true);
  setTimeout(pushHistory, 0);
}

function selectElement(element) {
  frameDoc?.querySelectorAll('.krcs-editor-selected').forEach((item) => {
    item.classList.remove('krcs-editor-selected');
  });
  selected = element;
  element.classList.add('krcs-editor-selected');
  $('#selectionInfo').textContent = describeElement(element);
}

function describeElement(element) {
  const name = element.tagName.toLowerCase();
  const extra = element.className && typeof element.className === 'string'
    ? '.' + element.className.replace(' krcs-editor-selected', '').trim().replace(/\s+/g, '.').slice(0, 35)
    : '';
  return `${name}${extra}`;
}

function onFrameClick(event) {
  if (!editing) return;
  event.preventDefault();
  event.stopPropagation();

  if (event.shiftKey) {
    const block = event.target.closest('section,header,footer,main,article,aside,div');
    if (block) {
      selectElement(block);
      updateInspector();
      return;
    }
  }

  const image = event.target.closest('img');
  if (image) {
    selectElement(image);
    updateInspector();
    $('#imagePreview').src = image.src;
    return;
  }

  const supported = event.target.closest(
    'h1,h2,h3,h4,h5,h6,p,a,button,li,span,strong,em,label,blockquote,dt,dd,small,section,main,header,footer,article,aside,div,ul,ol'
  );
  if (!supported) return;

  selectElement(supported);
  updateInspector();
}

function disableProps() {
  ['#textValue', '#imageUpload', '#addElementBtn', '#duplicateBtn', '#deleteBtn'].forEach((selector) => {
    if ($(selector)) $(selector).disabled = true;
  });
  ['#textControls', '#linkControls', '#imageControls', '#buttonControls'].forEach((selector) => {
    if ($(selector)) $(selector).hidden = true;
  });
  if ($('#textValue')) $('#textValue').value = '';
  $('#selectionInfo').textContent = 'No element selected';
}

function updateInspector() {
  if (!selected) return;
  const tag = selected.tagName.toLowerCase();
  const computed = getComputedStyle(selected);
  $('#selectionInfo').textContent = `${tag} · ${describeElement(selected)}`;
  $('#addElementBtn').disabled = false;
  $('#duplicateBtn').disabled = ['html', 'body', 'head', 'script', 'style'].includes(tag);
  $('#deleteBtn').disabled = ['html', 'body', 'head', 'header', 'footer', 'main', 'script', 'style'].includes(tag);
  $('#imageUpload').disabled = false;

  ['#textControls', '#linkControls', '#imageControls', '#buttonControls'].forEach((selector) => {
    $(selector).hidden = true;
  });

  if (tag === 'img') {
    $('#imageControls').hidden = false;
    $('#imagePreview').src = selected.src;
    $('#imageAlt').value = selected.alt || '';
    $('#imageWidth').value = selected.style.width || '';
    $('#imageHeight').value = selected.style.height || '';
    $('#objectFit').value = selected.style.objectFit || '';
    $('#borderRadius').value = selected.style.borderRadius || '';
  } else if (tag === 'a') {
    $('#textControls').hidden = false;
    $('#linkControls').hidden = false;
    $('#textValue').value = selected.innerText;
    $('#linkText').value = selected.innerText;
    $('#linkUrl').value = selected.getAttribute('href') || '';
    $('#linkNewTab').checked = selected.getAttribute('target') === '_blank';
  } else if (tag === 'button' || selected.classList.contains('btn') || selected.classList.contains('navcta')) {
    $('#textControls').hidden = false;
    $('#buttonControls').hidden = false;
    $('#textValue').value = selected.innerText;
    $('#buttonText').value = selected.innerText;
    $('#buttonUrl').value = selected.getAttribute('href') || '';
  } else if (selected.matches('h1,h2,h3,h4,h5,h6,p,li,span,strong,em,label,blockquote,dt,dd,small')) {
    $('#textControls').hidden = false;
    $('#textValue').value = selected.innerText;
  }

  $('#textColor').value = rgbToHex(computed.color) || '#102b46';
  $('#backgroundColor').value = rgbToHex(computed.backgroundColor) || '#ffffff';
  $('#borderColor').value = rgbToHex(computed.borderColor) || '#dce4eb';
  $('#fontSize').value = selected.style.fontSize || computed.fontSize || '';
  $('#fontWeight').value = selected.style.fontWeight || '';
  $('#textAlign').value = selected.style.textAlign || '';
  $('#lineHeight').value = selected.style.lineHeight || '';
  $('#elementPadding').value = selected.style.padding || '';
  $('#elementMargin').value = selected.style.margin || '';
  $('#elementWidth').value = selected.style.width || '';
  $('#elementMinHeight').value = selected.style.minHeight || '';
  $('#buttonWidth').value = selected.style.width || '';
  $('#buttonPadding').value = selected.style.padding || '';
}

function applySelectedProperty(property, value) {
  if (!selected) return;
  selected.style[property] = value;
  markDirty();
  clearTimeout(historyTimer);
  historyTimer = setTimeout(pushHistory, 350);
}

[
  ['textValue', 'textValue', 'innerText'],
  ['fontSize', 'fontSize', 'style'],
  ['fontWeight', 'fontWeight', 'style'],
  ['textAlign', 'textAlign', 'style'],
  ['lineHeight', 'lineHeight', 'style'],
  ['textColor', 'color', 'style'],
  ['backgroundColor', 'backgroundColor', 'style'],
  ['borderColor', 'borderColor', 'style'],
  ['elementPadding', 'padding', 'style'],
  ['elementMargin', 'margin', 'style'],
  ['elementWidth', 'width', 'style'],
  ['elementMinHeight', 'minHeight', 'style'],
  ['imageAlt', 'alt', 'attribute'],
  ['imageWidth', 'width', 'style'],
  ['imageHeight', 'height', 'style'],
  ['objectFit', 'objectFit', 'style'],
  ['borderRadius', 'borderRadius', 'style'],
  ['buttonWidth', 'width', 'style'],
  ['buttonPadding', 'padding', 'style']
].forEach(([id, property, type]) => {
  const control = $('#' + id);
  if (!control) return;
  const handler = () => {
    if (!selected) return;
    if (type === 'innerText') selected.innerText = control.value;
    else if (type === 'attribute') selected.setAttribute(property, control.value);
    else applySelectedProperty(property, control.value);
    markDirty();
  };
  control.addEventListener('input', handler);
  control.addEventListener('change', handler);
});

$('#linkText')?.addEventListener('input', () => {
  if (selected?.tagName === 'A') { selected.innerText = $('#linkText').value; markDirty(); }
});
$('#linkUrl')?.addEventListener('input', () => {
  if (selected?.tagName === 'A') { selected.setAttribute('href', $('#linkUrl').value); markDirty(); }
});
$('#linkNewTab')?.addEventListener('change', () => {
  if (selected?.tagName !== 'A') return;
  if ($('#linkNewTab').checked) selected.setAttribute('target', '_blank');
  else selected.removeAttribute('target');
  markDirty();
});
$('#buttonText')?.addEventListener('input', () => {
  if (selected) { selected.innerText = $('#buttonText').value; markDirty(); }
});
$('#buttonUrl')?.addEventListener('input', () => {
  if (selected) {
    if (selected.tagName === 'A') selected.setAttribute('href', $('#buttonUrl').value);
    else if (selected.tagName === 'BUTTON') selected.setAttribute('data-href', $('#buttonUrl').value);
    markDirty();
  }
});

function rgbToHex(rgb) {
  const matches = rgb.match(/\d+/g);
  if (!matches || matches.length < 3) return null;
  return '#' + matches.slice(0, 3).map((value) => Number(value).toString(16).padStart(2, '0')).join('');
}

function cleanSnapshotHtml() {
  if (!frameDoc) return '';
  const copy = frameDoc.documentElement.cloneNode(true);
  copy.querySelector('base')?.remove();
  copy.querySelector('#krcs-editor-styles')?.remove();
  copy.querySelectorAll('[contenteditable]').forEach((element) => element.removeAttribute('contenteditable'));
  copy.querySelectorAll('[draggable]').forEach((element) => element.removeAttribute('draggable'));
  copy.querySelectorAll('.krcs-editor-selected,.krcs-editor-drag-target').forEach((element) => {
    element.classList.remove('krcs-editor-selected', 'krcs-editor-drag-target');
  });
  copy.querySelectorAll('body.krcs-editor-active').forEach((element) => element.classList.remove('krcs-editor-active'));
  return '<!doctype html>\n' + copy.outerHTML;
}

function pushHistory() {
  if (!frameDoc) return;
  const snapshot = cleanSnapshotHtml();
  if (history[historyIndex] === snapshot) return;
  history = history.slice(0, historyIndex + 1);
  history.push(snapshot);
  if (history.length > 60) history.shift();
  else historyIndex++;
  historyIndex = history.length - 1;
  $('#undoBtn').disabled = historyIndex <= 0;
  $('#redoBtn').disabled = true;
}

function restoreHistory(index) {
  if (index < 0 || index >= history.length) return;
  const html = history[index].replace(/<base[^>]*>/i, '');
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  historyIndex = index;
  $('#undoBtn').disabled = historyIndex <= 0;
  $('#redoBtn').disabled = historyIndex >= history.length - 1;
  selected = null;
  disableProps();
  markDirty();
  setTimeout(() => wireFrame(), 0);
}

function onFrameKeyDown(event) {
  if (!editing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) $('#redoBtn').click();
    else $('#undoBtn').click();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    $('#saveBtn').click();
  }
  if (event.key === 'Escape') {
    selected?.removeAttribute('contenteditable');
    disableProps();
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && event.target === frameDoc.body) {
    deleteSelected();
  }
}

let draggedElement = null;
function onFrameDragOver(event) {
  if (!editing || !draggedElement) return;
  event.preventDefault();
  frameDoc.querySelectorAll('.krcs-editor-drag-target').forEach((element) => element.classList.remove('krcs-editor-drag-target'));
  const target = event.target.closest('section,article,div,main,header,footer,aside,body');
  if (target && target !== draggedElement) target.classList.add('krcs-editor-drag-target');
}

function onFrameDrop(event) {
  if (!editing || !draggedElement) return;
  event.preventDefault();
  const target = event.target.closest('section,article,div,main,header,footer,aside,body');
  if (!target || target === draggedElement || draggedElement.contains(target)) return;
  const rect = target.getBoundingClientRect();
  if (event.clientY < rect.top + rect.height / 2) target.before(draggedElement);
  else target.after(draggedElement);
  draggedElement = null;
  frameDoc.querySelectorAll('.krcs-editor-drag-target').forEach((element) => element.classList.remove('krcs-editor-drag-target'));
  markDirty();
  pushHistory();
}

$('#editToggle').onclick = () => {
  if (!frameDoc) return;
  editing = !editing;
  frameDoc.designMode = 'off';
  frameDoc.body.classList.toggle('krcs-editor-active', editing);
  $('#editStatus').textContent = editing ? '· editing on' : '· editing off';

  frameDoc.querySelectorAll(
    'h1,h2,h3,h4,h5,h6,p,a,button,li,span,strong,em,label,blockquote,dt,dd,small'
  ).forEach((element) => {
    if (editing) element.setAttribute('contenteditable', 'true');
    else element.removeAttribute('contenteditable');
  });

  $('#editToggle').textContent = editing ? 'Finish editing' : 'Enable visual editing';
  if (!editing) {
    disableProps();
  }
  msg(
    $('#editorMessage'),
    editing ? 'Visual editing enabled. Click text, headings, links, buttons or images to edit.' : 'Visual editing paused.',
    true
  );
};

function deleteSelected() {
  if (!selected) return;
  const tag = selected.tagName.toLowerCase();
  if (['html', 'body', 'head', 'header', 'footer', 'main', 'script', 'style'].includes(tag)) {
    msg($('#editorMessage'), 'This structural element cannot be deleted from the editor.');
    return;
  }
  if (!confirm(`Delete the selected ${tag} element?`)) return;
  selected.remove();
  selected = null;
  disableProps();
  markDirty();
  pushHistory();
  msg($('#editorMessage'), 'Element deleted.', true);
}

$('#deleteBtn').onclick = deleteSelected;

$('#duplicateBtn').onclick = () => {
  if (!selected) return;
  const clone = selected.cloneNode(true);
  clone.classList.remove('krcs-editor-selected', 'krcs-editor-drag-target');
  clone.removeAttribute('contenteditable');
  clone.removeAttribute('draggable');
  selected.after(clone);
  selectElement(clone);
  updateInspector();
  markDirty();
  pushHistory();
  msg($('#editorMessage'), 'Element duplicated.', true);
};

$('#addElementBtn').onclick = () => {
  if (!selected) return;
  const type = $('#addType').value;
  let element;
  if (type === 'heading') element = frameDoc.createElement('h2');
  if (type === 'paragraph') element = frameDoc.createElement('p');
  if (type === 'link') element = frameDoc.createElement('a');
  if (type === 'button') element = frameDoc.createElement('a');
  if (type === 'image') element = frameDoc.createElement('img');
  if (type === 'container') element = frameDoc.createElement('div');
  if (type === 'section') element = frameDoc.createElement('section');
  if (type === 'list') element = frameDoc.createElement('ul');

  if (type === 'heading') element.textContent = 'New heading';
  if (type === 'paragraph') element.textContent = 'New paragraph. Select and edit this text directly.';
  if (type === 'link') { element.textContent = 'New link'; element.href = '#'; }
  if (type === 'button') {
    element.textContent = 'New button';
    element.href = '#';
    element.className = 'btn';
  }
  if (type === 'image') {
    element.src = '/assets/logo/icon-192.png';
    element.alt = 'New image';
  }
  if (type === 'container') element.innerHTML = '<p>New container</p>';
  if (type === 'section') element.innerHTML = '<div class="container"><h2>New section</h2><p>Add section content.</p></div>';
  if (type === 'list') element.innerHTML = '<li>New list item</li>';

  selected.after(element);
  selectElement(element);
  updateInspector();
  markDirty();
  pushHistory();
  msg($('#editorMessage'), 'Element added.', true);
};

$('#undoBtn').onclick = () => {
  if (historyIndex > 0) restoreHistory(historyIndex - 1);
};
$('#redoBtn').onclick = () => {
  if (historyIndex < history.length - 1) restoreHistory(historyIndex + 1);
};

document.querySelectorAll('.device-switch button').forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll('.device-switch button').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    $('.preview-stage').dataset.device = button.dataset.device;
  };
});

$('#previewBtn').onclick = () => {
  if (!currentPage) return;
  window.open('/' + encodeURIComponent(currentPage), '_blank', 'noopener');
};

if ($('#applyText')) $('#applyText').onclick = () => {
  if (!selected) return;
  selected.innerText = $('#textValue').value;
  markDirty();
  pushHistory();
};

if ($('#applyColor')) $('#applyColor').onclick = () => {
  if (!selected) return;
  selected.style[$('#colorTarget')?.value || 'color'] = $('#colorValue').value;
  markDirty();
  pushHistory();
};

if ($('#colorValue')) $('#colorValue').oninput = () => {
  if (!selected) return;
  selected.style[$('#colorTarget')?.value || 'color'] = $('#colorValue').value;
  markDirty();
};

$('#imageUpload').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    msg($('#editorMessage'), 'Image exceeds 8 MB.');
    return;
  }

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const uploaded = await api('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ name: file.name, data: dataUrl })
    });

    if (selected?.tagName === 'IMG') {
      selected.src = uploaded.url;
    } else {
      const image = frameDoc.createElement('img');
      image.src = uploaded.url;
      image.alt = file.name.replace(/\.[^.]+$/, '');
      image.style.maxWidth = '100%';

      if (selected?.parentNode) {
        selected.parentNode.insertBefore(image, selected.nextSibling);
      } else {
        (frameDoc.querySelector('main') || frameDoc.body).appendChild(image);
      }
      selectElement(image);
      $('#selectionInfo').textContent = 'Image: ' + image.alt;
      updateInspector();
    }

    markDirty();
    msg($('#editorMessage'), 'Image uploaded and preview updated. Save the page to keep the change.', true);
  } catch (error) {
    msg($('#editorMessage'), error.message);
  }
  event.target.value = '';
};

async function save(publish) {
  if (!frameDoc) return;
  try {
    const copy = frameDoc.documentElement.cloneNode(true);
    copy.querySelector('base')?.remove();
    copy.querySelector('#krcs-editor-styles')?.remove();
    copy.querySelectorAll('[contenteditable]').forEach((element) => element.removeAttribute('contenteditable'));
    copy.querySelectorAll('.krcs-editor-selected').forEach((element) => element.classList.remove('krcs-editor-selected'));
    copy.querySelectorAll('body.krcs-editor-active').forEach((element) => element.classList.remove('krcs-editor-active'));

    const html = '<!doctype html>\n' + copy.outerHTML;
    const data = await api('/api/page', {
      method: 'PUT',
      body: JSON.stringify({ name: currentPage, html, publish })
    });

    dirty = false;
    $('#saveBtn').disabled = true;
    $('#publishBtn').disabled = true;
    if (publish) {
      msg(
        $('#editorMessage'),
        data.githubUrl
          ? 'Saved and published to GitHub successfully.'
          : `Saved locally. ${data.warning || 'GitHub publish was not confirmed.'}`,
        !!data.githubUrl
      );
    } else {
      msg($('#editorMessage'), 'Draft saved to the server.', true);
    }
  } catch (error) {
    msg($('#editorMessage'), error.message);
  }
}

$('#saveBtn').onclick = () => save(false);
$('#publishBtn').onclick = () => save(true);
$('#pageSelect').onchange = (event) => loadPage(event.target.value);
$('#reloadBtn').onclick = () => loadPage(currentPage);

function showTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => { tab.hidden = true; });
  $('#' + name + 'Tab').hidden = false;
  document.querySelectorAll('.nav').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === name);
  });
  $('#viewTitle').textContent = ({
    editor: 'Website editor',
    admins: 'Administrator control',
    activity: 'Activity log',
    install: 'App installation'
  })[name];
  if (name === 'admins') loadMe();
  if (name === 'activity') loadActivity();
}

document.querySelectorAll('.nav').forEach((button) => {
  button.onclick = () => showTab(button.dataset.tab);
});

async function loadMe() {
  const data = await api('/api/me');
  $('#adminName').textContent = data.username;
  $('#adminList').innerHTML = data.admins
    .map((admin) => `<div class="admin-card"><b>${escapeHtml(admin.username)}</b><small>${escapeHtml(admin.role)} · active</small></div>`)
    .join('');
  const other = data.admins.filter((admin) => admin.username !== data.username);
  $('#replaceSelect').innerHTML = other
    .map((admin) => `<option>${escapeHtml(admin.username)}</option>`)
    .join('');
  $('#replaceBtn').disabled = data.role !== 'owner' || !other.length;
}

$('#replaceBtn').onclick = async () => {
  if (!confirm('Replace the selected administrator? The existing account will be deactivated and a new generated account will take its place.')) return;
  try {
    const data = await api('/api/replace-admin', {
      method: 'POST',
      body: JSON.stringify({
        replaceUsername: $('#replaceSelect').value,
        transferOwnership: $('#transferOwnership').checked
      })
    });
    $('#replacementResult').hidden = false;
    $('#replacementResult').innerHTML =
      '<b>New administrator credentials — shown once.</b>' +
      '<code>Username: ' + escapeHtml(data.credential.username) + '</code>' +
      '<code>Password: ' + escapeHtml(data.credential.password) + '</code>';
    await loadMe();
  } catch (error) {
    $('#replacementResult').hidden = false;
    $('#replacementResult').textContent = error.message;
  }
};

async function loadActivity() {
  const data = await api('/api/audit');
  $('#activityList').innerHTML = data.audit.length
    ? data.audit.map((entry) =>
      `<div class="activity-item"><b>${escapeHtml(entry.action)}</b> · ${escapeHtml(entry.by)}<small>${new Date(entry.at).toLocaleString()} ${escapeHtml(entry.detail || '')}</small></div>`
    ).join('')
    : 'No activity recorded yet.';
}

window.addEventListener('beforeunload', (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('#pwaInstall').hidden = false;
});

async function triggerInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('#pwaInstall').hidden = true;
  } else {
    msg($('#editorMessage'), 'If installation is supported, use your browser menu and choose Install app or Add to Home Screen.');
  }
}
if ($('#pwaInstall')) $('#pwaInstall').onclick = triggerInstall;

if ($('#newPageBtn')) $('#newPageBtn').onclick = async () => {
  const raw = prompt('New page filename (letters, numbers and hyphens; .html added automatically):');
  if (!raw) return;
  const slug = raw.toLowerCase()
    .replace(/\.html$/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return;

  try {
    const data = await api('/api/create-page', {
      method: 'POST',
      body: JSON.stringify({ name: slug + '.html', title: slug.replaceAll('-', ' ') })
    });
    await loadPages();
    $('#pageSelect').value = data.name;
    await loadPage(data.name);
    msg($('#editorMessage'), 'New page created. Add content in visual editing mode, then save.', true);
  } catch (error) {
    msg($('#editorMessage'), error.message);
  }
};

if ($('#deletePageBtn')) $('#deletePageBtn').onclick = async () => {
  if (!currentPage || currentPage === 'index.html') {
    alert('The homepage cannot be deleted.');
    return;
  }
  if (!confirm('Permanently delete ' + currentPage + ' from the website files?')) return;
  try {
    await api('/api/page?name=' + encodeURIComponent(currentPage), { method: 'DELETE' });
    await loadPages();
    msg($('#editorMessage'), 'Page deleted.', true);
  } catch (error) {
    msg($('#editorMessage'), error.message);
  }
};


$('#logoutBtn').onclick = async () => {
  try {
    await api('/api/logout', { method: 'POST', body: '{}' });
  } finally {
    location.reload();
  }
};

(async () => {
  try {
    const data = await api('/api/me');
    csrf = data.csrf;
    $('#adminName').textContent = data.username;
    $('#appView').hidden = false;
    await loadPages();
    await loadMe();
  } catch (error) {
    location.replace('/admin/login.html');
  }
})();
