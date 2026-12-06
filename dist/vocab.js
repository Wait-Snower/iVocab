export const statuses = {
  new: { label: '新词', weight: 55 },
  forgotten: { label: '上次忘记', weight: 35 },
  remembered: { label: '上次记得', weight: 10 },
};

export function entryText(word, definition) {
  if (typeof word !== 'string' || typeof definition !== 'string' || !word.trim() || !definition.trim()) {
    throw new Error('单词和释义都不能为空。');
  }
  return { word: word.trim(), definition: definition.trim() };
}

function isStatus(status) {
  return typeof status === 'string' && Object.hasOwn(statuses, status);
}

export function entryKey({ word, definition }) {
  return JSON.stringify([word, definition]);
}

export function searchEntries(entries, query) {
  const term = query.trim().toLowerCase();
  if (!term) return entries;

  return entries.filter(({ word, definition }) =>
    word.toLowerCase().includes(term) || definition.toLowerCase().includes(term),
  );
}

export function pickEntry(entries, previousId, random = Math.random) {
  const alternatives = entries.filter(({ id }) => id !== previousId);
  const candidates = alternatives.length ? alternatives : entries;
  const groups = Object.entries(statuses).map(([status, { weight }]) => ({
    weight,
    entries: candidates.filter((entry) => entry.status === status),
  })).filter((group) => group.entries.length);

  let draw = random() * groups.reduce((total, group) => total + group.weight, 0);
  for (const group of groups) {
    if (draw < group.weight) {
      return group.entries[Math.floor(random() * group.entries.length)];
    }
    draw -= group.weight;
  }
  return null;
}

export function parseLibrary(raw) {
  if (raw === null) return [];

  const entries = JSON.parse(raw);
  if (!Array.isArray(entries)) throw new Error('本地词库格式有误。');

  const ids = new Set();
  return entries.map((entry) => {
    if (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id) || !isStatus(entry.status)) {
      throw new Error('本地词库格式有误。');
    }
    ids.add(entry.id);
    return { id: entry.id, ...entryText(entry.word, entry.definition), status: entry.status };
  });
}

export function exportLibrary(entries) {
  return JSON.stringify({
    version: 1,
    entries: entries.map(({ word, definition, status }) => ({ word, definition, status })),
  }, null, 2);
}

export function parseImport(raw) {
  let backup;
  try {
    backup = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取这个 JSON 文件。');
  }
  if (backup?.version !== 1 || !Array.isArray(backup.entries)) {
    throw new Error('文件格式不正确，请选择 iVocab 导出的 JSON 词库。');
  }

  return backup.entries.map((entry, index) => {
    try {
      const { word, definition } = entryText(entry?.word, entry?.definition);
      const status = entry.status === undefined ? 'new' : entry.status;
      if (!isStatus(status)) throw new Error('无效状态');
      return { word, definition, status };
    } catch {
      throw new Error(`备份中的第 ${index + 1} 个词条有误。`);
    }
  });
}

export function mergeEntries(existing, imported, makeId = () => crypto.randomUUID()) {
  const entries = [...existing];
  const known = new Set(entries.map(entryKey));
  for (const entry of imported) {
    const key = entryKey(entry);
    if (known.has(key)) continue;
    known.add(key);
    entries.push({ ...entry, id: makeId() });
  }
  const added = entries.length - existing.length;
  return { entries, added, skipped: imported.length - added };
}
