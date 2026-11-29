// Shared app state, a tiny event bus, undo/redo history and save scheduling.
import { store, prefs } from './store.js';

export const INK_COLORS = [
  { name: 'Ink', c: '#1b1f2a' },
  { name: 'Navy', c: '#24408e' },
  { name: 'Burgundy', c: '#8e2438' },
  { name: 'Forest', c: '#2f6b48' },
  { name: 'Gold', c: '#b8862f' },
  { name: 'Violet', c: '#5b3fa8' },
];
export const MARKER_COLORS = [
  { name: 'Yellow', c: '#ffd84d' },
  { name: 'Green', c: '#8fe3a0' },
  { name: 'Blue', c: '#8cc8ff' },
  { name: 'Pink', c: '#ff9ecb' },
  { name: 'Orange', c: '#ffb36b' },
];
export const HL_COLORS = MARKER_COLORS;

export const S = {
  doc: null,          // { id, name, numPages, ...meta }
  viewer: null,
  annots: { ink: {}, highlights: [] },
  tool: 'read',
  opts: prefs.get('tools', {
    pen: { color: '#1b1f2a', size: 1 },
    hl: { color: '#ffd84d', size: 1 },
    shape: { color: '#24408e', size: 1, kind: 'rect' },
    text: { color: '#1b1f2a', size: 1, font: 'hand' },
  }),
};

export function saveToolPrefs() { prefs.set('tools', S.opts); }

const listeners = {};
export function on(ev, fn) { (listeners[ev] ||= []).push(fn); }
export function emit(ev, ...args) { (listeners[ev] || []).forEach(fn => fn(...args)); }

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);

// ---------- history ----------
let undoStack = [];
let redoStack = [];

export function commit(action) {
  action.redo();
  undoStack.push(action);
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
  changed();
}
export function undo() {
  const a = undoStack.pop();
  if (!a) return false;
  a.undo();
  redoStack.push(a);
  changed();
  return true;
}
export function redo() {
  const a = redoStack.pop();
  if (!a) return false;
  a.redo();
  undoStack.push(a);
  changed();
  return true;
}
export function resetHistory() {
  undoStack = []; redoStack = [];
  emit('history', 0, 0);
}
function changed() {
  emit('history', undoStack.length, redoStack.length);
  scheduleSave();
}

// ---------- persistence ----------
let saveTimer;
export function scheduleSave() {
  clearTimeout(saveTimer);
  const doc = S.doc;
  saveTimer = setTimeout(() => {
    if (doc && S.doc === doc) store.putAnnots(doc.id, S.annots).catch(console.error);
  }, 350);
}
export function flushSave() {
  clearTimeout(saveTimer);
  if (S.doc) return store.putAnnots(S.doc.id, S.annots).catch(console.error);
}

// ---------- ink item helpers (used by ink + eraser + undo) ----------
export function pageItems(page) { return (S.annots.ink[page] ||= []); }

export function addItems(entries) {
  // entries: [{ page, item }]
  commit({
    redo() { entries.forEach(({ page, item }) => pageItems(page).push(item)); pagesChanged(entries); },
    undo() { entries.forEach(({ page, item }) => removeById(page, item.id)); pagesChanged(entries); },
  });
}
export function removeItems(entries) {
  const withIndex = entries.map(e => ({ ...e, idx: pageItems(e.page).findIndex(i => i.id === e.item.id) }));
  commit({
    redo() { withIndex.forEach(({ page, item }) => removeById(page, item.id)); pagesChanged(entries); },
    undo() {
      [...withIndex].sort((a, b) => a.idx - b.idx).forEach(({ page, item, idx }) => {
        const arr = pageItems(page);
        arr.splice(Math.min(Math.max(idx, 0), arr.length), 0, item);
      });
      pagesChanged(entries);
    },
  });
}
export function updateItem(page, id, before, after) {
  commit({
    redo() { Object.assign(findItem(page, id) || {}, after); emit('ink', page); },
    undo() { Object.assign(findItem(page, id) || {}, before); emit('ink', page); },
  });
}
function findItem(page, id) { return pageItems(page).find(i => i.id === id); }
function removeById(page, id) {
  const arr = pageItems(page);
  const i = arr.findIndex(x => x.id === id);
  if (i >= 0) arr.splice(i, 1);
}
function pagesChanged(entries) {
  [...new Set(entries.map(e => e.page))].forEach(p => emit('ink', p));
}
