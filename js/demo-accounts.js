// Test-Konten für den Demo-Modus (solange kein Backend verbunden ist, siehe js/config.js).
//
// Diese Konten existieren nur lokal im Browser des jeweiligen Geräts – sie geben keinen Zugriff auf
// fremde Daten und sind NUR zum Testen gedacht. Beim ersten Öffnen des Konto-Bereichs werden sie
// angelegt (Passwörter nur als Hash gespeichert). Mit echtem Backend (Supabase) werden sie nicht benutzt.
//
// Domain .test ist für Tests reserviert – an diese Adressen kann nie eine echte E-Mail gehen.

export const DEMO_ACCOUNTS = [
  { email: 'mitglied@truecarry.test', password: 'Mitglied2026', firstName: 'Mia', lastName: 'Mitglied', role: 'member' },
  { email: 'admin@truecarry.test', password: 'Admin2026', firstName: 'Alex', lastName: 'Admin', role: 'admin' },
];
