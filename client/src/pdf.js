// PDF report (spec 13.7) and the build plan PDF (spec 14). Charts are copied from the screen as vectors.
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import 'svg2pdf.js';
import { indexCatalog, priceOf, PROJECT_DEFAULTS, GROUP_DEFAULTS, ROLE_DEFAULTS } from '../../engine/src/index.js';
import { num } from './format.js';

const NOTE = 'Estimate, not a quote. Verify with a one-store pilot.';
// the built-in PDF font has no characters outside Latin-1
const plain = (s) => String(s ?? '').replaceAll('—', '-').replaceAll('–', '-').replaceAll('…', '...').replaceAll('×', 'x').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\xFF\n]/g, '?');
const rs = (n) => (n === null || n === undefined ? '-' : `Rs ${num(n)}`);
const usd = (n, fx) => (n === null || n === undefined ? '-' : `USD ${num(n / fx, 0)}`);

function writer(orientation = 'landscape') {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  let y = 15;
  const room = (h) => { if (y + h > height - 14) { doc.addPage(); y = 15; } };
  return {
    doc,
    heading(text, size = 13) {
      room(14);
      doc.setFont('helvetica', 'bold').setFontSize(size).text(plain(text), 12, y + 3);
      y += size / 2 + 4;
    },
    text(text) {
      doc.setFont('helvetica', 'normal').setFontSize(9);
      for (const line of doc.splitTextToSize(plain(text), width - 24)) { room(5); doc.text(line, 12, y + 2); y += 4.2; }
      y += 1;
    },
    table(head, body) {
      room(16);
      autoTable(doc, { startY: y, head: [head.map(plain)], body: body.map((r) => r.map(plain)), styles: { fontSize: 7.5, cellPadding: 1.2 }, headStyles: { fillColor: [31, 56, 100] }, margin: { left: 12, right: 12, bottom: 14 } });
      y = doc.lastAutoTable.finalY + 5;
    },
    async svg(element) {
      if (!element) return;
      const box = element.viewBox.baseVal;
      let w = width - 24;
      let h = (box.height / box.width) * w;
      const most = height - 44;
      if (h > most) { w *= most / h; h = most; }
      room(h + 2);
      await doc.svg(element, { x: 12, y, width: w, height: h });
      y += h + 4;
    },
    need: room,
    page() { doc.addPage(); y = 15; },
    finish(name) {
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal').setFontSize(7.5).text(`${NOTE}   Page ${i} of ${pages}`, 12, height - 6);
      }
      doc.save(name);
    },
  };
}

const flat = (v, path, out) => {
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) out.push([path, v.join(', ')]);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flat(x, path ? `${path}.${k}` : k, out);
  else out.push([path, v === null || v === undefined || v === '' ? 'not typed' : String(v)]);
  return out;
};

export async function reportPdf({ project, result, savings, catalog, by, raw, chats = [] }) {
  const w = writer();
  const input = result.input;
  const fx = result.fx.value;
  const chart = (code) => document.querySelector(`#pdf-charts [data-chart="${code}"] svg`);
  const data = (title, head, body) => { w.need(34); w.heading(title, 10); w.table(head, body); };

  w.heading('AI Vision Compute Cost Calculator: report', 16);
  w.table(['Project', 'Client', 'Made by', 'Calculation date', 'Prices as of', 'Exchange rate and its date', 'Analysis period', 'Version'], [[input.projectName, input.client, by, input.date, result.dataAsOf, `1 USD = Rs ${fx} (${result.fx.date})`, `${input.months} months`, project.lastVersion ? `last saved ${project.lastVersion}` : 'not saved']]);
  w.text('Estimates for year 2 and year 3 can change, because prices, exchange rate, salaries and electricity change over time.');

  w.heading('Ranking (expected cost, lowest first)');
  w.table(['#', 'Option', '1 year', '2 years', '3 years', '3 years best', '3 years worst', '3 years USD', 'Confidence'], result.ranked.map((o) => [o.rank, o.name, rs(o.years['1'].expected), rs(o.years['2'].expected), rs(o.years['3'].expected), rs(o.years['3'].best), rs(o.years['3'].worst), usd(o.years['3'].expected, fx), o.confidence]));
  for (const o of result.needsInput) w.text(`Needs input - ${o.name}: ${o.missing.join(', ')}`);
  for (const o of result.notPossible) w.text(`Not possible - ${o.name}: ${o.reasons.map((r) => r.text).join(' ')}`);
  await w.svg(chart('G-01'));
  await w.svg(chart('G-02'));
  data('Data: cost by line, 3 years', ['Option', 'Line', 'Tag', 'Expected', 'Best', 'Worst'], result.ranked.flatMap((o) => o.lines.map((l) => [o.name, l.label, l.tag, rs(l.amounts['3']), rs(l.best['3']), rs(l.worst['3'])])));
  await w.svg(chart('G-03'));
  const marks = [...new Set([11, 23, 35, input.months - 1])].filter((i) => i < input.months);
  data('Data: cost over time, expected', ['Month', ...result.ranked.map((o) => o.name)], marks.map((i) => [i + 1, ...result.ranked.map((o) => rs(o.cumulative[i]))]));

  for (const o of result.ranked) {
    w.page();
    w.heading(o.name);
    await w.svg(document.getElementById(`pdf-diagram-${o.option}`));
    const s = o.sizing;
    const sizing = s.instances !== undefined ? [['Cloud instances', s.instances], ['At peak', s.peakInstances], ['Busy at peak', `${Math.round(s.busy * 100)}%`]]
      : s.groups ? [['Device', s.device], ['Devices', s.devices], ...s.groups.map((g) => [g.name, `${g.perStoreNormal} normal / ${g.perStorePeak} peak per store, ${Math.round(g.busy * 100)}% busy`])]
        : s.gpus !== undefined ? [['GPUs', s.gpus], ['Servers', s.servers]] : [['Units', s.devices]];
    w.table(['Sizing', 'Value'], sizing);
    w.table(['Cost line', 'Tag', '1 year', '2 years', '3 years'], o.lines.map((l) => [l.label, l.tag, rs(l.amounts['1']), rs(l.amounts['2']), rs(l.amounts['3'])]));
    w.heading('Warnings', 10);
    if (!o.warnings.length) w.text('None.');
    for (const x of o.warnings) w.text(`${x.code} ${x.severity}: ${x.title}. ${x.text}${x.details.length ? ` (${x.details.join('; ')})` : ''}`);
    const save = savings.find((x) => x.option === o.option);
    if (save) {
      w.heading('Savings', 10);
      for (const [title, plan] of [['Low-risk plan', save.lowRisk], ['Cheapest plan', save.cheapest]]) {
        w.text(plan ? `${title}: ${rs(plan.total)}, saves ${rs(plan.saving)}. ${plan.levers.map((l) => `${l.name} (${l.value}): ${l.tradeOff}`).join(' ')}` : `${title}: none.`);
      }
      if (save.singles.length) w.table(['Change on its own', 'To', 'Total', 'Saves', 'Risk'], save.singles.map((x) => [`${x.id} ${x.name}`, x.value, rs(x.total), rs(x.saving), x.risk]));
      if (save.blocked.length) w.text(`Blocked: ${save.blocked.map((x) => `${x.name}: ${x.reason}`).join('; ')}`);
      w.text(save.note);
    }
  }

  w.page();
  w.heading('Video quality');
  await w.svg(chart('G-05'));
  w.table(['Role', 'Use case', 'Pixels per metre', 'Minimum', 'Verdict'], result.quality.flatMap((q) => q.uses.map((u) => [`${q.group} / ${q.role}${q.assumedWidth ? ' (width assumed)' : ''}`, u.name, num(u.pxPerM, 1), u.min, u.verdict])));

  w.heading('Every input');
  w.text('“user” was typed or chosen for this project. “default” is the starting value of the calculator. “not typed” values use the assumptions listed below.');
  const typed = new Map(flat(raw || {}, '', []));
  const start = new Map(flat({ ...PROJECT_DEFAULTS, staff: { storesPerTechnician: 20, cloudEngineerCount: 0.5 }, groups: (raw?.groups || []).map(() => ({ ...GROUP_DEFAULTS, roles: [] })) }, '', []));
  const roleStart = new Map(Object.entries(ROLE_DEFAULTS).map(([k, x]) => [k, Array.isArray(x) ? x.join(', ') : String(x ?? 'not typed')]));
  const markFor = (path, value) => {
    if (value === 'not typed') return '-';
    const role = /^groups\.\d+\.roles\.\d+\.(.+)$/.exec(path)?.[1];
    const fallback = role ? roleStart.get(role) : start.get(path);
    return !typed.has(path) || fallback === value ? 'default' : 'user';
  };
  w.table(['Input', 'Value', 'Set by'], flat(input, '', []).map(([path, value]) => [path, value, markFor(path, value)]));

  const cat = indexCatalog(catalog);
  w.heading('Assumptions and catalog values used (tags A, D, L)');
  const assumed = [
    ...catalog.assumptions.map((a) => [a.label || a.id, typeof a.value === 'object' ? JSON.stringify(a.value) : String(a.value), a.tag || 'A', a.source || '']),
    ...catalog.prices.map((x) => priceOf(cat, input, x.id)).filter((x) => x && ['A', 'D', 'L'].includes(x.tag)).map((x) => [x.item, `${x.value} ${x.currency || ''}`, x.tag, `${x.source || ''} ${x.date || ''}`]),
    ...catalog.benchmarks.filter((b) => ['A', 'D'].includes(b.tag)).map((b) => [`${b.step} ${b.model || ''} on ${b.device}`, `${b.ms} ms`, b.tag, `${b.source || ''} ${b.date || ''}`]),
  ];
  w.table(['What', 'Value', 'Tag', 'Source'], assumed);
  if (chats.length) {
    w.heading('Appendix: assistant questions and answers');
    for (const c of chats) { w.text(`Q (${c.at.slice(0, 10)}): ${c.question}`); w.text(`A: ${c.answer}`); }
  }
  w.text(NOTE);
  w.finish(`${input.projectName} report.pdf`);
}

export function planPdf(plan, project) {
  const c = plan.content;
  const w = writer();
  w.heading(`Build plan: ${plan.name}`, 16);
  w.table(['Project', 'Option', 'Plan date', 'Exchange rate'], [[project.name, c.optionName, plan.createdAt.slice(0, 10), `1 USD = Rs ${c.fx}`]]);
  w.heading('1. Summary');
  w.text(`3 years expected ${rs(c.summary.years['3'].expected)} (${usd(c.summary.years['3'].expected, c.fx)}), best ${rs(c.summary.years['3'].best)}, worst ${rs(c.summary.years['3'].worst)}. ${c.summary.confidence} confidence.`);
  c.summary.warnings.forEach((x) => w.text(`- ${x}`));
  w.heading('2. Bill of materials');
  w.table(['#', 'Item', 'Qty', 'Unit price', 'Total', 'Tag, date', 'Why this quantity', 'Flags'], c.bom.map((b) => [b.line, b.item, b.qty, rs(b.unitPrice), rs(b.total), `${b.tag}, ${b.date}`, b.derivation, b.flags.join(', ')]));
  w.heading('3. Why this option');
  w.text(`${c.why.chosen} ${c.why.device}`);
  w.table(['Alternative', 'Extra over 3 years', 'Speed', 'Risk'], c.why.alternatives.map((a) => [a.name, rs(a.difference), a.speed, a.risk]));
  w.heading('4. Configuration sheet');
  w.table(['Setting', 'Value'], c.configuration.settings);
  if (c.configuration.roles.length) w.table(Object.keys(c.configuration.roles[0]), c.configuration.roles.map((r) => Object.values(r).map((v) => (Array.isArray(v) ? v.join(', ') : String(v)))));
  w.heading('5. Pilot plan');
  c.pilot.forEach((x, i) => w.text(`${i + 1}. ${x}`));
  w.heading('6. Deployment checklist');
  c.checklist.forEach((x) => w.text(`[ ] ${x}`));
  w.finish(`${project.name} ${plan.name}.pdf`);
}
