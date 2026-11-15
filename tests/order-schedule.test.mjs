import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../order.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function harness(today = '2026-11-14') {
  const elements = new Map();
  const getElement = id => {
    if (!elements.has(id)) elements.set(id, {
      value: 'Isian uji', textContent: '', className: '',
      classList: {add() {}, remove() {}, toggle() {}}, addEventListener() {}
    });
    return elements.get(id);
  };
  let ready, config;
  const picker = {
    selectedDates: [],
    formatDate: d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,
    clear() { this.selectedDates = []; getElement('fTanggal').value = ''; }
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [today + 'T10:00:00'])); }
  }
  const context = vm.createContext({
    Date: Clock,
    localStorage: {getItem: () => null, removeItem() {}},
    document: {getElementById: getElement, addEventListener: (name, fn) => { ready = fn; }},
    window: {addEventListener() {}}, setTimeout() {},
    flatpickr: (selector, options) => { config = options; return picker; }
  });
  vm.runInContext(script, context);
  // Keep initialization local: no catalog rendering or network requests.
  vm.runInContext('renderServices = () => {}; loadServiceImages = () => {}; renderCart = () => {};', context);
  ready();
  return {context, config, picker, getElement, run: code => vm.runInContext(code, context)};
}

test('Saturday defaults to Monday; ordinary days still default to tomorrow', () => {
  assert.equal(harness().getElement('fTanggal').value, '2026-11-16');
  assert.equal(harness('2026-11-15').getElement('fTanggal').value, '2026-11-16');
  assert.equal(harness('2026-11-17').getElement('fTanggal').value, '2026-11-18');
});

test('Sundays stay disabled even when availability marks them available', () => {
  const h = harness();
  h.run("availabilityCache['2026-11'] = [{schedule_date:'2026-11-22', available:true}]");
  assert.equal(h.config.disable[0](new Date('2026-11-22T00:00:00')), true);
  assert.equal(h.config.disable[0](new Date('2026-11-23T00:00:00')), false);
  h.run("unavailableDates.push('2026-11-23')");
  assert.equal(h.config.disable[0](new Date('2026-11-23T00:00:00')), true);
  assert.equal(h.config.disableMobile, true);
});

test('Sunday selection is cleared and submission rejects a forced Sunday', () => {
  const h = harness();
  h.picker.selectedDates = [new Date('2026-11-22T00:00:00')];
  assert.equal(h.run('validate()'), false);
  assert.match(h.getElement('toast').textContent, /Hari Minggu libur/);
  h.config.onChange(h.picker.selectedDates, '2026-11-22');
  assert.equal(h.picker.selectedDates.length, 0);
  assert.match(h.getElement('dateAvailHint').textContent, /Hari Minggu libur/);
  h.getElement('fTanggal').value = '2026-11-22';
  assert.equal(h.run('validate()'), false);
  h.getElement('fTanggal').value = '2026-11-18';
  assert.equal(h.run('validate()'), true);
});

test('morning UI, stored selection and WhatsApp draft use 09:00–12:00', () => {
  const h = harness();
  assert.equal(h.run('selectedTime'), 'Pagi (09:00 – 12:00)');
  assert.ok(html.includes("pickTime(this,'Pagi (09:00 – 12:00)')"));
  assert.ok(!html.includes('08:00'));
  const message = h.run(`buildWAMsg({orderId:'TEST', nama:'Uji', wa:'081234567890',
    alamat:'Alamat uji', area:'BSD', tanggal:'2026-11-18', waktu:selectedTime})`);
  assert.match(message, /Tanggal: \*Rabu, 18 November 2026\*/);
  assert.match(message, /Waktu: \*Pagi \(09:00 – 12:00\)\*/);
});
