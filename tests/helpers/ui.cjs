'use strict';
/* Obsidian's windows and rows, as much as the setup and the settings need: elements that
   remember what was put in them, and can be read and pressed. */
class El {
  constructor(tag, o = {}) { this.tag = tag; this.cls = o.cls || ''; this.own = o.text || ''; this.kids = []; this.on = {}; this.attr = { ...(o.attr || {}) }; this.style = {}; }
  empty() { this.kids = []; this.own = ''; }
  setText(t) { this.kids = []; this.own = String(t); }
  appendText(t) { this.kids.push(new El('#', { text: t })); }
  addClass(c) { this.cls += ' ' + c; }
  createEl(tag, o) { const e = new El(tag, o); this.kids.push(e); return e; }
  createDiv(o) { return this.createEl('div', o); }
  createSpan(o) { return this.createEl('span', o); }
  prepend(k) { this.kids = [k, ...this.kids.filter((x) => x !== k)]; }
  addEventListener(n, f) { (this.on[n] = this.on[n] || []).push(f); }
  setAttribute(k, v) { this.attr[k] = String(v); }
  getAttribute(k) { return k in this.attr ? this.attr[k] : null; }
  removeAttribute(k) { delete this.attr[k]; }
  querySelector() { return null; }
  focus() {}
  remove() {}
  get clientHeight() { return 700; }
  get all() { return [this, ...this.kids.flatMap((k) => k.all)]; }
  get text() { return [this.own, ...this.kids.map((k) => k.text)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(); }
  // What a reader sees without opening anything: the inside of a closed <details> is not.
  get seen() { return [this.own, ...(this.tag === 'details' && !this.open ? this.kids.filter((k) => k.tag === 'summary') : this.kids).map((k) => k.seen)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(); }
  find(re, tag) { return this.all.filter((e) => (!tag || e.tag === tag) && re.test(e.text)).pop() || null; }
  button(re) { return this.all.find((e) => e.tag === 'button' && re.test(e.text)) || null; }
  async click() { if (this.disabled) return; for (const f of this.on.click || []) await f({ target: this, preventDefault() {} }); }
  async set(v) { if (typeof v === 'boolean') this.checked = v; else this.value = v; for (const f of [...(this.on.change || []), ...(this.on.input || [])]) await f({ target: this }); }
}
class Setting {
  constructor(parent) { this.settingEl = parent && parent.createDiv ? parent.createDiv({ cls: 'setting-item' }) : new El('div'); this.infoEl = this.settingEl.createDiv(); this.nameEl = this.infoEl.createDiv(); this.descEl = this.infoEl.createDiv(); this.controlEl = this.settingEl.createDiv(); }
  setName(n) { this.nameEl.setText(n); return this; }
  setDesc(d) { this.descEl.setText(d); return this; }
  setHeading() { this.heading = true; this.settingEl.addClass('setting-item-heading'); return this; }
  setClass(c) { this.settingEl.addClass(c); return this; }
  addButton(f) {
    const e = this.controlEl.createEl('button'), b = { buttonEl: e };
    Object.assign(b, { setButtonText: (t) => (e.setText(t), b), setTooltip: () => b, setCta: () => b, setWarning: () => b, setDisabled: (d) => (e.disabled = d, b), onClick: (g) => (e.addEventListener('click', g), b) });
    f(b); return this;
  }
  addToggle(f) {
    const e = this.controlEl.createEl('input'), c = {};
    Object.assign(c, { toggleEl: e, setValue: (v) => (e.checked = v, c), setDisabled: () => c, onChange: (g) => (e.addEventListener('change', () => g(e.checked)), c) });
    f(c); return this;
  }
  addText(f) {
    const e = this.controlEl.createEl('input'), c = {};
    Object.assign(c, { inputEl: e, setPlaceholder: () => c, setValue: (v) => (e.value = v, c), onChange: (g) => (e.addEventListener('input', () => g(e.value)), c) });
    f(c); return this;
  }
}
const windows = [];
class Modal {
  constructor(app) { this.app = app; this.modalEl = new El('div'); this.titleEl = new El('div'); this.contentEl = new El('div'); }
  open() { windows.push(this); if (this.onOpen) this.onOpen(); }
  close() { if (this.closed) return; this.closed = true; if (this.onClose) this.onClose(); }
}
class PluginSettingTab { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = new El('div'); } }
class ItemView { constructor(leaf) { this.leaf = leaf; this.containerEl = new El('div'); this.contentEl = new El('div'); } }
module.exports = { El, Setting, Modal, PluginSettingTab, ItemView, windows };
