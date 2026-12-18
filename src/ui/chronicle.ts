import { chronicle, chronicleText, KINDS, type ChronicleFilter } from '../sim/chronicle';
import { yearOf, type SimEvent, type SimState } from '../sim/state';
import { h, toast } from './dom';

/**
 * The chronicle window (REDESIGN.md, "The county economy", stage 5): the world's events as annals,
 * year by year, filtered by realm, by a county or a name it was opened for, by kind, by words and by
 * years, or only the major ones; and copied out or saved as text for writing and campaigns.
 */

export interface ChronicleFocus {
  /** What it was opened for ("the county of Ford", "Ford", "Baron Aldo"), and the filter that picks it out. */
  label: string;
  filter: ChronicleFilter;
  /** Lines of prose to head the chronicle with (a story). */
  intro?: string[];
}

export interface ChronicleDeps {
  sim(): SimState | null;
  /** The realms to choose from. */
  realms(): { id: number; name: string }[];
  /** Show a place on the map. */
  goto?(x: number, y: number): void;
}

/** Most events shown at once (the newest); the rest are in the copy and the saved file. */
const SHOW = 1500;

export function openChronicle(d: ChronicleDeps, focus?: ChronicleFocus): void {
  document.querySelector('dialog.chronicle-dialog')?.remove();
  const sim = d.sim();
  if (!sim) return;
  let held: ChronicleFocus | undefined = focus;
  const kinds = new Set<string>();
  const realmSel = h('select', { 'aria-label': 'Realm' }, h('option', { value: '' }, 'All realms'), ...d.realms().map((r) => h('option', { value: String(r.id) }, r.name))) as HTMLSelectElement;
  const words = h('input', { type: 'text', placeholder: 'Words…', 'aria-label': 'Words to look for', class: 'chron-words' }) as HTMLInputElement;
  const from = h('input', { type: 'number', min: '1', placeholder: 'From year', 'aria-label': 'From year', class: 'chron-year' }) as HTMLInputElement;
  const to = h('input', { type: 'number', min: '1', placeholder: 'To year', 'aria-label': 'To year', class: 'chron-year' }) as HTMLInputElement;
  const major = h('input', { type: 'checkbox' }) as HTMLInputElement;
  const chips = h('div', { class: 'chron-kinds' });
  const focusRow = h('div', { class: 'chron-focus small' });
  const list = h('div', { class: 'chron-list' });
  const count = h('span', { class: 'muted small' });

  const filter = (): ChronicleFilter => {
    const f: ChronicleFilter = { ...(held?.filter ?? {}) };
    if (realmSel.value) f.clan = Number(realmSel.value);
    if (kinds.size) f.kinds = [...kinds];
    if (words.value.trim()) f.text = words.value.trim();
    if (from.value) f.from = Number(from.value);
    if (to.value) f.to = Number(to.value);
    if (major.checked) f.major = true;
    return f;
  };
  const title = () => `The chronicle${held ? ` of ${held.label}` : ''}${realmSel.value ? ` (${realmSel.selectedOptions[0]?.textContent ?? ''})` : ''}`;
  const events = (): SimEvent[] => chronicle(d.sim() ?? sim, filter());

  const render = () => {
    focusRow.replaceChildren(
      ...(held
        ? [
            h('span', {}, `Only ${held.label}`),
            h('button', { type: 'button', class: 'ghost small', onclick: () => { held = undefined; render(); } }, 'Show all'),
          ]
        : []),
    );
    if (held?.intro?.length) focusRow.append(...held.intro.map((p) => h('p', { class: 'chron-intro' }, p)));
    chips.replaceChildren(
      ...KINDS.map((k) =>
        h('button', { type: 'button', class: `chip small${kinds.has(k.id) ? ' on' : ''}`, 'aria-pressed': kinds.has(k.id) ? 'true' : 'false', onclick: () => { if (kinds.has(k.id)) kinds.delete(k.id); else kinds.add(k.id); render(); } }, k.label),
      ),
    );
    const ev = events();
    const shown = ev.slice(-SHOW).reverse();
    count.textContent = `${ev.length.toLocaleString()} event${ev.length === 1 ? '' : 's'}${ev.length > SHOW ? ` (the newest ${SHOW.toLocaleString()} shown; all are in the copy)` : ''}`;
    const out: HTMLElement[] = [];
    let year = -1;
    let ul: HTMLElement | null = null;
    for (const e of shown) {
      const y = yearOf(e.day);
      if (y !== year) {
        year = y;
        out.push(h('div', { class: 'chron-year-head' }, `Year ${y}`));
        ul = h('ul', { class: 'chron-events' });
        out.push(ul);
      }
      ul!.append(
        h('li', { class: `${e.major ? 'major' : ''}${e.x !== undefined && d.goto ? ' clickable' : ''}`, title: e.x !== undefined && d.goto ? 'Show it on the map' : '', onclick: () => { if (e.x !== undefined && e.y !== undefined) d.goto?.(e.x, e.y); } },
          h('span', { class: 'chron-kind' }, KINDS.find((k) => k.id === e.kind)?.label ?? ''),
          e.text,
        ),
      );
    }
    list.replaceChildren(...(out.length ? out : [h('p', { class: 'muted' }, 'Nothing is recorded that fits.')]));
  };
  const text = () => chronicleText(events(), title(), held?.intro ?? []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      toast('The chronicle is copied as text.');
    } catch {
      toast('The browser would not copy it; use Save as a file instead.');
    }
  };
  const save = () => {
    const a = h('a', { href: URL.createObjectURL(new Blob([text()], { type: 'text/markdown' })), download: `${title().replace(/[^A-Za-z0-9 ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'chronicle'}.md` }) as HTMLAnchorElement;
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  };
  for (const el of [realmSel, from, to, major]) el.addEventListener('change', render);
  words.addEventListener('input', render);

  const dialog = h('dialog', { class: 'dialog chronicle-dialog', 'aria-label': 'Chronicle' },
    h('div', { class: 'chron-head' },
      h('strong', {}, 'Chronicle'),
      realmSel,
      words,
      from,
      to,
      h('label', { class: 'small' }, major, ' Major only'),
      h('button', { type: 'button', class: 'ghost small', onclick: () => void copy() }, 'Copy as text'),
      h('button', { type: 'button', class: 'ghost small', onclick: save }, 'Save as a file'),
      h('button', { type: 'button', class: 'ghost small', onclick: () => dialog.remove() }, 'Close'),
    ),
    chips,
    focusRow,
    count,
    list,
  ) as HTMLDialogElement;
  document.body.append(dialog);
  render();
  dialog.show();
}
