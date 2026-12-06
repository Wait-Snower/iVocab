import { entryKey, entryText, exportLibrary, mergeEntries, parseImport, parseLibrary, pickEntry, searchEntries, statuses } from './vocab.js';

const byId = (id) => document.getElementById(id);
const storageKey = `ivocab:library:v1:${new URL('./', import.meta.url).pathname}`;
const editor = byId('editor');
const deletion = byId('deletion');
const importInput = byId('import-file');
const librarySearch = byId('library-search');
const wordList = byId('word-list');
const answerActions = byId('answer-actions');
const answerButtons = [...answerActions.querySelectorAll('button')];

let entries = [];
let activeView = 'review';
let currentId = null;
let answered = false;
let editingId = null;
let deletingId = null;
let dialogTrigger = null;
let feedbackTimer;

function refreshLibrary() {
  try {
    entries = parseLibrary(localStorage.getItem(storageKey));
    byId('storage-error').hidden = true;
  } catch {
    const notice = byId('storage-error');
    notice.textContent = '无法读取本地词库，请检查浏览器的站点存储设置。';
    notice.hidden = false;
  }
  render();
}

async function saveChange(change) {
  function commit() {
    let latest;
    try {
      latest = parseLibrary(localStorage.getItem(storageKey));
    } catch {
      throw new Error('无法读取本地词库。');
    }

    const result = change(latest);
    if (result.entries !== latest) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(result.entries));
      } catch {
        throw new Error('保存失败，请检查站点的存储权限和可用空间。');
      }
    }
    return result;
  }

  const result = navigator.locks
    ? await navigator.locks.request(storageKey, commit)
    : commit();
  entries = result.entries;
  byId('storage-error').hidden = true;
  return result;
}

function notify(message, error = false) {
  window.clearTimeout(feedbackTimer);
  const text = document.createElement('span');
  text.textContent = message;
  if (error) text.className = 'error';
  byId('feedback').replaceChildren(text);
  feedbackTimer = window.setTimeout(() => byId('feedback').replaceChildren(), 7500);
}

function showView(view) {
  if (activeView === view) return;
  activeView = view;
  for (const name of ['review', 'library']) {
    const active = view === name;
    byId(`${name}-view`).hidden = !active;
    if (active) byId(`${name}-tab`).setAttribute('aria-current', 'page');
    else byId(`${name}-tab`).removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  byId(`${view}-title`).focus({ preventScroll: true });
}

function setStatus(element, status) {
  element.dataset.status = status;
  element.textContent = statuses[status].label;
}

function selectCard(previousId = currentId) {
  currentId = pickEntry(entries, previousId)?.id ?? null;
  answered = false;
}

function renderReview() {
  let entry = entries.find(({ id }) => id === currentId);
  if (!entry) {
    selectCard();
    entry = entries.find(({ id }) => id === currentId);
  }

  byId('empty-review').hidden = Boolean(entry);
  byId('review-card').hidden = !entry;
  if (!entry) {
    byId('review-word').textContent = '';
    byId('definition').textContent = '';
    return;
  }

  setStatus(byId('review-kind'), entry.status);
  byId('review-kind').hidden = false;
  byId('review-word').textContent = entry.word;
  byId('reveal').hidden = !answered;
  byId('definition').textContent = answered ? entry.definition : '';
  answerActions.hidden = answered;
  byId('next-actions').hidden = !answered;
}

function makeRowButton(action, label, entry) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = action === 'delete' ? 'button text-button remove' : 'button text-button';
  button.dataset.action = action;
  button.dataset.id = entry.id;
  button.textContent = label;
  button.setAttribute('aria-label', `${label} ${entry.word}`);
  return button;
}

function makeWordRow(entry) {
  const row = document.createElement('li');
  row.className = 'word-row';
  const content = document.createElement('div');
  content.className = 'word-content';
  const heading = document.createElement('div');
  heading.className = 'word-row-heading';
  const name = document.createElement('h2');
  name.textContent = entry.word;
  const badge = document.createElement('span');
  badge.className = 'status-pill';
  setStatus(badge, entry.status);
  heading.append(name, badge);
  const definition = document.createElement('p');
  definition.textContent = entry.definition;
  content.append(heading, definition);

  const actions = document.createElement('div');
  actions.className = 'word-actions';
  actions.append(makeRowButton('edit', '修改', entry), makeRowButton('delete', '删除', entry));
  row.append(content, actions);
  return row;
}

function renderLibrary() {
  const query = librarySearch.value.trim();
  const matches = searchEntries(entries, query);
  byId('library-count').textContent = query
    ? `匹配 ${matches.length} / ${entries.length} 个词条`
    : `${entries.length} 个词条`;
  byId('empty-library').hidden = entries.length > 0;
  byId('no-search-results').hidden = entries.length === 0 || matches.length > 0;
  wordList.hidden = matches.length === 0;
  const rows = document.createDocumentFragment();
  for (const entry of matches.slice().reverse()) rows.append(makeWordRow(entry));
  wordList.replaceChildren(rows);
}

function render() {
  const counts = { new: 0, forgotten: 0, remembered: 0 };
  for (const entry of entries) counts[entry.status]++;
  for (const [status, count] of Object.entries(counts)) byId(`${status}-count`).textContent = count;

  byId('review-count').textContent = `${entries.length} 个词条`;
  renderLibrary();
  renderReview();
}

async function answer(status) {
  if (!currentId || answered || answerButtons.some((button) => button.disabled)) return;
  const id = currentId;
  for (const button of answerButtons) button.disabled = true;
  try {
    await saveChange((latest) => {
      if (!latest.some((entry) => entry.id === id)) throw new Error('这个词条已被删除。');
      return { entries: latest.map((entry) => entry.id === id ? { ...entry, status } : entry) };
    });
    answered = currentId === id;
    render();
    if (answered && activeView === 'review') byId('next').focus({ preventScroll: true });
  } catch (error) {
    refreshLibrary();
    notify(error.message, true);
  } finally {
    for (const button of answerButtons) button.disabled = false;
  }
}

function openEditor(trigger, entry) {
  dialogTrigger = trigger;
  editingId = entry?.id ?? null;
  byId('editor-title').textContent = entry ? '修改单词' : '添加单词';
  byId('word-input').value = entry?.word ?? '';
  byId('definition-input').value = entry?.definition ?? '';
  byId('entry-error').hidden = true;
  editor.showModal();
}

async function saveEntry(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  const id = editingId;
  const errorMessage = byId('entry-error');
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    const text = entryText(byId('word-input').value, byId('definition-input').value);
    await saveChange((latest) => {
      if (id && !latest.some((entry) => entry.id === id)) throw new Error('这个词条已被删除。');
      if (latest.some((entry) => entry.id !== id && entryKey(entry) === entryKey(text))) {
        throw new Error('这个单词和释义已经在词库里。');
      }
      const updated = id
        ? latest.map((entry) => entry.id === id ? { ...entry, ...text } : entry)
        : [...latest, { ...text, id: crypto.randomUUID(), status: 'new' }];
      return { entries: updated };
    });
    render();
    editor.close();
    notify(id ? '词条已修改。' : '已添加到词库。');
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    submit.disabled = false;
  }
}

function openDeletion(trigger, entry) {
  dialogTrigger = trigger;
  deletingId = entry.id;
  byId('delete-word').textContent = entry.word;
  byId('delete-error').hidden = true;
  deletion.showModal();
}

async function deleteEntry(event) {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('[type="submit"]');
  if (submit.disabled) return;
  const id = deletingId;
  const errorMessage = byId('delete-error');
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    await saveChange((latest) => ({ entries: latest.filter((entry) => entry.id !== id) }));
    render();
    deletion.close();
    notify('词条已删除。');
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    submit.disabled = false;
  }
}

async function importFile() {
  const file = importInput.files[0];
  importInput.value = '';
  if (!file) return;
  try {
    const imported = parseImport(await file.text());
    const { added, skipped } = await saveChange((latest) => {
      const merged = mergeEntries(latest, imported);
      if (!merged.added) merged.entries = latest;
      return merged;
    });
    render();
    notify(`导入完成，新增 ${added} 条，跳过 ${skipped} 条。`);
  } catch (error) {
    notify(error.message, true);
  }
}

function downloadBackup() {
  try {
    const latest = parseLibrary(localStorage.getItem(storageKey));
    const blob = new Blob([exportLibrary(latest)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const date = new Intl.DateTimeFormat('sv-SE').format(new Date());
    link.href = url;
    link.download = `ivocab-${date}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch {
    notify('无法导出词库，请检查站点的存储权限。', true);
  }
}

byId('review-tab').addEventListener('click', () => showView('review'));
byId('library-tab').addEventListener('click', () => showView('library'));
librarySearch.addEventListener('input', renderLibrary);
for (const button of answerButtons) button.addEventListener('click', () => answer(button.id));
byId('next').addEventListener('click', () => {
  selectCard();
  renderReview();
  byId('review-word').focus({ preventScroll: true });
});
for (const button of document.querySelectorAll('[data-add]')) {
  button.addEventListener('click', () => openEditor(button));
}
for (const button of document.querySelectorAll('[data-import]')) {
  button.addEventListener('click', () => importInput.click());
}
for (const dialog of [editor, deletion]) {
  const submit = dialog.querySelector('[type="submit"]');
  const cancel = dialog.querySelector('[data-close]');
  cancel.addEventListener('click', () => {
    if (!submit.disabled) dialog.close();
  });
  dialog.addEventListener('cancel', (event) => {
    if (submit.disabled) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (dialogTrigger?.isConnected && dialogTrigger.getClientRects().length) dialogTrigger.focus();
    else byId(`${activeView}-title`).focus({ preventScroll: true });
    dialogTrigger = null;
  });
}
wordList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const entry = entries.find(({ id }) => id === button.dataset.id);
  if (!entry) return;
  if (button.dataset.action === 'edit') openEditor(button, entry);
  else openDeletion(button, entry);
});
byId('entry-form').addEventListener('submit', saveEntry);
byId('delete-form').addEventListener('submit', deleteEntry);
byId('export').addEventListener('click', downloadBackup);
importInput.addEventListener('change', importFile);
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) refreshLibrary();
});

refreshLibrary();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch((error) => {
    console.error('无法启用离线使用。', error);
  });
}
