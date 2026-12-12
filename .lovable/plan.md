# Verbeterplan Vandaag-scherm

Doel: het startscherm laat in één oogopslag zien wat er vandaag moet gebeuren, wat is blijven liggen en wat eraan komt. Zakelijk, rustig en zonder dat de werkwijze of de opgeslagen gegevens veranderen.

## Wat ik zag in het scherm en in de opbouw

1. **Kop en inhoud spreken elkaar tegen.** Op een dag zonder werk (zoals zaterdag in je schermafbeelding) staat bovenaan "Vandaag, 12 december" en "Voortgang vandaag 0 / 0 afgerond (0%)", terwijl eronder maandag en dinsdag staan. De voortgangsbalk zegt dan niets.
2. **Werk dat is blijven liggen verdwijnt uit beeld.** De waarschuwing "openstaand na werktijd" telt alleen de dag die je bekijkt en de drie dagen erna. Een order van gisteren die niet is afgerond, zie je vandaag niet meer, tenzij je zelf terugbladert.
3. **Een laadfout ziet eruit als een lege dag.** Als het ophalen mislukt, toont het scherm "Geen geplande activiteiten" zonder melding of knop om opnieuw te proberen.
4. **Alles is "Nieuw".** Het gele label hangt af van wat op dit apparaat al is aangeklikt. Op een andere computer of na een maand is alles opnieuw "Nieuw", waardoor het label zijn waarde verliest.
5. **Vier knoppen zonder tekst** rechtsboven (in-/uitklappen, volledig scherm, sneltoetsen, alles gelezen). Je moet erop gaan staan om te weten wat ze doen.
6. **Onrustig kleurgebruik.** Elke kolom heeft een volledig gekleurd vlak (roze, lichtblauw, paars, groen), met daarbovenop gele en blauwe labels. De kleuren wijken af van de rest van de app en veel tekst is erg klein.
7. **Ruimte wordt slecht benut.** De indeling reserveert vijf kolommen, ook als er maar drie soorten werk zijn; rechts blijft een lege strook. De kolom "Afwezig" staat er voor beheerders altijd, ook met "Niemand afwezig". Een ambulancerit met twaalf klanten maakt de hele rij hoog.
8. **Zoeken en filteren onthouden niets.** Dag, weergave, zoekterm en filter zijn weg na herladen of bij terugkomen vanuit een ander scherm, en een bekeken dag is niet te delen als link.
9. **Geen filter op vestiging of op "mijn taken".** Iedereen ziet alles van Emmen en Tilburg door elkaar; een medewerker kan zijn eigen taken niet apart zetten.
10. **Gascilinderorders worden hier niet meer opgehaald**, maar het blok, de teller en de zoekregels ervoor zitten nog in het scherm. Dat is dode ballast en kan verwarren.
11. **Toevoegen op de telefoon** kan alleen via de ronde plusknop en alleen door beheerders; de plusjes per kolom zijn op de telefoon verborgen.
12. **De week is een lange lijst.** In de weekweergave staan de dagen onder elkaar; vergelijken tussen dagen vraagt veel scrollen.

## Voorstel in fasen

### Fase 1 — Duidelijke kop en dagsamenvatting
- Kop toont altijd de dag die je werkelijk ziet. Is er vandaag niets, dan staat er een korte regel "Vandaag niets gepland — eerstvolgende werkdag: maandag 14 december" en begint de lijst daar.
- De voortgangsbalk verdwijnt als er niets te doen is, en heet "Voortgang deze week" in de weekweergave.
- Eén rij met vaste kerncijfers in dezelfde stijl als Rapportage en Vulplanning: Ambulanceritten, Droogijs (kg), Taken, Afwezig, Nog open. Een tik op een cijfer filtert de lijst op dat onderdeel.
- De knoppen rechtsboven krijgen tekst of gaan in één menu "Weergave" (Alles in-/uitklappen, Volledig scherm, Sneltoetsen). "Afdrukken" blijft een eigen knop.

### Fase 2 — Niets blijft liggen
- Nieuw blok bovenaan "Nog open van eerdere dagen": alle niet-afgeronde ritten, orders en taken van de afgelopen 14 dagen, met datum en de knoppen "Afronden" en "Naar vandaag verplaatsen".
- De rode waarschuwing telt deze items mee en opent dit blok bij een tik.
- Bij een laadfout een duidelijke melding met "Opnieuw proberen" in plaats van een lege dag.

### Fase 3 — Rustige, zakelijke vormgeving
- Kolommen op een neutrale achtergrond met alleen een gekleurde streep en icoon per soort (rood ambulance, blauw droogijs, oranje gascilinders zoals afgesproken), in de kleuren van het huisthema, ook in donkere modus.
- Kolommen vullen de beschikbare breedte; lege kolommen nemen geen ruimte in. "Afwezig" wordt een compacte regel boven de dag ("Afwezig: 2 — namen") in plaats van een eigen kolom.
- Lange klantlijsten in een ambulancerit tonen de eerste vijf met "+7 meer" om uit te klappen.
- Status als één duidelijk label per kaart; "Nieuw" wordt een klein stipje en geldt alleen voor wat sinds je laatste bezoek is toegevoegd of gewijzigd.
- Minimale tekstgrootte omhoog voor leesbaarheid op afstand (werkvloer, tablet).
- Het ongebruikte gascilinderblok opruimen (zie vraag onderaan).

### Fase 4 — Filteren en onthouden
- Dag, weergave, zoekterm en filters staan in het adres van de pagina: herladen, terugknop en een gedeelde link tonen hetzelfde.
- Nieuwe filters: vestiging (Alle / Emmen / Tilburg, standaard je eigen vestiging) en "Alleen mijn taken".
- Statusfilter met aantallen: Alles (12) · Open (9) · Afgerond (3).
- Datumkiezer naast de pijltjes om direct naar een dag te springen.

### Fase 5 — Week in één oogopslag
- Weekweergave als raster: werkdagen als kolommen, soorten werk als rijen, met per vakje aantal en kg. Een tik op een dag opent de dagweergave.
- Op de telefoon blijft de huidige lijst per dag, met een vaste dagbalk (ma–vr) bovenaan om te springen.
- Afdrukken van de week gebruikt hetzelfde raster op één liggend A4.

### Fase 6 — Telefoon en tablet
- Vaste balk onderaan met Vorige dag · Vandaag · Volgende dag (zoals bij Orderpicken), vegen blijft werken.
- Toevoegknop ook zichtbaar voor iedereen die mag toevoegen, met de rechten uit de Rollen-pagina.
- Grotere afvinkvlakken en statusknoppen; kolommen onder elkaar met het aantal zichtbaar in de ingeklapte kop.

## Mogelijke uitbreidingen (los te kiezen)

- **Bezetting per dag:** "Emmen 5 van 7 aanwezig" naast de dag, met dezelfde rekenregels als de Teamkalender.
- **Orderpicken en vulplanning op het startscherm:** twee tegels "Te picken voor morgen: 14 regels" en "Vuladvies maandag: 92 cilinders, 2 bundels" met doorklik.
- **Slepen om te verplaatsen:** een taak of order in de weekweergave naar een andere dag slepen (beheerder).
- **Dagstart-afdruk per vestiging:** één A4 met alleen het werk van die vestiging en ruimte om af te tekenen.
- **Persoonlijk startscherm:** per persoon kiezen welke onderdelen bovenaan staan en welke standaard zijn ingeklapt, opgeslagen bij het account zodat het op elk apparaat gelijk is.
- **Dagafsluiting:** knop "Dag afsluiten" die laat zien wat nog open staat en dat in één keer naar de volgende werkdag zet.
- **Melding bij wijzigingen:** belletje in de kop toont wat er vandaag is toegevoegd of gewijzigd en door wie.

## Wat niet verandert
- Welke ritten, orders, taken en verlof er zijn en hoe ze worden opgeslagen.
- De vensters om items aan te maken en te bewerken, statuswissels en reeksen.
- De afgesproken kleuren per soort werk en de sneltoetsen.

## Technische details
- `src/components/dashboard/DailyOverview.tsx` (ruim 1900 regels) splitsen in: gegevens ophalen (react-query, met foutstatus), rekenregels in `src/lib/dailyOverview.ts` (dagindeling, voortgang, achterstallig, eerstvolgende werkdag, filters) met tests, en losse onderdelen voor kop, kerncijfers, dagkolommen, weekraster en achterstand.
- Weergavestatus in URL-parameters (`dag`, `weergave`, `zoek`, `status`, `vestiging`, `mijn`), naar het voorbeeld van `fillPlanViewState`.
- Achterstand: aparte query op niet-afgeronde items met datum vóór vandaag (venster 14 dagen), los van het daggedeelte.
- "Nieuw" baseren op `created_at`/`updated_at` tegenover het laatste bezoek in plaats van een lijst id's in de browser; kolommen eerst controleren in de database.
- Vestigingsfilter: eerst nagaan welke tabellen een vestigingsveld hebben (droogijs alleen Emmen; taken en ritten controleren); waar het ontbreekt geldt het filter niet en zegt het scherm dat.
- Harde kleurcodes en `text-[10px]` vervangen door thematokens; afdrukken blijft via `print-daily-overview`.
- Gedeeld gebruik van `ReportKpiTile` en bezettingsregels uit `src/lib/admin/leave.ts`.
- Controle per fase: tests voor de rekenregels, schermcontrole met testgegevens op breed scherm, tablet en telefoon, en afdrukvoorbeeld van dag en week.

## Vraag vóór de uitvoering
Gascilinderorders worden nu niet op dit scherm getoond. Moeten ze terugkomen als eigen kolom, of mag het blok definitief weg? Het plan gaat uit van weghalen tot je anders aangeeft.
