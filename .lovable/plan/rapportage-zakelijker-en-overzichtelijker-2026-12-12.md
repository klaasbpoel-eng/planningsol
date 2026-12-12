# Rapportage: zakelijker en overzichtelijker

## Doel

Het tabblad Rapportage rustiger, zakelijker en sneller leesbaar maken. De berekeningen en de gegevensbronnen blijven ongewijzigd; het plan gaat alleen over indeling, bediening en vormgeving.

## Wat ik heb doorgenomen

Alle zes onderdelen van Rapportage (Dashboard, Productie met maand- en jaarrapport, Jaaranalyse, Cilinderanalyse, Locaties, Vergelijking), het KPI Dashboard erboven, de periodebalk en de exportknoppen. De beoordeling is gedaan op de opbouw van de schermen; met jouw echte gegevens kan ik niet ingelogd meekijken.

## Bevindingen

1. **Te veel lagen boven het eigenlijke rapport.** Voordat je een rapport ziet, staan er onder elkaar: locatiekeuze, KPI Dashboard, periodebalk, samenvattingsregel, fysiek/digitaal-kaarten, twee grote totaalkaarten, de locatieverdeling, het menu en de leeshulp. Het rapport zelf begint pas ver onder de vouw.
2. **Dubbele kerncijfers.** Het KPI Dashboard en de grote totaalkaarten tonen allebei het cilindervolume, in een andere vorm.
3. **Onduidelijk voor welk rapport de periode geldt.** De periode bovenaan geldt voor Dashboard, Jaaranalyse en de productiekalender. Productie, Locaties, Vergelijking en de cumulatieve grafieken hebben een eigen jaar- of maandkeuze, terwijl de periodebalk en de totaalkaarten daar wel zichtbaar blijven. De leeshulp legt dit per tabblad uit, maar het scherm zelf maakt het niet duidelijk.
4. **Dezelfde schakelaar op meerdere plekken.** "Verberg digitaal" staat in de periodebalk, in de kaart Verdeling, in Locaties en in Vergelijking.
5. **Menunamen overlappen.** "Jaaranalyse" en "Vergelijking" (jaarvergelijking) lijken hetzelfde; "Productie" verbergt het maand- en jaarrapport achter een extra keuze.
6. **Vergelijking is één zeer lange pagina** met 17 blokken onder elkaar (totalen, groei, gastype, cilindergrootte, per maand, groeitrend, tabel, klanten).
7. **Exporteren werkt per rapport anders.** Dashboard heeft de gedeelde exportknoppen, maand- en jaarrapport eigen Excel- en PDF-knoppen, Locaties alleen PDF, en de knoppen staan steeds op een andere plek.
8. **Onrustige vormgeving.** Per rapport andere kopgroottes, losse kleurcodes in grafieken, glas- en zweefeffecten, verlopen in de klantsegmentatie, sterretjes-iconen en zeer kleine tekst in maand- en jaarrapport.
9. **Wisselende woordkeuze.** Engels en informeel door elkaar: "Pace", "Groei Highlights", "Gelijk spel", "YTD Totaal", "vs".

## Voorstel

### Fase 1 — Eén heldere kop per rapport

- Eén vaste rapportkop met: titel van het rapport, de periode die écht voor dat rapport geldt, de vergelijkingsperiode, de locatie en rechts de exportknoppen.
- De periodebalk bovenaan alleen tonen bij rapporten die hem gebruiken. Bij rapporten met een eigen jaar- of maandkeuze staat die keuze op dezelfde plek in de kop.
- De schakelaars "Digitaal" en "Extern" één keer in de kop, als rustige aan/uit-schakelaars; de kopieën in de rapporten vervallen.
- De leeshulp wordt een klein "Toelichting"-knopje in de kop in plaats van een vaste strook.

```text
Rapportage                                   [Locatie v]
------------------------------------------------------------
Overzicht | Maandrapport | Jaarrapport | Jaarvergelijking |
Locaties | Producten | Klanten
------------------------------------------------------------
Maandrapport                 [nov 2026 v] [t.o.v. vorig jaar v]
1 t/m 30 nov 2026 · vergelijking 1 t/m 30 nov 2025
[Digitaal aan/uit] [Extern aan/uit]  Toelichting  Excel  PDF
------------------------------------------------------------
Kerncijfers (één rij)
Grafiek / tabel
```

### Fase 2 — Kerncijfers één keer

- KPI Dashboard en de totaalkaarten samenvoegen tot één compacte rij kerncijfers op het Overzicht: cilinders, droogijs (kg), gemiddeld per werkdag, aantal klanten, elk met het verschil t.o.v. de vergelijkingsperiode.
- De verdeling Emmen/Tilburg en fysiek/digitaal als kleine regel onder die rij, niet als aparte kaarten.
- Op de andere rapporten verdwijnt deze rij; elk rapport toont zijn eigen kerncijfers voor zijn eigen periode.
- Afwijkingsmeldingen blijven, als één regel met aantal en een link naar de details.

### Fase 3 — Menu op vraag in plaats van op techniek

| Nu | Straks | Inhoud |
|---|---|---|
| Dashboard | Overzicht | Kerncijfers, productie per dag, verdeling, topklanten |
| Productie → Maand | Maandrapport | Ongewijzigde inhoud |
| Productie → Jaar | Jaarrapport | Ongewijzigde inhoud |
| Vergelijking | Jaarvergelijking | Opgedeeld in secties, zie fase 4 |
| Locaties | Locaties | Emmen naast Tilburg |
| Cilinderanalyse | Producten | Gastype, cilindergrootte, productiekalender |
| Jaaranalyse | Klanten | Klantontwikkeling en klantsegmentatie |

Het gekozen rapport komt in het webadres, zodat je een rapport kunt bewaren of doorsturen.

### Fase 4 — Jaarvergelijking opdelen

De 17 blokken verdelen over vier secties binnen het rapport: **Totaal**, **Per product** (gastype en cilindergrootte), **Per maand** (aantallen, groei en tabel) en **Per klant**. Per sectie staat de belangrijkste grafiek bovenaan en de detailtabel daaronder, ingeklapt waar hij lang is.

### Fase 5 — Eén zakelijke huisstijl voor alle rapporten

- Eén kaartstijl: vlak, dunne rand, geen glas-, zweef- of verloopeffecten.
- Eén vaste kleurenset voor grafieken uit de SOL-huisstijl: huidig jaar donkerblauw, vorig jaar lichtgrijsblauw, Emmen en Tilburg altijd dezelfde twee kleuren, groen/rood alleen voor stijging en daling.
- Vaste koppen (rapporttitel, sectietitel, kaarttitel) en een minimale leesbare tekstgrootte, ook in maand- en jaarrapport.
- Iconen alleen waar ze iets betekenen; decoratieve iconen in titels vervallen.
- Tabellen overal gelijk: getallen rechts uitgelijnd, totaalrij vet, vaste kolom "Verschil".
- Eenduidige Nederlandse termen: "Tempo t.o.v. vorig jaar" in plaats van "Pace", "Grootste stijgers en dalers" in plaats van "Groei Highlights", "t.o.v." in plaats van "vs", "t/m vandaag" naast YTD.

### Fase 6 — Exporteren en afdrukken gelijk

- Elk rapport krijgt op dezelfde plek dezelfde knoppen: Excel, PDF en Afdrukken.
- Bestandsnaam en kopregel bevatten altijd rapportnaam, periode en locatie.
- Rapporten zonder export krijgen minimaal Excel van de getoonde tabel.

### Fase 7 — Telefoon en tablet

- Menu als één schuifbare rij; kerncijfers in twee kolommen; brede tabellen schuiven binnen hun eigen kader met een vaste eerste kolom.

## Volgorde en omvang

Fase 1 t/m 3 leveren de meeste rust op en horen bij elkaar. Fase 4 en 5 zijn daarna de grootste zichtbare verbetering. Fase 6 en 7 zijn afrondend. Elke fase is los op te leveren en te beoordelen.

## Wat niet verandert

- Berekeningen, definities en gegevensbronnen van alle cijfers.
- De inhoud van PDF- en Excel-rapporten, behalve de naam en kopregel uit fase 6.
- De overige tabbladen van Productieplanning.

## Technische details

- Nieuwe gedeelde onderdelen: `ReportHeader` (titel, periode, schakelaars, toelichting, export), `ReportKpiRow`, `ReportSection`, en een centrale grafiekkleurenset als tokens in `index.css` / `tailwind.config.ts` die de losse hex-kleuren in `YearComparisonReport`, `LocationComparisonReport`, `KPIDashboard` en de cumulatieve grafieken vervangt.
- `ProductionReports.tsx`: tabs hernoemen/herindelen, actieve tab in queryparameter (`?tab=rapportage&rapport=...`), periodebalk en kerncijfers binnen de betreffende `TabsContent` plaatsen, dubbele `hideDigital`-knoppen verwijderen.
- `ProductionPlanning.tsx`: `KPIDashboard` niet meer boven Rapportage tonen; de kerncijfers gaan op in `ReportKpiRow` met dezelfde bronfuncties.
- `YearComparisonReport.tsx` (2.479 regels) opsplitsen in sectiecomponenten zonder de data-ophaling te wijzigen.
- Presentatiehelpers blijven in `src/lib/reportPresentation.ts`; opmaak blijft binnen `.production-reports`.
- Tests: bestaande `ProductionReports.test.tsx` aanpassen aan nieuwe tabnamen; test toevoegen dat elke tab de juiste periodebron in de kop toont en dat de digitaal-schakelaar één keer voorkomt.

## Optionele ideeën

- Een eigen startrapport per gebruiker onthouden.
- Een afdrukbare managementsamenvatting van één pagina.
