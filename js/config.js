// Verbindung zum Konto-Backend (Supabase). Anleitung: README → „Konto & Cloud-Sync einrichten“.
//
// Diese beiden Werte sind ÖFFENTLICH und dürfen im Code stehen: Der „anon“-Schlüssel erlaubt nur das,
// was die Sicherheitsregeln der Datenbank (Row Level Security, supabase/setup.sql) zulassen –
// jeder Nutzer sieht ausschließlich seine eigenen Daten.
//
// NIEMALS hier eintragen: den „service_role“-Schlüssel oder das Datenbank-Passwort.
// Die gehören in keine App und in kein Repository.

export const SUPABASE_URL = ''; // z. B. 'https://abcdefghijkl.supabase.co'
export const SUPABASE_ANON_KEY = ''; // Project Settings → API → „anon public“
