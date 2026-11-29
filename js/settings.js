// Einstellungen: Einheit, Licht-Modus, Backup (Export/Import), dauerhafter Speicher, Zurücksetzen.
import * as store from './store.js';
import { esc, icon, openModal, toast } from './ui.js';

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function downloadBackup() {
  const blob = new Blob([store.exportJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `truecarry-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  store.update((s) => { s.lastBackup = Date.now(); });
  toast('Backup gespeichert', 'ok');
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen (z. B. Safari nach 7 Tagen). */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export function openSettings({ onChange }) {
  const s = store.get();
  const seg = (name, value, options) => `<div class="seg" role="radiogroup" aria-label="${name}">${options.map(([v, l]) => `<button type="button" class="seg-btn${v === value ? ' is-active' : ''}" data-set="${name}" data-value="${v ?? ''}" role="radio" aria-checked="${v === value}">${l}</button>`).join('')}</div>`;

  openModal({
    title: 'Einstellungen',
    body: `
      <div class="settings">
        <section>
          <h3>Distanz-Einheit</h3>
          ${seg('unit', s.unit, [['m', 'Meter'], ['yd', 'Yards']])}
          <p class="muted small">Gespeichert wird immer in Metern – du kannst jederzeit umschalten.</p>
        </section>
        <section>
          <h3>Licht-Modus</h3>
          ${seg('theme', s.theme, [[null, 'Automatisch'], ['daylight', 'Daylight Fairway'], ['indoor', 'Indoor Simulator']])}
        </section>
        <section>
          <h3>Daten-Backup</h3>
          <p class="muted small">Deine Daten liegen nur auf diesem Gerät. ${s.lastBackup ? `Letztes Backup: ${dateFmt.format(s.lastBackup)}.` : 'Noch kein Backup erstellt.'}</p>
          <div class="btn-row">
            <button type="button" class="btn btn-primary btn-sm" data-act="export">${icon('download', 16)} Backup herunterladen</button>
            <label class="btn btn-ghost btn-sm">${icon('upload', 16)} Backup einspielen<input type="file" accept=".json,application/json" class="sr-only" data-act="import"></label>
          </div>
        </section>
        <section>
          <h3>Speicher</h3>
          <p class="muted small" id="persist-status">Prüfe Speicherstatus …</p>
          <button type="button" class="btn btn-ghost btn-sm" data-act="persist" hidden>Dauerhaft speichern anfragen</button>
        </section>
        <section>
          <h3>Trainer-Bericht</h3>
          <p class="muted small">Bag, Lücken, Wedge-Matrix und Trainingsdaten der letzten 4 Wochen als druckbare Seite bzw. PDF.</p>
          <a class="btn btn-ghost btn-sm" href="#/report" data-close>Bericht öffnen</a>
        </section>
        <section>
          <h3>Zurücksetzen</h3>
          <button type="button" class="btn btn-link danger" data-act="reset">Alle Daten löschen und Beispiel-Bag laden</button>
        </section>
      </div>`,
    async onMount(modal, close) {
      const status = modal.querySelector('#persist-status');
      const persistBtn = modal.querySelector('[data-act="persist"]');
      const showPersist = async () => {
        if (!navigator.storage?.persisted) { status.textContent = 'Dein Browser unterstützt keinen dauerhaften Speicher – erstelle regelmäßig ein Backup.'; return; }
        const ok = await navigator.storage.persisted();
        status.textContent = ok ? 'Dauerhaft gespeichert – der Browser löscht deine Daten nicht automatisch.' : 'Der Browser darf deine Daten bei Platzmangel oder längerer Nichtnutzung löschen. Tipp: App zum Home-Bildschirm hinzufügen.';
        persistBtn.hidden = ok;
      };
      showPersist();

      modal.addEventListener('click', async (e) => {
        const set = e.target.closest('[data-set]');
        if (set) {
          const value = set.dataset.value || null;
          store.update((st) => { st[set.dataset.set] = value; });
          modal.querySelectorAll(`[data-set="${set.dataset.set}"]`).forEach((b) => {
            const on = b === set;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-checked', on);
          });
          onChange();
          return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'export') downloadBackup();
        if (act === 'persist') {
          const ok = await requestPersistence();
          toast(ok ? 'Speicher ist jetzt dauerhaft' : 'Der Browser hat abgelehnt – Backup bleibt wichtig', ok ? 'ok' : 'error');
          showPersist();
        }
        if (act === 'reset' && confirm('Wirklich alle Schläger, Drills und Trainingseinheiten löschen und den Beispiel-Bag laden? Lade vorher ein Backup herunter, wenn du die Daten behalten willst.')) {
          store.resetAll();
          close();
          onChange();
          toast('Zurückgesetzt');
        }
      });

      modal.querySelector('[data-act="import"]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (!confirm('Backup einspielen? Alle aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
          const st = store.importJSON(text);
          close();
          onChange();
          toast(`Backup eingespielt: ${st.clubs.length} Schläger, ${st.sessions.length} Einheiten`, 'ok');
        } catch (err) {
          toast(esc(err.message), 'error');
        }
      });
    },
  });
}
