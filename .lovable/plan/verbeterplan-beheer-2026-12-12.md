# Verbeterplan Beheer

## Doel
Beheer rustiger, zakelijker en sneller in gebruik maken: minder klikken voor dagelijkse handelingen, één herkenbare opbouw voor alle onderdelen, en technische onderdelen uit het zicht van het dagelijkse werk. Bestaande functies en gegevens blijven behouden.

## Wat ik heb doorgenomen
Alle negen onderdelen van Beheer: Verlofaanvragen, Taken, Teamkalender, Medewerkers, Rollen, Toolbox-logboek, Instellingen (zes tabbladen), Synchronisatie en Ramses-correcties. Beoordeeld op de opbouw van de schermen; ik kan niet inloggen, dus niet met jullie echte gegevens bekeken.

## Bevindingen

1. **Twee soorten Beheer-schermen.** Zes onderdelen staan in het beheerpaneel met zijmenu; Rollen, Synchronisatie en Ramses-correcties openen als losse pagina zonder dat zijmenu. Je "valt" dus uit Beheer en moet via het hoofdmenu terug.
2. **Twee verschillende indelingen.** Het hoofdmenu toont Beheer als één lijst van negen; het zijmenu groepeert dezelfde onderdelen in vier groepen met andere namen.
3. **Geen startpunt.** Beheer opent altijd op Verlofaanvragen. Nergens staat in één oogopslag wat aandacht vraagt (open aanvragen, nieuwe aanmeldingen, mislukte synchronisaties, verlopen toolboxen).
4. **Verlofaanvragen is druk.** Bovenaan staat het volledige dagoverzicht, daarna vier telkaarten, een groot filterblok en nog een aparte zoekbalk. De aanvragen zelf staan pas ver naar beneden. Goedkeuren kan alleen één voor één.
5. **Medewerkers is versnipperd.** Aanmeldingen goedkeuren, medewerker toevoegen, account aanmaken, verlofsaldo en eigen rol zitten in vijf verschillende vensters en op twee pagina's. Er zijn twee knoppen ("Account aanmaken" en "Medewerker toevoegen") die bijna hetzelfde doen.
6. **Instellingen mengt dagelijks en technisch.** "Algemeen" bevat maar één instelling (standaardklant). Server, herstel, databasekeuze en DirectAdmin-export staan naast verloftypes en cilindergroottes. Er is geen zoekfunctie.
7. **Teamkalender is beperkt.** Alleen een maandweergave, zonder filter op vestiging of medewerker en zonder zicht op bezetting per dag.
8. **Exporteren verschilt per onderdeel.** Toolbox-logboek heeft alleen CSV, Taken en Verlofaanvragen hebben geen export, terwijl Rapportage inmiddels één vaste Excel-knop heeft.
9. **Onrustige vormgeving.** Elke pagina heeft een eigen kop met kleurverloop, kaarten die bewegen bij aanwijzen, vaste merkkleuren die niet meeschuiven met licht/donker en zeer kleine tekst.
10. **Foutafhandeling.** Als gegevens niet laden, blijft het scherm leeg zonder melding; het hele paneel wacht op de verlofaanvragen, ook als je een ander onderdeel opent.
11. **Woordkeuze.** Engelse en technische termen ("Sync Pipelines", "Deployment", "Smart Sync") naast Nederlandse.

## Voorstel in fasen

### Fase 1 — Eén beheeromgeving
- Rollen, Synchronisatie en Ramses-correcties krijgen hetzelfde zijmenu als de rest van Beheer.
- Eén indeling, gelijk in hoofdmenu, zijmenu en zoekvenster (Ctrl+K):
  - **Personeel**: Verlofaanvragen, Teamkalender, Medewerkers, Rollen
  - **Werk**: Taken, Toolbox-logboek
  - **Gegevens**: Ramses-correcties, Synchronisatie
  - **Systeem**: Instellingen
- Zijmenu inklapbaar tot pictogrammen voor meer werkruimte.
- Eén vaste paginakop voor elk onderdeel: titel, korte uitleg, hoofdactie rechts.

### Fase 2 — Startpagina "Overzicht"
Nieuwe eerste pagina van Beheer met alleen wat actie vraagt:
- openstaande verlofaanvragen, nieuwe aanmeldingen, te late taken, toolboxen die verlopen, laatste synchronisatie (gelukt/mislukt);
- wie is vandaag afwezig per vestiging;
- elke regel klikt door naar het juiste onderdeel met het filter al ingesteld.
Het dagoverzicht verdwijnt van Verlofaanvragen (staat al op Vandaag).

### Fase 3 — Verlofaanvragen sneller afhandelen
- Tabbladen "Te beoordelen", "Goedgekeurd", "Afgewezen", "Alles" met aantallen, in plaats van vier telkaarten.
- Eén compacte filterregel (medewerker, periode, zoeken); uitgebreid filter achter "Meer filters".
- Meerdere aanvragen aanvinken en in één keer goedkeuren of afwijzen.
- Bij elke aanvraag direct zichtbaar: resterend saldo en wie er dezelfde dagen al vrij is.
- Excel-export van de gefilterde lijst.

### Fase 4 — Medewerkers in één dossier
- Eén knop "Medewerker toevoegen" met de keuze "met of zonder inlogaccount".
- Eén medewerkerdossier met tabbladen: Gegevens, Account & rol (standaardrol, eigen rol, wachtwoord opnieuw instellen), Verlofsaldo, Toolboxen.
- Nieuwe aanmeldingen als opvallende balk bovenaan de lijst, met goedkeuren én rol kiezen in één stap.
- Kolommen voor rol en vestiging, met filter daarop; Excel-export van de lijst.

### Fase 5 — Instellingen opschonen
- Dagelijkse instellingen: **Productie** (cilinders, droogijs, standaardklant), **Verlof & planning** (verloftypes, categorieën), **Klanten**.
- Technische onderdelen (server & herstel, databasekeuze, uitwisseling, DirectAdmin) naar een aparte pagina **Technisch beheer**, met een duidelijke waarschuwing en bevestiging bij risicovolle acties.
- Zoekveld bovenaan Instellingen dat direct naar de juiste instelling springt.
- Elke instelling toont wie hem het laatst wijzigde en wanneer (zie optionele ideeën).

### Fase 6 — Teamkalender, Taken, Logboek
- **Teamkalender**: filter op vestiging en medewerker, weekweergave naast de maand, bezetting per dag (bijv. "3 van 8 afwezig") met waarschuwing bij te lage bezetting.
- **Taken**: opgeslagen weergaven ("Te laat", "Deze week", "Niet toegewezen"), meerdere taken tegelijk afronden of toewijzen, Excel-export.
- **Toolbox-logboek**: overzicht per medewerker van wat nog ontbreekt of verloopt, Excel-export naast CSV.

### Fase 7 — Huisstijl, meldingen, telefoon
- Dezelfde vlakke, zakelijke stijl als Rapportage: geen kleurverlopen of bewegende kaarten, vaste kleuren die werken in licht en donker, leesbare tekstgrootte.
- Duidelijke melding met "Opnieuw proberen" als gegevens niet laden; elk onderdeel laadt zijn eigen gegevens zodat de rest direct bruikbaar is.
- Nederlandse termen ("Synchronisatietaken", "Publiceren", "Slim synchroniseren").
- Lijsten op telefoon als kaarten, acties onderaan bereikbaar.

## Optionele ideeën (niet nodig voor het bovenstaande)
- **Wijzigingslogboek**: wie heeft wat wanneer gewijzigd in Beheer (rollen, instellingen, goedkeuringen). Vraagt een nieuwe tabel in de database.
- **E-mailmelding** aan de beheerder bij een nieuwe aanmelding of verlofaanvraag.
- **Medewerkers importeren** uit Excel.
- **Vervanger** aanwijzen die verlofaanvragen mag goedkeuren bij afwezigheid.

## Volgorde en omvang
Fase 1, 2 en 7 leveren direct het meeste overzicht en raken geen gegevens. Fase 3 en 4 besparen het meeste dagelijkse werk. Fase 5 en 6 kunnen los daarna. Elke fase is afzonderlijk bruikbaar en te controleren.

## Technische details
- Navigatie blijft in `src/config/navigation.tsx`; de groepen in `AdminSidebar` (`SECTION_GROUPS`) verhuizen daarheen zodat hoofdmenu, zijmenu en Ctrl+K één bron delen (bestaande afspraak in AGENTS.md).
- Nieuwe gedeelde `AdminLayout` (Header + zijmenu + `AdminPageHeader`) voor `/admin`, `/rollen`, `/sync-instellingen`, `/ramses-correcties`; bestaande adressen en `tab`/`subtab`-parameters blijven werken, nieuw `tab=overzicht` wordt de standaard.
- `AdminDashboard` laadt verlofaanvragen niet meer voor het hele paneel; per onderdeel een eigen query (react-query) met fout- en laadstatus.
- Bulk-goedkeuren gebruikt de bestaande update per aanvraag (zelfde regels en rechten); rekenregels voor saldo en overlap in een gedeelde helper met tests.
- Bezetting per dag: helper met tests, op basis van bestaande `profiles` en `time_off_requests`.
- Excel-exports via `xlsx` zoals elders in de app; geen wijziging aan de database voor fase 1–7.
- Technisch beheer: nieuwe route `/technisch-beheer` (admin), oude `subtab=deployment|migration` verwijst door.
- Stijl: hex-kleuren (`#004B86`, `#62B5E5`, `#F26B43`) en `hover-lift`/gradients vervangen door bestaande thematokens.
- Tests: navigatietests bijwerken, nieuwe tests voor overzichtstellingen, bulkactie, bezetting en doorverwijzingen.
- Het wijzigingslogboek (optioneel) vraagt SQL die je zelf in de externe database draait.
