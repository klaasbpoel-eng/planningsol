# Vulplanning: zakelijk en overzichtelijk verbeterplan

## Doel

De vulplanning moet in één oogopslag antwoord geven op: **wat moet op welke dag, op welke locatie en in welke verpakking worden gevuld?** De onderbouwing blijft bereikbaar, maar mag de dagelijkse lijst niet verdringen.

De vulplanning wordt primair ingericht voor de **planner**, zoals gekozen: overzicht per dag en product, met voorraad en verwachte vraag direct vergelijkbaar. Dit wordt geen afvinklijst voor de vulmedewerker.

## Beoordeling van het huidige scherm

Beoordeeld op basis van het aangeleverde screenshot en de huidige schermcode, berekeningshelpers en bestaande tests. Niet opnieuw met een ingelogd account en echte gegevens doorlopen; de juistheid van de brongegevens is hiermee niet vastgesteld.

1. **Veel lagen boven de lijst.** De productiepagina toont algemene periode- en locatiebediening en kan algemene kerncijfers tonen. De vulplanning voegt eigen kerncijfers, uitleg, badges, filters, berekeningsinstellingen en dagkeuze toe. Dit maakt de tabel onnodig ver weg.
2. **Twee verschillende periodes en locatiekeuzes.** De vulplanning heeft een eigen locatiekeuze en berekent vanaf de huidige werkdag over 5, 10 of 15 werkdagen. De bovenliggende productiepagina heeft afzonderlijke periode- en locatiekeuzes; deze worden niet doorgegeven aan de vulplanning. Dat kan de indruk wekken dat ze ook het vuladvies bepalen.
3. **Geavanceerde instellingen staan even prominent als dagelijkse filters.** Buffer, servicegraad en vier voorspelmethoden vragen aandacht voordat de gebruiker de lijst leest. De lange beschrijving bevat EWMA en statistische termen.
4. **Te veel gelijkwaardige tabelkolommen.** Product, verpakking, locatie, capaciteit, voorraad, vraag, tekort en bijvullen staan naast elkaar. Bij buffer nul zijn tekort en bijvuladvies veelal gelijk. Kleine verpakkingsteksten en eenheden zijn lastig te scannen.
5. **Dagtotalen mengen eenheden.** Dagknoppen tonen één totaal van cilinders en bundels samen; de totaallijn onder de tabel splitst die wel. Een dag met beide verpakkingen is daardoor niet direct te interpreteren.
6. **Periodecijfers en dagcijfers staan door elkaar.** De drie kerncijfers gelden voor de volledige geselecteerde horizon; de tabel toont één geselecteerde dag. De grote cijfers kunnen daardoor worden aangezien voor dagtotalen.
7. **Voorraaddekking is een afgeleide maat.** Het blok ‘Gedekt door huidige voorraad’ gebruikt verwachte vraag minus vuladvies, begrensd op nul. Bij een buffer bevat het advies ook voorraadopbouw; deze aftreksom is geen afzonderlijke meting van werkelijk uit voorraad geleverde aantallen. Dat vraagt een zorgvuldiger label of minder prominente plaats, niet stilzwijgend een nieuwe berekening.
8. **Dagkeuze schaalt beperkt.** De dagen blijven in een raster van vijf kolommen, ook op telefoon en bij 10 of 15 werkdagen. De productweergave wordt met langere periodes een zeer brede matrix.
9. **Productnamen lijken aanklikbaar.** Ze zijn blauw, maar openen momenteel geen productdetails.
10. **Exportbereik is niet expliciet.** Excel bevat alle dagen en de productmatrix binnen de selectie; printen gebruikt de huidige zichtbare weergave. De gebruiker krijgt vooraf geen keuze tussen geselecteerde dag en volledige periode.
11. **Filters verdwijnen na herladen.** Weergave, dag, locatie, zoekterm en planningsinstellingen staan nu in tijdelijke schermstaat.
12. **Herstel bij laadproblemen kan duidelijker.** Er is een foutkaart, maar geen eigen knop ‘Opnieuw proberen’ of zichtbare actualiteit bij de vulplanning. De gegevens worden al periodiek opnieuw opgehaald.

## Voorgestelde schermindeling

```text
Vulplanning                                 Toelichting   Excel   Afdrukken
Vuladvies op basis van historische afname — geen bevestigde orders

Locatie [Alle / Emmen / Tilburg]   Zoek product   Type [Alle / Cilinders / Bundels]
Periode [5 / 10 / 15 werkdagen]    Per dag / Per product    Planningsinstellingen

[Ma 14 dec] [Di 15 dec] [Wo 16 dec] [Do 17 dec] [Vr 18 dec]
 46 cil.     20 cil.     116 cil.    252 cil.     248 cil.
 + bundels indien van toepassing, altijd apart

Maandag 14 december — te vullen: 46 cilinders · 2 bundels

Product en verpakking | Locatie* | Capaciteit | Beginvoorraad | Verwachte vraag | Te vullen
...

* Locatiekolom alleen bij meerdere locaties in de selectie.
Details tonen tekort, bufferdoel en de verdeling over andere dagen.
```

De getallen in dit schema zijn illustratief, geen gecontroleerde productiegegevens.

## Fase 1 — Eén duidelijke ingang en minder ruis

- Zet de titel, exacte periode en acties bovenaan de vulplanning.
- Houd bij dit tabblad alleen bediening in beeld die daadwerkelijk de vulplanning beïnvloedt. Verberg hier algemene productieperiode, algemene locatiebediening en algemene cijferblokken; laat ze op andere tabbladen ongewijzigd.
- Laat de eigen locatiekeuze en periodekeuze van de vulplanning leidend zijn, zonder bestaande berekeningen te veranderen.
- Vervang de lange standaardbeschrijving door één zin over het voorspellende karakter. Zet methode-uitleg onder ‘Toelichting’.
- Bundel buffer, servicegraad en voorspelmethode achter ‘Planningsinstellingen’. Toon een korte samenvatting van afwijkende instellingen wanneer dit paneel gesloten is.
- Gebruik ‘Periode’ en ‘5 werkdagen’ in plaats van ‘Horizon’ en ‘5 wkdgn’. Behoud alle bestaande keuzemogelijkheden.
- Maak de drie grote periodekaarten een compacte, duidelijk benoemde samenvatting van de volledige periode. Maak het geselecteerde dagtotaal juist prominent boven de daglijst.
- Verplaats de afgeleide voorraaddekking naar de toelichting met de expliciete omschrijving ‘verwachte vraag minus vuladvies, minimaal nul’. Toon dit niet als een gemeten voorraadprestatie.

## Fase 2 — Een lijst die sneller leest

- Maak ‘Te vullen’ de belangrijkste cijferkolom; toon altijd de juiste eenheid.
- Zet verpakking onder de volledige productnaam; behoud capaciteit met ‘L’ als zelfstandig herkenbaar gegeven.
- Toon locatie alleen als dat nodig is om de selectie te onderscheiden.
- Houd ‘Verwachte beginvoorraad’ en ‘Verwachte vraag’ standaard naast ‘Te vullen’ zichtbaar op brede schermen, zodat de planner deze rechtstreeks kan vergelijken. Zet de meestal herhalende kolom ‘Tekort’ en eventueel ‘Bufferdoel’ onder ‘Toon onderbouwing’.
- Gebruik rustige afwisselende regels, duidelijke kolomkoppen, vaste cijferuitlijning en een goed leesbare lettergrootte. Productnamen zijn normale tekst zolang ze geen actie hebben.
- Houd de bestaande sortering op grootste vuladvies aan in de daglijst; voeg sorteerkeuzes op productnaam en verpakking toe.
- Houd bij ‘Per product’ de bestaande volgorde op eerste vuldag aan; bied ‘Alle producten’ en ‘Alleen producten met vuladvies’ als eenvoudige lijstkeuze.
- Geef per product in een uitklapbaar detail de bestaande cijfers en vuladviezen per dag weer. Geen productnamen inkorten op een manier die varianten ononderscheidbaar maakt.

## Fase 3 — Betere dagkeuze, telefoon en tablet

- Toon cilinders en bundels afzonderlijk in dagknoppen, dagkop en totalen. Laat de omrekening naar cilinders alleen in de onderbouwing zien.
- Gebruik op brede schermen overzichtelijke weekgroepen voor 10 en 15 werkdagen.
- Gebruik op telefoon een horizontale dagkeuze met vorige/volgende dag en een duidelijk geselecteerde datum.
- Toon op telefoon compacte productkaarten: product, verpakking, capaciteit, locatie en groot ‘Te vullen’, met beginvoorraad en verwachte vraag als korte cijferregel. Verdere onderbouwing is uitklapbaar. Geen brede dagtabel die zijwaarts gelezen moet worden.
- Toon de productmatrix op grote schermen met blijvend herkenbare productnaam; vervang deze op telefoon door productkaarten met een uitklapbare dagverdeling.
- Maak knoppen en dagkeuze geschikt voor aanraking en toetsenbord. Gebruik niet uitsluitend kleur om de selectie of betekenis aan te geven.
- Onderscheid ‘Geen producten gevonden’ van ‘Geen vuladvies nodig op deze dag’, met waar passend een knop ‘Filters wissen’.

## Fase 4 — Kleine verbeteringen binnen de bestaande functies

- Bewaar locatie, periode, geselecteerde dag, weergave, zoekterm en instellingen in het pagina-adres. Teruggaan, herladen en een link delen houden dezelfde selectie vast; er zijn geen nieuwe opgeslagen gebruikersvoorkeuren nodig.
- Voeg ‘Filters wissen’ en afzonderlijk ‘Standaardinstellingen herstellen’ toe. Een zoekfilter wissen mag geen berekeningsinstellingen ongemerkt wijzigen.
- Toon ‘Gegevens opgehaald om …’ en een knop ‘Vernieuwen’. Dit tijdstip is het ophalen door de app, niet een ongeverifieerd tijdstip van de laatste bronimport.
- Laat bij een laadfout een begrijpelijke melding en ‘Opnieuw proberen’ zien; maak duidelijk wanneer oude gegevens nog zichtbaar zijn.
- Bied bij Excel en Afdrukken expliciet ‘Geselecteerde dag’ en ‘Volledige periode’. Neem datum, locatie, type, methode en bufferinstelling op.
- Splits exporttotalen ook in cilinders en bundels en houd exacte eenheden bij elke regel. De cijfers moeten overeenkomen met hetzelfde schermbereik.
- Houd afdrukken rustig en zwart-wit leesbaar, zonder filters en navigatie. Zorg bij de volledige periode dat alle gekozen dagen worden afgedrukt.

## Fase 5 — Controle vóór oplevering

- Loop dag- en productweergave door voor Alle, Emmen en Tilburg; cilinders, bundels en gemengde selecties; 5, 10 en 15 werkdagen; nulbuffer, percentagebuffer en servicegraad.
- Controleer dat het geselecteerde dagtotaal overeenkomt met de regels van die dag en dat de periodecijfers duidelijk apart staan.
- Test nieuwe regels voor eenheidsplitsing, filters, geldige dagkeuze, adresherstel en exportbereik automatisch, naast de bestaande berekeningstests.
- Controleer bestaande voorspelmethoden en afrondingen op ongewijzigde uitkomsten.
- Controleer met representatieve testgegevens op breed scherm, tablet en telefoon, in lichte en donkere weergave. Test lange productnamen en veel dagen.
- Download en inspecteer Excel; controleer beide afdrukbereiken en toetsenbordbediening.
- Controleer vervolgens waar toegang beschikbaar is ook met echte gegevens. Meld expliciet wanneer dat niet mogelijk is.

## Buiten de eerste uitvoering

Deze ideeën zijn nuttig, maar veranderen de rol van de vulplanning en horen niet ongemerkt bij een vormgevingsverbetering:

- Vuladvies bevestigen, aanpassen of als ‘Gevuld’ registreren: vereist een keuze over wie dit beheert en hoe het voorraadbeheer daarop reageert.
- Bevestigde orders naast voorspelde vraag leggen: vereist vaststelling van de bron en regels om dubbeltelling te voorkomen.
- Productiecapaciteit, vulduur en werkbelasting: pas toevoegen wanneer betrouwbare capaciteitsgegevens en bedrijfsregels beschikbaar zijn.
- Een score voor voorspelbetrouwbaarheid: niet afleiden uit alleen de aanwezigheid van historische data; eerst toetsen tegen werkelijke afname.
- Persoonlijke standaardinstellingen voor alle apparaten: eventueel later opgeslagen per account, niet in browseropslag.

## Technische uitwerking

- Aanpassingen primair in `src/components/production/FillPlanning.tsx`, met compacte subweergaven wanneer dat de leesbaarheid van de code verbetert.
- Alleen tabbladgebonden zichtbaarheid aanpassen in `src/components/production/ProductionPlanning.tsx`; andere planning- en rapportagetabbladen niet herontwerpen.
- Bestaande `computeFillPlan` en de gegevensbronnen ongewijzigd houden. Nieuwe presentatieregels via `src/lib/fillPlanPresentation.ts`; exportbereik en totalen uit dezelfde selectie afleiden.
- Bestaande tabbladparameter `tab=vulplanning` behouden en aparte, herkenbare zoekparameters voor de vulplanning gebruiken.
- Bestaande gegevensophaalactie hergebruiken voor vernieuwen, foutstatus en ophaaltijd; geen nieuwe gegevensbron of importstatus veronderstellen.
- Stijl beperken tot `.fill-planning` en bestaande semantische kleuren. Geen nieuwe vormgevingsbibliotheek of decoratieve effecten.
- Bestaande Excel- en printvoorzieningen uitbreiden, niet vervangen door de rapportage-export die voor andere schermen is bedoeld.
- Geen wijzigingen aan tabellen, toegangsrechten, voorspelformules, voorraadmutaties of automatische werkdagselectie in deze eerste uitvoering.

## Beoogd resultaat

De vulplanning opent met een duidelijke daglijst, één set relevante filters en herkenbare eenheden. De planner vergelijkt beginvoorraad, verwachte vraag en vuladvies direct naast elkaar en kan eenvoudig naar het productoverzicht of de langere periode wisselen. Statistische instellingen en algemene productiegegevens verdringen de planning niet langer.
