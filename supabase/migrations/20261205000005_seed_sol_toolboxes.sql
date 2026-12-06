-- Seed all 25 SOL Nederland Toolboxes from Trainingen/4. Toolboxes in official SOL Group house style
DO $outer$
DECLARE
  v_tb_id uuid;
BEGIN

  -- 1. Veiligheidstraining Zuurstof (O₂) — SF.004.c
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Zuurstof (O₂) — SF.004.c$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Zuurstof (O₂) — SF.004.c$soltb$,
      $soltb$Eigenschappen en gevaren van gasvormige en vloeibare zuurstof (EIGA Doc 23.03/18), zuurstofverrijking, materiaalcompatibiliteit, vetvrij werken en verplichte PBM's bij cilinders en dewars.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
      'published',
      now(),
      1,
      12,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Eigenschappen en gevaren van gasvormige en vloeibare zuurstof (EIGA Doc 23.03/18), zuurstofverrijking, materiaalcompatibiliteit, vetvrij werken en verplichte PBM's bij cilinders en dewars.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 1,
        estimated_duration_minutes = 12,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Eigenschappen van zuurstof (EIGA Doc 23.03/18)$soltb$, $soltb$<p>Zuurstof (<strong>O₂</strong>) is <strong>kleurloos, reukloos en smaakloos</strong>. Onze normale omgevingslucht bevat circa <strong>21% zuurstof</strong> — essentieel voor het leven.</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Zuurstofverrijking (&gt; 21% O₂)</h4>
    <p>Zuurstof zelf is niet brandbaar, maar sterk <strong>brandbevorderend (oxiderend)</strong>. Al bij een lichte verrijking stijgt het ontstekingsrisico fors; bij hoge concentraties ontstaat een explosief snelle verbranding.</p>
  </div>
  <div class="sol-card">
    <h4>Zuurstoftekort (&lt; 21% O₂)</h4>
    <p>Bij onvoldoende zuurstof verlies je zonder waarschuwing het bewustzijn, met overlijden tot gevolg als redding uitblijft. Besloten ruimtes mogen uitsluitend met <strong>werkvergunning en meting (~21% O₂)</strong> worden betreden.</p>
  </div>
</div>
<div class="sol-callout sol-callout-sky">
  <div class="sol-callout-title">Cryogene vloeibare zuurstof</div>
  Wanneer vloeibare zuurstof verdampt, is het koude gas <strong>veel zwaarder dan lucht</strong>. Het vormt een dikke witte condenswolk, verspreidt zich traag en hoopt zich op in <strong>putten, sleuven en kelders</strong>. Blijf altijd uit de wolk!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Brandbevordering, vetvrij werken & materiaalcompatibiliteit$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Absoluut verbod — Nooit als perslucht gebruiken</div>
  Gebruik zuurstof <strong>NOOIT</strong> als vervanger voor (pers)lucht: nooit voor het oppompen van banden, aandrijven van pneumatisch gereedschap of starten van dieselmotoren.
</div>
<ul>
  <li><strong>100% Olie- en vetvrij:</strong> Vetten, oliën, organisch afval (zoals handcrème) en vervuilde Teflon kunnen in contact met zuurstof <strong>spontaan en hevig ontbranden</strong>. Zorg dat gereedschap, cilinders, handen en werkkleding schoon en vetvrij zijn.</li>
  <li><strong>Geschikte materialen:</strong> In zuivere zuurstof branden de meeste materialen — zelfs metalen wanneer ze worden aangestoken. Alleen specifiek vrijgegeven materialen (zoals koper/messing en goedgekeurde O-ringen zoals Viton/FKM) zijn geschikt.</li>
  <li><strong>Kleding luchten na verrijking:</strong> Ben je in een zuurstofverrijkte omgeving geweest (&gt; 21% O₂)? Lucht je kleding dan <strong>minstens 15 minuten</strong> in de buitenlucht voordat je rookt of in de buurt van een ontstekingsbron komt.</li>
  <li><strong>Heet werk:</strong> In ruimtes waar zuurstofverrijking kan optreden geldt rook- en vuurverbod; bij lassen of solderen altijd eerst meten + werkvergunning.</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Veilig vullen van cilinders, opslag & PBM's$soltb$, $soltb$<h3>Cilinders vullen</h3>
<ul>
  <li>Cilinders moeten altijd <strong>op de bodem van pallet, vulrek of trolley staan</strong> (nooit aan de aansluiting laten "hangen" — dit veroorzaakt schade en lekkage).</li>
  <li>Voer vóór iedere vulling alle <strong>prefilling checks</strong> uit op afsluiters, koppelstukken en vulstation.</li>
  <li>Inwendig vocht in cilinders veroorzaakt roest/corrosie waardoor een cilinder onder druk kan barsten.</li>
  <li>Niet-aangesloten cilinders moeten altijd voorzien zijn van een <strong>beschermkap</strong> en geborgd staan.</li>
</ul>
<h3>Opslag vloeibare zuurstof &amp; dewars</h3>
<ul>
  <li>Tankplatform schoon, vet- en olievrij houden; tankdruk, niveau en overdrukbeveiliging bewaken.</li>
  <li><strong>Dewars afvullen</strong> mag uitsluitend op een geschikte ondergrond — <strong>nooit op asfalt, hout</strong> of andere brandbare materialen!</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Verplichte PBM's (Geen synthetische bovenkleding!)</div>
  Synthetische kleding smelt bij brand en veroorzaakt ernstige brandwonden.<br/>
  <strong>Cilinders:</strong> Veiligheidsschoenen, brandvertragende bovenkleding met lange mouwen, lederen handschoenen.<br/>
  <strong>Dewars / vloeibaar:</strong> Gelaatsscherm, gehoorbescherming, brandvertragende kleding met lange mouwen en <strong>cryogene handschoenen</strong>.
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Praktijkchecklist: Werken met zuurstof$soltb$, $soltb$[{"text":"Handen, handschoenen, gereedschap en koppelingen zijn 100% schoon, olie- en vetvrij"},{"text":"Ik draag brandvertragende bovenkleding met lange mouwen (geen smeltende synthetische kleding)"},{"text":"Cilinders staan volledig op de bodem van rek/pallet/trolley en hangen niet aan de aansluiting"},{"text":"Dewars worden uitsluitend gevuld op een onbrandbare ondergrond (geen asfalt of hout) met gelaatsscherm en cryogene handschoenen"},{"text":"Na verblijf in een zuurstofverrijkte ruimte lucht ik mijn kleding minimaal 15 minuten buiten"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Veiligheidstraining Zuurstof (TE.a.SF.004)$soltb$, $soltb$[{"question":"De belangrijkste gevaarseigenschap van zuurstof is dat het … is:","options":["Brandbaar","Cryogeen","Brandbevorderend (oxiderend)","Inert"],"correct":2},{"question":"Welke combinatie vormt het grootste risico bij het vullen van zuurstof?","options":["Giftigheid en zuurstoftekort","Ongeschikte/vervuilde materialen en zuurstofverrijking","Bevriezing en radioactiviteit","Corrosie door stikstof"],"correct":1},{"question":"Stelling: Zuurstof is minder zwaar dan lucht.","options":["Juist","Fout (zuurstof is zwaarder dan lucht, zeker koud/verdampt gas)"],"correct":1},{"question":"Wat is het grootste risico bij zuurstofverrijking (> 21% zuurstof in de omgevingslucht)?","options":["Flauwvallen","Ontsteking / fakkelbrand","Gehoorschade","Bevriezing"],"correct":1},{"question":"Hoe lang moet kleding minimaal gelucht worden nadat je in een ruimte met zuurstofverrijkte lucht bent geweest?","options":["5 minuten","Minstens 15 minuten","2 minuten","24 uur"],"correct":1},{"question":"Welk materiaal reageert NIET hevig als verontreiniging met zuurstof (mits schoon)?","options":["Vetten en oliën","Organisch afval","Koper / beton","Vervuilde Teflon"],"correct":2},{"question":"Stelling: Zuurstof mag worden gebruikt voor het aandrijven van pneumatisch gereedschap en het starten van dieselmotoren.","options":["Juist","Fout — gebruik zuurstof NOOIT als vervanger voor perslucht"],"correct":1},{"question":"Welke PBM's zijn verplicht bij het afvullen van zuurstof-dewars?","options":["Alleen een veiligheidsbril en stoffen handschoenen","Gelaatsscherm, gehoorbescherming, brandvertragende kleding met lange mouwen en cryogene handschoenen","Alleen veiligheidsschoenen en een helm","Synthetische jas en latex handschoenen"],"correct":1}]$soltb$, 5);

  -- 2. Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)$soltb$,
      $soltb$Oorzaken van fakkelbranden bij het vullen van zuurstofcilinders (lekkage, adiabatische compressie en vervuiling) en de exacte handelingsprocedure voor SOL Emmen.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-02.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-02.jpg$soltb$,
      'published',
      now(),
      2,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Oorzaken van fakkelbranden bij het vullen van zuurstofcilinders (lekkage, adiabatische compressie en vervuiling) en de exacte handelingsprocedure voor SOL Emmen.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-02.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-02.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 2,
        estimated_duration_minutes = 15,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Hoe ontstaat een zuurstof-fakkelbrand?$soltb$, $soltb$<p>Bij het vullen van zuurstofcilinders onder hoge druk (200–300 bar) ontstaan ongevallen vrijwel altijd door een combinatie van <strong>lekkage, adiabatische compressie en vervuiling</strong>.</p>
<ul>
  <li><strong>Waar treden lekkages op?</strong> Tussen cilinderafsluiter en vulaansluiting, tussen koppelstuk en vulaansluiting, of tussen cilinderafsluiter en koppelstuk.</li>
  <li><strong>Adiabatische compressie:</strong> Wanneer druk snel toeneemt zonder warmte-uitwisseling met de omgeving, schiet de temperatuur omhoog (zoals een fietspomp die heet wordt, maar dan bij 200+ bar). <strong>Snel openen van een afsluiter</strong> veroorzaakt extreme hittepieken!</li>
  <li><strong>Spontane ontbranding:</strong> Vet, olie, organisch afval of een ongeschikte/beschadigde O-ring ontbrandt door die compressiehitte spontaan in zuivere zuurstof — <em>zelfs metalen branden dan mee als een steekvlam (fakkelbrand)</em>.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Geschikte O-ringen voor zuurstof</div>
  Gebruik bij zuurstof uitsluitend onbeschadigde O-ringen van geschikt materiaal: <strong>Viton / FKM</strong>. Bewaar deze schoon in een aparte lade/kast, strikt gescheiden van andere maten en materialen.
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$Demonstratie: Adiabatische compressie & brandbevordering$soltb$, $soltb$https://www.youtube.com/watch?v=wWqODeTSJ8g$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Procedure SOL Emmen: Lekkage vs. Calamiteit$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Handelen bij Zuurstoflekkage (SOL Emmen)</h4>
    <ol>
      <li>Sluit <strong>TRAAG</strong> de hoofdafsluiter(s) van de vulrekken (indien dit veilig kan).</li>
      <li>Open de <strong>afblaas</strong> om de druk van het betreffende rek af te laten.</li>
      <li>Blijf op afstand tot het afblazen volledig is gestopt.</li>
      <li>Verhelp de lekkage of koppel de lekkende cilinder af (nooit onder druk afkoppelen!) en herhaal de controles.</li>
      <li>Open bij herstart de vulafsluiters weer <strong>TRAAG</strong>.</li>
    </ol>
  </div>
  <div class="sol-card">
    <h4>2. Handelen bij Calamiteit / Fakkelbrand (SOL Emmen)</h4>
    <ol>
      <li><strong>Verlaat direct het gebouw!</strong> Breng jezelf en collega's in veiligheid.</li>
      <li><strong>Stop de pomp aan de zuurstoftank</strong> (buiten), zodat de toevoer stopt.</li>
      <li>Alarmeer BHV / hulpdiensten conform het noodplan.</li>
    </ol>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Verplichte PBM's bij aan- en afkoppelen zuurstofcilinders</div>
  Draag altijd: <strong>veiligheidsschoenen</strong>, <strong>brandvertragende bovenkleding</strong> met lange mouwen (geen smeltend synthetisch materiaal) en schone <strong>lederen handschoenen</strong>.
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Preventiechecklist Fakkelbrand (SOL Emmen)$soltb$, $soltb$[{"text":"Alle cilinders staan volledig op de bodem van trolley/pallet/vulrek (hangen nooit)"},{"text":"Aansluitingen, afsluiters en koppelstukken zijn gecontroleerd en 100% vet- en olievrij"},{"text":"O-ring is intact en van het juiste zuurstofcompatibele materiaal (Viton / FKM)"},{"text":"Ik open en sluit zuurstofafsluiters altijd TRAAG om adiabatische compressie te voorkomen"},{"text":"Ik koppel NOOIT een cilinder of koppeling af waar nog druk op staat"},{"text":"Ik draag veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Fakkelbrand SOL Emmen (TE.b.SF.006-Emmen)$soltb$, $soltb$[{"question":"De belangrijkste gevaareigenschap van gasvormige zuurstof is dat het … is:","options":["Brandbaar","Cryogeen","Brandbevorderend","Inert"],"correct":2},{"question":"Welke oorzaken kunnen leiden tot een fakkelbrand bij zuurstof?","options":["Zuurstoftekort en een nieuwe Viton O-ring","Vet op de afsluiter en/of een lekkende afsluiter","Te langzaam openen van de afsluiter","Een te lage buitentemperatuur"],"correct":1},{"question":"Wat is bij SOL Emmen de juiste volgorde bij een zuurstoflekkage op het rek?","options":["1. Lekkende cilinder onder druk afkoppelen → 2. Hoofdafsluiter sluiten → 3. Druk aflaten","1. Sluit (traag) de hoofdafsluiter van het rek → 2. Laat de druk van het rek af → 3. Koppel de lekkende cilinder af","1. Water over het rek spuiten → 2. Snel verder vullen","1. Afblaas sluiten → 2. Pomp versnellen"],"correct":1},{"question":"Stelling: Bij adiabatische compressie (snel openen van afsluiters) verhoogt het risico op ontsteking en brand.","options":["Juist","Fout"],"correct":0},{"question":"Welke materialen kunnen hevig met zuurstof reageren?","options":["Beton en zuiver koper","Vetten, oliën, organisch afval en vervuilde Teflon","Alleen water","Stikstof en argon"],"correct":1},{"question":"Welke PBM's moeten verplicht gedragen worden bij het aan- en afkoppelen van zuurstofcilinders?","options":["Alleen een helm en oordoppen","Veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen","Synthetische fleecejas en katoenen tuinhandschoenen","Alleen een veiligheidsbril"],"correct":1}]$soltb$, 5);

  -- 3. Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)$soltb$,
      $soltb$Preventie van zuurstof-fakkelbranden (adiabatische compressie, Viton/FKM O-ringen, vetvrij werken) en de specifieke noodstop- en lekkageprocedure voor het afvulhok in SOL Tilburg.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-03.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-03.jpg$soltb$,
      'published',
      now(),
      3,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Preventie van zuurstof-fakkelbranden (adiabatische compressie, Viton/FKM O-ringen, vetvrij werken) en de specifieke noodstop- en lekkageprocedure voor het afvulhok in SOL Tilburg.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-03.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-03.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 3,
        estimated_duration_minutes = 15,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Zuurstof-afvulrek SOL Nederland$soltb$, $soltb$/toolbox-images/afvulrek-zuurstof.jpg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Oorzaken van een fakkelbrand (SF.006.e)$soltb$, $soltb$<p>Een fakkelbrand (steekvlam) bij het vullen van zuurstofcilinders ontstaat door <strong>lekkage + adiabatische compressie</strong> of door <strong>vervuiling</strong>:</p>
<ul>
  <li><strong>Vervuilde aansluitingen:</strong> Vetten, oliën, organisch vuil en vervuilde Teflon ontbranden spontaan in zuurstof onder druk.</li>
  <li><strong>O-ring fouten:</strong> Een beschadigde O-ring of een O-ring van ongeschikt materiaal (gebruik voor zuurstof uitsluitend <strong>Viton of FKM</strong>, netjes gescheiden opgeborgen).</li>
  <li><strong>Adiabatische compressie:</strong> Het snel openen of sluiten van afsluiters comprimeert zuurstof zó snel dat de temperatuur boven de ontbrandingstemperatuur schiet.</li>
  <li><strong>Hangende cilinders of onder druk afkoppelen:</strong> Cilinders moeten altijd volledig op de bodem van trolley/pallet staan; koppel nooit iets af onder druk.</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$Video: Zuurstof en organische vervuiling onder druk$soltb$, $soltb$https://www.youtube.com/watch?v=zFyqilT0ld0$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Specifieke Procedure SOL Tilburg: Lekkage & Fakkelbrand$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Procedure bij Zuurstoflekkage (SOL Tilburg — volgorde 1 t/m 4)</div>
  <ol>
    <li>Sluit <strong>TRAAG</strong> de hoofdafsluiter van de <strong>overige vulrekken</strong> (mits dit veilig kan).</li>
    <li>Druk op de <strong>noodknop (noodstop)</strong> zodat de zuurstofaanvoer stopt — het lekkende vulrek wordt hierdoor <strong>automatisch afgelaten</strong>.</li>
    <li><strong>Blijf op afstand</strong> tot het afblazen volledig is gestopt.</li>
    <li>Verhelp de lekkage of koppel de lekkende cilinder af.<br/><em>Heropstarten:</em> Draai eerst de hoofdafsluiter van het afgeblazen vulrek dicht → reset de noodstop → open <strong>TRAAG</strong> de vulafsluiter naar het vulrek.</li>
  </ol>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Procedure bij Calamiteit / Fakkelbrand (SOL Tilburg)</div>
  <ol>
    <li><strong>Verlaat direct het gebouw!</strong> Draai NIET aan de hoofdafsluiter van het brandende rek.</li>
    <li><strong>Druk op de noodknop buiten het afvulhok!</strong></li>
    <li>Indien dat niet mogelijk is: <strong>stop de pomp aan de zuurstoftank</strong>.</li>
  </ol>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist Zuurstof-afvulhok Tilburg$soltb$, $soltb$[{"text":"Alle prefilling checks zijn uitgevoerd; cilinders staan op de bodem van pallet/trolley"},{"text":"Koppelstukken komen schoon uit kast/lade en bevatten een gave Viton/FKM O-ring"},{"text":"Ik open vulafsluiters altijd TRAAG en koppel nooit onder druk af"},{"text":"Ik weet exact waar de noodknop buiten het afvulhok zit"},{"text":"Ik draag veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Fakkelbrand SOL Tilburg (TE.b.SF.006-Tilburg)$soltb$, $soltb$[{"question":"Wat is de belangrijkste gevaaraanduiding van zuurstof?","options":["Brandbaar","Cryogeen","Brandbevorderend","Inert"],"correct":2},{"question":"Welke oorzaken kunnen tot een fakkelbrand leiden?","options":["Zuurstoftekort","Vet op de afsluiter en/of een lekkende afsluiter","Gebruik van een gave Viton O-ring","Traag openen van de afsluiter"],"correct":1},{"question":"Wat is in SOL Tilburg de juiste volgorde (1 t/m 4) bij een zuurstoflekkage?","options":["1. Lekkende cilinder losdraaien → 2. Noodknop indrukken → 3. Overige rekken openen → 4. Weglopen","1. Sluit traag hoofdafsluiter overige rekken → 2. Druk op de noodknop (rek laat automatisch af) → 3. Blijf op afstand tot afblazen stopt → 4. Verhelp lekkage of koppel af","1. Reset noodstop → 2. Open vulafsluiter snel → 3. Controleer O-ring","1. Sluit afblaas → 2. Spuit water op het ventiel"],"correct":1},{"question":"Wat doe je in SOL Tilburg in geval van een daadwerkelijke fakkelbrand?","options":["De hoofdafsluiter van het brandende rek dichtdraaien","Het gebouw verlaten en op de noodknop buiten het afvulhok drukken","De brandende cilinder naar buiten rollen","Met water blussen op de afsluiter"],"correct":1},{"question":"Welke PBM's zijn verplicht bij het aan- en afkoppelen van zuurstofcilinders?","options":["Veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen","Alleen gehoorbescherming en een helm","Synthetische werkjas en nitril wegwerphandschoenen","Geen specifieke PBM's nodig"],"correct":0}]$soltb$, 6);

  -- 4. Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005$soltb$,
      $soltb$Drie fasen van CO₂ (EIGA Doc 23.06/18), verstikkingsgevaar, tankopslag, vullen op gewicht & tarracontrole, breekplaten en veilig werken met droogijs (-78 °C).$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-04.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-04.jpg$soltb$,
      'published',
      now(),
      4,
      14,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Drie fasen van CO₂ (EIGA Doc 23.06/18), verstikkingsgevaar, tankopslag, vullen op gewicht & tarracontrole, breekplaten en veilig werken met droogijs (-78 °C).$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-04.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-04.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 4,
        estimated_duration_minutes = 14,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 3 toestanden en gevaren van CO₂ (EIGA Doc 23.06/18)$soltb$, $soltb$<p>Kooldioxide (<strong>CO₂</strong>) is <strong>zwaarder dan lucht</strong> en komt afhankelijk van druk en temperatuur voor in drie vormen:</p>
<ul>
  <li><strong>Gasvormig</strong></li>
  <li><strong>Vloeibaar:</strong> bestaat alleen onder 31 °C én bij verhoogde druk</li>
  <li><strong>Vast ("droogijs"):</strong> ontstaat uit vloeibaar CO₂ onder <strong>4,18 bar</strong> en/of kouder dan <strong>-57 °C</strong> (droogijs heeft een temperatuur van <strong>-78 °C</strong>).</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Verstikkings- en blootstellingsgrenzen CO₂</div>
  Omgevingslucht bevat normaal ~400 ppm CO₂. De grenswaarde (TLV-TWA) is <strong>5.000 ppm (0,5%)</strong>.<br/>
  • Vanaf <strong>3%</strong> in de lucht wordt ademhalen merkbaar bemoeilijkt.<br/>
  • Vanaf <strong>10%</strong> treedt <strong>bewustzijnsverlies binnen 1 minuut</strong> op, gevolgd door verstikking en overlijden!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Opslagtanks & Vullen van CO₂-cilinders op gewicht$soltb$, $soltb$<h3>Opslag vloeibare CO₂</h3>
<ul>
  <li>Opslagtanks hebben een overdrukbeveiliging (~25 bar) én een <strong>lagedrukalarm (ca. 8–10 bar)</strong> om te voorkomen dat vloeibaar CO₂ in de tank of leidingen bevriest tot droogijs en verstoppingen veroorzaakt.</li>
  <li>Leidingdelen waar vloeistof tussen twee afsluiters opgesloten kan raken moeten voorzien zijn van een overdrukventiel; overhevelslangen moeten gezekerd zijn met een <strong>breekkabel (whipcheck)</strong>.</li>
</ul>
<h3>Cilinders vullen: ALTIJD op gewicht (nooit op druk!)</h3>
<ul>
  <li>CO₂ bevindt zich in de cilinder in zowel vloeibare als gasvorm; een manometer zegt niets over de vulgraad. Het vullen gebeurt op een geijkte weegschaal tot max. <strong>75% van de waterinhoud</strong> (vulfactor).</li>
  <li><strong>Tarracontrole:</strong> Cilinders moeten eerst leeg zijn (restgas aflaten) om de ingeslagen tarra te controleren. Is de tarra onleesbaar of wijkt het werkelijke leeggewicht af? <strong>Direct afkeuren!</strong></li>
  <li><strong>Breekplaat:</strong> Elke CO₂-afsluiter heeft een breekplaat tegen overvulling/overdruk. Knapt een breekplaat? Verlaat direct de ruimte tot de cilinder volledig leeg is.</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Droogijsproductie (SOL Emmen), transport & PBM's$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Droogijspers &amp; Bakken</h4>
    <ul>
      <li>De droogijspers werkt met hoge druk, bewegende delen en hogedruk-hydrauliek (meld olielekkages direct!).</li>
      <li>Droogijs (-78 °C) sublimeert continu tot koud CO₂-gas dat onderin bakken en ruimtes blijft hangen.</li>
      <li><strong>Buig NOOIT voorover in een droogijsbak!</strong> Let altijd op de CO₂-monitor en ventileer opslag-/transportruimtes.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Verplichte PBM's</h4>
    <ul>
      <li><strong>CO₂-cilinders vullen:</strong> Veiligheidsschoenen en werkkleding met <strong>lange mouwen</strong>.</li>
      <li><strong>Droogijsproductie &amp; overscheppen:</strong> Veiligheidsbril, gehoorbescherming, lange mouwen en <strong>cryogene handschoenen</strong> (-78 °C geeft directe bevriezingswonden!).</li>
    </ul>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig werken met CO₂ & Droogijs$soltb$, $soltb$[{"text":"Restgas is afgelaten en het werkelijke leeggewicht klopt met de leesbaar ingeslagen tarra"},{"text":"Ik vul CO₂-cilinders uitsluitend op gewicht op een gekeurde weegschaal (nooit op druk)"},{"text":"De breekplaat op de cilinderafsluiter is gecontroleerd en intact"},{"text":"De CO₂-monitor in de ruimte is actief en de ruimte is goed geventileerd"},{"text":"Bij droogijs draag ik cryogene handschoenen, lange mouwen, bril en gehoorbescherming en buig ik nooit in de bak"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Kooldioxide & Droogijs (TE.b.SF.005)$soltb$, $soltb$[{"question":"De belangrijkste gevaareigenschap van kooldioxide (CO₂) is dat het … is:","options":["Brandbaar","Brandbevorderend","Verstikkend","Explosief"],"correct":2},{"question":"Stelling: Kooldioxide is zwaarder dan lucht.","options":["Juist (het hoopt zich op in lage ruimtes en droogijsbakken)","Fout"],"correct":0},{"question":"Hoe wordt het vulproces van CO₂-cilinders gecontroleerd?","options":["Uitsluitend met een manometer op einddruk","Op gewicht (na controle van de tarra op een lege cilinder), omdat CO₂ vloeibaar en gasvormig in de cilinder zit","Op temperatuur van de cilinderwand","CO₂ mag in iedere willekeurige gascilinder op druk worden gevuld"],"correct":1},{"question":"Waarom zijn CO₂-opslagtanks voorzien van een lagedrukalarm (ca. 8–10 bar)?","options":["Om vorming van vast droogijs en verstopping in tank/leidingen te voorkomen","Om brand te voorkomen","Omdat CO₂ anders ontleedt in zuurstof","Alleen voor het bestellen van een nieuwe vracht"],"correct":0},{"question":"Vanaf welke CO₂-concentratie in de omgevingslucht wordt de ademhaling al duidelijk bemoeilijkt?","options":["Vanaf 400 ppm","Vanaf 3% (en vanaf 10% treedt binnen 1 minuut bewustzijnsverlies op)","Pas boven 50%","CO₂ heeft geen invloed op ademhaling"],"correct":1},{"question":"Welke risico's treden op bij het overscheppen, opslaan en transporteren van droogijs?","options":["Brand en zuurstofverrijking","Cryogene brandwonden (-78 °C), zuurstoftekort en verstikking","Alleen geluidsoverlast","Elektrocutie"],"correct":1},{"question":"Welke PBM's zijn verplicht bij de droogijsproductie (SOL Emmen)?","options":["Alleen veiligheidsschoenen","Veiligheidsbril, gehoorbescherming, lange mouwen en cryogene handschoenen","Alleen nitril handschoenen en korte mouwen","Ademluchttoestel en lashelm"],"correct":1}]$soltb$, 5);

  -- 5. Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a$soltb$,
      $soltb$Eigenschappen en verstikkingsrisico's van stikstof (N₂) en argon (Ar) conform EIGA Doc 23.05/18, veilige zuurstofgrenzen (19–23%), cryogene opslag en PBM's voor cilinders en dewars.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-05.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-05.jpg$soltb$,
      'published',
      now(),
      5,
      12,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Eigenschappen en verstikkingsrisico's van stikstof (N₂) en argon (Ar) conform EIGA Doc 23.05/18, veilige zuurstofgrenzen (19–23%), cryogene opslag en PBM's voor cilinders en dewars.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-05.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-05.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 5,
        estimated_duration_minutes = 12,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Stikstof (N₂) en Argon (Ar) in onze omgevingslucht$soltb$, $soltb$<p>Droge lucht bestaat uit <strong>78% Stikstof (N₂)</strong>, <strong>21% Zuurstof (O₂)</strong> en <strong>1% Argon (Ar)</strong>.</p>
<ul>
  <li>Inerte gassen zijn <strong>kleurloos, reukloos en smaakloos</strong>.</li>
  <li>Ze zijn niet brandbaar, niet giftig en niet brandbevorderend.</li>
  <li><strong>Stikstof (N₂)</strong> is op kamertemperatuur ongeveer even zwaar / iets lichter dan lucht; <strong>Argon (Ar)</strong> is duidelijk zwaarder dan lucht.</li>
  <li>Wanneer vloeibare stikstof of argon verdampt, is het koude gas <strong>veel zwaarder dan lucht</strong>: het vormt een dikke, trage wolk die zich ophoopt in putten en sleuven.</li>
</ul>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Het stille gevaar: Verstikking & Cryogene koude$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Je ruikt of merkt zuurstoftekort NIET!</div>
  Inerte gassen verdringen zuurstof zonder enige geur, prikkeling of benauwdheid vooraf. Onder <strong>19% zuurstof</strong> is een ruimte onveilig; bij ernstig zuurstoftekort verlies je binnen enkele ademhalingen het bewustzijn!
</div>
<ul>
  <li><strong>Besloten ruimtes &amp; tanks:</strong> Alleen betreden met een geldige <strong>werkvergunning</strong> en zuurstofmeting tussen <strong>19% en 23% O₂</strong> (streefwaarde ~21%).</li>
  <li><strong>Cryogene risico's (vloeibaar N₂ / Ar):</strong> Extreem lage temperatuur veroorzaakt directe bevriezingswonden op huid/ogen, longschade bij inademen van koude damp, én het <strong>bros worden van materialen</strong> (zoals gewoon koolstofstaal).</li>
  <li><strong>Cilinders:</strong> Inwendig vocht veroorzaakt corrosie (barstgevaar onder druk). Niet-aangesloten cilinders altijd vastzetten en voorzien van beschermkap.</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Verplichte PBM's bij Inerte Gassen$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Cilinders vullen (N₂ / Ar)</h4>
    <ul>
      <li>Veiligheidsschoenen</li>
      <li>Werkkleding met lange mouwen</li>
      <li>Werkhandschoenen (anti-impact / leder)</li>
      <li>Veiligheidsbril / gehoorbescherming bij afblazen</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Dewars / vaatjes vloeibare stikstof</h4>
    <ul>
      <li><strong>Gezichtsmasker / gelaatsscherm</strong></li>
      <li><strong>Cryogene handschoenen</strong> (ruim passend)</li>
      <li><strong>Lange mouwen</strong> en lange broekspijpen over de schoenen</li>
      <li><strong>Veiligheidsschoenen</strong></li>
    </ul>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig werken met Stikstof & Argon$soltb$, $soltb$[{"text":"De werkruimte is goed geventileerd (zuurstofgehalte minimaal 19%)"},{"text":"Bij vrijkomende koude dampwolk blijf ik buiten de wolk en betreed ik geen putten of kelders"},{"text":"Bij het vullen van dewars draag ik gelaatsscherm, cryogene handschoenen, lange mouwen en veiligheidsschoenen"},{"text":"Niet-aangesloten cilinders staan vastgezet en zijn voorzien van een beschermkap"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Inerte Gassen (TE.a.SF.007)$soltb$, $soltb$[{"question":"Wat is de belangrijkste gevaareigenschap van inerte gassen (stikstof en argon)?","options":["Brandbaar","Giftig","Brandbevorderend","Verstikkend (verdringt zuurstof)"],"correct":3},{"question":"Stelling: Je kunt het ruiken wanneer de omgevingslucht te veel stikstof of argon bevat.","options":["Juist","Fout — inerte gassen zijn volledig kleurloos, reukloos en smaakloos"],"correct":1},{"question":"Welke risico's ontstaan bij het vrijkomen van cryogene (vloeibare) inerte gassen?","options":["Zuurstofverrijking en zelfontbranding","Bros worden van materialen, bevriezing en verstikking","Giftige rookontwikkeling","Geen enkel risico"],"correct":1},{"question":"Welke eigenschappen horen allemaal bij stikstof (N₂)?","options":["Smaakloos, kleurloos, reukloos, inert en ongeveer even zwaar als lucht","Brandbaar, prikkelend en veel zwaarder dan lood","Giftig en brandbevorderend","Groen van kleur en zoet van geur"],"correct":0},{"question":"Welke PBM's moeten verplicht gedragen worden bij het vullen van dewars met vloeibare stikstof?","options":["Alleen een veiligheidshesje","Gezichtsmasker (gelaatsscherm), cryogene handschoenen, lange mouwen en veiligheidsschoenen","Korte mouwen en katoenen handschoenen","Alleen oordoppen"],"correct":1},{"question":"Stelling: Het minimum percentage zuurstof voor een veilige werkomgeving is 19%.","options":["Juist (veilige zone is 19% – 23% O₂)","Fout, 12% is ook voldoende"],"correct":0}]$soltb$, 5);

  -- 6. Brandbare Gassen en Mengsels (ATEX-vulbox)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Brandbare Gassen en Mengsels (ATEX-vulbox)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Brandbare Gassen en Mengsels (ATEX-vulbox)$soltb$,
      $soltb$Veilig aansluiten, lektesten, verdunnen (< 4%), 3× spoelen, analysevolgorde en gecontroleerd afblazen via reduceer PCV104 bij waterstof, ethyleen, Formeer en Weldmix RVS H.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-06.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-06.jpg$soltb$,
      'published',
      now(),
      6,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Veilig aansluiten, lektesten, verdunnen (< 4%), 3× spoelen, analysevolgorde en gecontroleerd afblazen via reduceer PCV104 bij waterstof, ethyleen, Formeer en Weldmix RVS H.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-06.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-06.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 6,
        estimated_duration_minutes = 15,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Welke brandbare gassen & mengsels vullen wij?$soltb$, $soltb$<p>In het ATEX-vulhok werken we met zuivere brandbare gassen en mengsels met inerte gassen:</p>
<ul>
  <li><strong>Zuivere brandbare gassen:</strong> Waterstof (H₂) en Ethyleen (C₂H₄)</li>
  <li><strong>Formeer:</strong> Waterstof in Stikstof (H₂ / N₂)</li>
  <li><strong>Weldmix RVS H:</strong> Waterstof in Argon (H₂ / Ar)</li>
  <li><strong>5% Ethyleen in Stikstof</strong></li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Extreem brand- en explosiegevaar (ATEX-zone = 100% vonkvrij!)</div>
  • Een hogedruklekkage van waterstof kan <strong>spontaan ontbranden</strong> en geeft een <strong>onzichtbare vlam</strong>!<br/>
  • Mengsels met lucht of zuurstof zijn explosief.<br/>
  • Statische elektriciteit is al een ontstekingsbron: breng <strong>NOOIT niet-ATEX gereedschap of apparatuur</strong> (zoals telefoons of warmtepistolen) in het formeerhok!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Het 5-stappen vulprotocol voor brandbare mengsels$soltb$, $soltb$<ol>
  <li><strong>Stap 1 — Lektest op ~100 bar inert gas:</strong> Cilinders staan op de bodem (nooit hangen). Open bij een pakket afsluiter <strong>V126</strong> op de manifold. Zet de vulleidingen op ca. <strong>100 bar</strong> met <strong>Argon</strong> (voor Weldmix RVS H) of <strong>Stikstof</strong> (overige mengsels). Controleer elke aansluiting met de <strong>gaslekzoeker</strong> en laat daarna de druk van het rek af.</li>
  <li><strong>Stap 2 — Verspreiden, verdunnen (&lt; 4%) en aflaten:</strong> Open alle cilinder-/pakketafsluiters zodat restgas zich verspreidt. Controleer nogmaals of alle kranen open staan! Verdun met inert gas tot het percentage brandbaar gas <strong>lager is dan 4%</strong> (volgens tabel) en laat pas dan af via aflaat <strong>V120</strong>. Sluit V120 weer.</li>
  <li><strong>Stap 3 — Minimaal 3× spoelen:</strong> Spoel <strong>2× met min. 5 bar</strong> inert gas (N₂ voor Formeer/Ethyleen; Ar voor Weldmix RVS H) en een <strong>3e keer met min. 5 en max. 10 bar</strong>.</li>
  <li><strong>Stap 4 — Analyseren in vaste volgorde (bij max. 10 bar!):</strong>
    <ul>
      <li>Eerst op <strong>ppm water (Shaw)</strong> en <strong>ppm CO₂ (buisje)</strong></li>
      <li>Pas daarna op <strong>ppm zuurstof (Teledyne)</strong> — <em>NOOIT andersom i.v.m. explosiegevaar van brandbaar gas met zuurstof!</em></li>
      <li>Waarde te hoog? Opnieuw spoelen (5–10 bar) en opnieuw analyseren tot conform.</li>
    </ul>
  </li>
  <li><strong>Stap 5 — Vullen &amp; regel bij te veel H₂ / Ethyleen:</strong> Heb je per ongeluk te veel waterstof of ethyleen gevuld? <strong>Eerst bijmengen met inert gas (verdunnen)</strong> voordat je afblaast!</li>
</ol>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Kritische regel afblazen: grens van 4% — Reduceer PCV104</div>
  • Alleen bij <strong>&lt; 4%</strong> brandbaar gas mag je aflaten via de gewone aflaat (V120).<br/>
  • Zolang waterstof of ethyleen <strong>&gt; 4%</strong> is (en bij zuivere H₂ / ethyleen ALTIJD): uitsluitend afblazen via <strong>reduceer PCV104</strong>!
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Handelen bij lekkage of calamiteit in het ATEX-hok$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Bij lekkage</h4>
    <ol>
      <li>Sluit de hoofdafsluiter van het vulrek (indien veilig mogelijk); bij een pakket: sluit het pakket.</li>
      <li>Laat het rek veilig af.</li>
      <li>Controleer afsluiter en O-ring; sluit een non-conforme cilinder + individuele toevoer af.</li>
    </ol>
  </div>
  <div class="sol-card">
    <h4>Bij calamiteit / brand</h4>
    <ol>
      <li>Sluit indien veilig mogelijk de hoofdafsluiter van het vulrek aan de muur en <strong>verlaat direct de vulbox</strong>!</li>
      <li>Lukt dat niet: sluit buiten de gastoevoer van het brandbare gas (en inert gas) en <strong>verlaat direct het gebouw</strong>!</li>
    </ol>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Vullen in de ATEX-vulbox$soltb$, $soltb$[{"text":"Geen niet-ATEX apparatuur meegenomen en alle cilinders staan stabiel op de bodem"},{"text":"Lektest op ~100 bar inert gas uitgevoerd met gaslekzoeker (bij pakket V126 open)"},{"text":"Restgas verspreid over alle open cilinders en verdund tot < 4% vóór aflaten via V120"},{"text":"Minimaal 3× gespoeld met het juiste inerte gas (laatste spoeling 5–10 bar)"},{"text":"Analyse bij max. 10 bar in juiste volgorde: eerst H₂O (Shaw) & CO₂, daarna pas O₂ (Teledyne)"},{"text":"Bij > 4% H₂/ethyleen wordt uitsluitend afgeblazen via reduceer PCV104"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Brandbare Gassen & Mengsels$soltb$, $soltb$[{"question":"Tot onder welk percentage moet brandbaar restgas eerst met inert gas worden verdund voordat je via aflaat V120 mag aflaten?","options":["Onder 20%","Onder 10%","Onder 4%","Verdunnen is niet nodig"],"correct":2},{"question":"Hoe vaak moet je minimaal spoelen bij brandbare gasmengsels en met welke druk bij de laatste spoeling?","options":["1 keer met 50 bar","Minimaal 3 keer (2× min. 5 bar + 1× tussen 5 en max. 10 bar)","2 keer met 30 bar","Alleen nieuwe cilinders worden gespoeld"],"correct":1},{"question":"Wat is de verplichte analysevolgorde na het spoelen (bij max. 10 bar)?","options":["Eerst zuurstof (Teledyne), daarna pas vocht","Eerst ppm water (Shaw) en CO₂ (buisje), en daarna pas ppm zuurstof (Teledyne)","Alleen druk meten","Volgorde maakt niet uit"],"correct":1},{"question":"Wat moet je doen als er meer dan 4% waterstof of ethyleen aanwezig is en er afgeblazen moet worden?","options":["Direct vol open via aflaat V120","Eerst bijmengen/verdunnen met inert gas en bij > 4% uitsluitend afblazen via reduceer PCV104","De koppeling losdraaien","Met perslucht doorspoelen"],"correct":1}]$soltb$, 5);

  -- 7. Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)$soltb$,
      $soltb$Volledig overzicht van lekkage- en noodprocedures per installatie in SOL Tilburg: Zuurstof, Lucht Booster (SM-rek), Balans/Weldar, CO₂, Lachgas, 2-componenten mengsels, Dewars en ATEX-hok.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-07.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-07.jpg$soltb$,
      'published',
      now(),
      7,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Volledig overzicht van lekkage- en noodprocedures per installatie in SOL Tilburg: Zuurstof, Lucht Booster (SM-rek), Balans/Weldar, CO₂, Lachgas, 2-componenten mengsels, Dewars en ATEX-hok.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-07.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-07.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 7,
        estimated_duration_minutes = 15,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Basisregels vóór, tijdens en na elk vulproces$soltb$, $soltb$<ul>
  <li>Cilinders staan <strong>altijd op de bodem</strong> van trolley of pallet (nooit hangen aan knik-armen of serpentines).</li>
  <li><strong>Koppel NOOIT iets af waar druk op staat.</strong></li>
  <li>Voer alle prefilling checks uit en gebruik uitsluitend de juiste, schone O-ringen uit hun eigen gescheiden opbergvak.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Belangrijke kwaliteitsregel bij 2-componenten mengsels (O₂ / Ar / CO₂)</div>
  Treedt er tijdens het vullen van een 2-componenten gasmengsel een lekkage op? Dan moet het rek na herstel <strong>volledig opnieuw worden gevuld</strong>, omdat je door de lekkage de exacte mengverhouding niet meer kent!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Overzicht Acties per Vulstation (SOL Tilburg)$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Installatie / Gas</th>
        <th>Bij Lekkage</th>
        <th>Bij Calamiteit</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Zuurstof (O₂)</strong></td>
        <td>1. Sluit TRAAG hoofdafsluiter overige rekken<br/>2. Druk noodstop in (rek laat automatisch af)<br/>3. Blijf op afstand tot afblazen stopt<br/>4. Verhelp lekkage / koppel af</td>
        <td>1. Verlaat het gebouw en druk noodstop in!<br/>2. Indien niet mogelijk: stop pomp aan de tank.</td>
      </tr>
      <tr>
        <td><strong>Lucht Booster (SM-rek)</strong></td>
        <td>Stop booster → sluit hoofdafsluiter → sluit cilinders aan manifold → laat rek af → controleer O-ring/knik-arm.</td>
        <td>Stop booster → sluit afsluiter <strong>V306</strong> (of hoofdafsluiter indien veilig) → verlaat het gebouw!</td>
      </tr>
      <tr>
        <td><strong>Lucht Balans &amp; Weldar (Ar/He)</strong></td>
        <td>Sluit hoofdafsluiter vulrek → sluit cilinderafsluiters → laat rek af via aflaat → controleer O-ring.</td>
        <td>Sluit hoofdafsluiters vulrekken (of paneelafsluiter) → verlaat gebouw → stop pomp aan tank!</td>
      </tr>
      <tr>
        <td><strong>CO₂ &amp; Lachgas (N₂O)</strong></td>
        <td>Druk op <strong>stopknop</strong> → sluit cilinderafsluiter → laat vulslang af → controleer O-ring/koppelstuk.</td>
        <td>Druk <strong>noodstop op vulunit</strong> in → verlaat gebouw → zo nodig pomp aan CO₂-/lachgastank stoppen.</td>
      </tr>
      <tr>
        <td><strong>2-Comp. Mengsels (O₂/Ar/CO₂)</strong></td>
        <td>Sluit hoofdafsluiter rek → laat rek langzaam af → herstel O-ring/cilinder → <strong>volledig opnieuw vullen!</strong></td>
        <td>Sluit hoofdafsluiters (of paneel) → verlaat gebouw → stop pomp aan tank!</td>
      </tr>
      <tr>
        <td><strong>Dewars N₂ &amp; O₂</strong></td>
        <td>Sluit afsluiter van de tank → trek koppeling tussen dewar en vulslang aan met baco/sleutel.</td>
        <td><strong>N₂:</strong> Sluit tankafsluiter (let op koude &amp; verstikking).<br/><strong>O₂:</strong> Druk noodstop vulunit in → hoofdschakelaar uit → sluit dewar-/tankafsluiter.</td>
      </tr>
      <tr>
        <td><strong>Brandbare mengsels (ATEX)</strong></td>
        <td>Sluit hoofdafsluiter vulrek (bij pakket: sluit pakket) → laat rek af via aflaat → herstel aansluiting.</td>
        <td>Sluit hoofdafsluiter aan muur → verlaat vulbox! Anders gastoevoer brandbaar + inert gas sluiten → verlaat gebouw!</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Noodvoorzieningen op mijn werkplek$soltb$, $soltb$[{"text":"Ik weet per vulstation waar de hoofdafsluiter, aflaat en noodstop zitten"},{"text":"Bij Lucht Booster weet ik waar afsluiter V306 zich bevindt"},{"text":"Ik weet buiten bij de opslagtanks hoe de pompen in nood gestopt worden"},{"text":"Na lekkage bij een 2-componenten mengsel vul ik de batch altijd volledig opnieuw"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Lekkages & Calamiteiten Tilburg$soltb$, $soltb$[{"question":"Waarom moet een rek met een 2-componenten gasmengsel (bijv. O₂/Ar/CO₂) na een lekkage altijd opnieuw gevuld worden?","options":["Omdat de cilinders te koud zijn geworden","Omdat door de lekkage de exacte mengverhouding niet meer bekend/gegarandeerd is","Dat hoeft alleen bij stikstof","Omdat de O-ring anders krimpt"],"correct":1},{"question":"Welke afsluiter sluit je bij een calamiteit op de Lucht Booster (SM-rek) nadat je de booster stopt?","options":["Afsluiter V120","Afsluiter V306 (en verlaat het gebouw)","Reduceer PCV104","Alleen de afblaasklep"],"correct":1},{"question":"Wat doe je bij een lekkage tijdens het vullen van CO₂ of Lachgas (N₂O)?","options":["Direct onder druk de vulslang loskoppelen","Stop het vullen met de stopknop → sluit de cilinderafsluiter → laat de vulslang af → controleer afsluiter en O-ring","Doorvullen tot het sissen stopt","Water over de koppeling gieten"],"correct":1},{"question":"Wat geldt ALTIJD bij elk vulrek voor het afkoppelen?","options":["Snel losdraaien met een hamer","Koppel nooit iets af waar nog druk op staat","Alleen bij zuurstof drukloos maken, bij overige gassen niet nodig","Cilinders altijd aan de serpentine laten hangen"],"correct":1}]$soltb$, 4);

  -- 8. Extra Instructie Ammoniumnitraattank (Na Ongeval)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Extra Instructie Ammoniumnitraattank (Na Ongeval)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Extra Instructie Ammoniumnitraattank (Na Ongeval)$soltb$,
      $soltb$Veiligheidsinstructie naar aanleiding van het ongeval bij de ammoniumnitraat-opslagtank: verplichte PBM's (helm met vizier) en veilige 5-staps ontstoppingsprocedure met blinde dop.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
      'published',
      now(),
      8,
      8,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Veiligheidsinstructie naar aanleiding van het ongeval bij de ammoniumnitraat-opslagtank: verplichte PBM's (helm met vizier) en veilige 5-staps ontstoppingsprocedure met blinde dop.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 8,
        estimated_duration_minutes = 8,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Aanleiding: Leren van het ongeval bij de nitraattank$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Wat is er gebeurd?</div>
  Bij het opstarten van de plant zat de nitraatleiding verstopt (laag-laag niveau smeltbak). Hiervoor moest de beschermbak onder de nitraattank worden verwijderd om de leiding te ontstoppen. Tijdens de werkzaamheden schoot de bak uit de handen en ging het kogelkraantje open, waardoor <strong>heet ammoniumnitraat</strong> vrijkwam met <strong>brandwonden aan beide handen</strong> tot gevolg.
</div>
<p>Om herhaling uit te sluiten gelden aangescherpte PBM-eisen en een vaste borging met een <strong>blinde dop</strong> op het ontstoppingsafsluitertje.</p>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Verplichte PBM's & 5-staps Procedure Ontstoppen$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Verplichte PBM's bij werken aan de opslagtank ammoniumnitraat</div>
  Tijdens het oplossen van storingen en bij alle werkzaamheden aan de ammoniumnitraattank zijn verplicht:<br/>
  • <strong>Helm met volledig gelaatsvizier (gezichtsbescherming)</strong><br/>
  • <strong>Hitte-/chemisch bestendige handschoenen</strong><br/>
  • <strong>Werkkleding met lange mouwen</strong> en veiligheidsschoenen
</div>
<h3>Vastgestelde procedure bij verstopte geïsoleerde nitraatleiding</h3>
<ol>
  <li><strong>Verwijder de beschermbak</strong> gecontroleerd onder de nitraattank.</li>
  <li><strong>Verwijder voorzichtig de blinde dop</strong> van het ontstoppingsafsluitertje.</li>
  <li><strong>Maak de nitraatleiding schoon</strong> (verwijder het gestolde/vaste ammoniumnitraat).</li>
  <li><strong>Plaats direct de blinde dop opnieuw</strong> op het ontstoppingsafsluitertje (voorkomt onbedoeld uitstromen als het kogelkraantje geraakt wordt!).</li>
  <li><strong>Monteer de beschermbak</strong> weer onder de nitraattank.</li>
</ol>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Werken aan de ammoniumnitraattank$soltb$, $soltb$[{"text":"Ik draag mijn helm met volledig vizier, handschoenen en lange mouwen vóór aanvang"},{"text":"De beschermbak wordt gecontroleerd verwijderd zonder het kogelkraantje te raken"},{"text":"Na het reinigen van de nitraatleiding plaats ik ALTIJD eerst de blinde dop terug op het afsluitertje"},{"text":"Pas nadat de blinde dop vastzit, monteer ik de beschermbak weer terug"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Instructie Ammoniumnitraattank$soltb$, $soltb$[{"question":"Welke PBM's zijn verplicht bij het oplossen van problemen aan de opslagtank ammoniumnitraat?","options":["Alleen een veiligheidsbril","Helm met gezichtsbescherming (vizier), handschoenen en lange mouwen","Alleen gehoorbescherming","Korte mouwen zodat je vrijer kunt bewegen"],"correct":1},{"question":"Welke technische beveiliging moet na het schoonmaken van de nitraatleiding ALTIJD teruggeplaatst worden vóórdat de beschermbak weer wordt gemonteerd?","options":["Een plastic zakje","De blinde dop op het ontstoppingsafsluitertje","Een stuk tape","Geen, het kogelkraantje alleen is voldoende"],"correct":1},{"question":"Waardoor ontstond het letsel tijdens het eerdere incident bij de nitraattank?","options":["Door koude stikstof","De beschermbak schoot uit de handen waardoor het kogelkraantje openging en heet nitraat vrijkwam","Door een elektrische schok","Door vallen van een trap"],"correct":1}]$soltb$, 4);

  -- 9. Prefilling Checks — Controle vóór het Vullen (SF.017)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Prefilling Checks — Controle vóór het Vullen (SF.017)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Prefilling Checks — Controle vóór het Vullen (SF.017)$soltb$,
      $soltb$Systematische controle van PBM's, afsluiters, koperen serpentines, buitendraad, koppelstukken, pakketleidingen en cilinderconditie (GMP, kleurcode, keurdatum en werkdruk) vóór elke vulling.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-09.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-09.jpg$soltb$,
      'published',
      now(),
      9,
      14,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Systematische controle van PBM's, afsluiters, koperen serpentines, buitendraad, koppelstukken, pakketleidingen en cilinderconditie (GMP, kleurcode, keurdatum en werkdruk) vóór elke vulling.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-09.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-09.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 9,
        estimated_duration_minutes = 14,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom Prefilling Checks? Veiligheid & GMP$soltb$, $soltb$<p>Niet-opgemerkte vervuiling, beschadigde draad, versleten O-ringen en lekkages behoren tot de belangrijkste oorzaken van ongevallen bij het afvullen van gassen. Daarnaast vereist <strong>Good Manufacturing Practice (GMP)</strong> voor medicinale en voedingsgassen een strikte beheersing:</p>
<ul>
  <li><strong>PBM's &amp; werkkleding:</strong> Draag altijd je PBM's; kleding en handschoenen moeten <strong>gewassen, schoon en olie-/vetvrij</strong> zijn.</li>
  <li><strong>Orde op het vulstation:</strong> Houd vulstation en opslag netjes, gebruik het juiste vulstation en houd <strong>volle cilinders strikt gescheiden van lege cilinders</strong>.</li>
  <li><strong>Nooit hangende cilinders:</strong> Cilinders moeten te allen tijde op de bodem van trolley/vulrek staan. Niet OK? <strong>Niet vullen en direct melden bij de productieleider!</strong></li>
</ul>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Acceptatiecriteria Aansluitingen & Leidingen$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Onderdeel</th>
        <th>Eis (Aanvaardbaar)</th>
        <th>Actie bij Afwijking (Onaanvaardbaar)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Cilinderafsluiter</strong></td>
        <td>Juiste type, onbeschadigd, schoon, vrij van olie/vet.</td>
        <td><strong>Afkeuren</strong> (Non-Conform markeren, niet vullen).</td>
      </tr>
      <tr>
        <td><strong>Koperen aansluitingen (serpentines)</strong></td>
        <td>Hangen spanningsvrij in hun oorspronkelijke vorm.</td>
        <td><strong>Niet zelf terugbuigen!</strong> Niet gebruiken en via productieleider/TD door een monteur laten herstellen.</td>
      </tr>
      <tr>
        <td><strong>Buitendraad</strong></td>
        <td>Schoon (geen olie/vet) en onbeschadigde schroefdraad.</td>
        <td><strong>Buiten gebruik stellen</strong> (Non-Conform).</td>
      </tr>
      <tr>
        <td><strong>Koppelstukken</strong></td>
        <td>Schoon, correcte draad, <strong>recht pennetje</strong> en <strong>intacte O-ring</strong> (geen hoekje eruit!).</td>
        <td><strong>Inleveren bij TD</strong> (Non-Conform). Een O-ring met zelfs het kleinste hoekje eruit NOOIT gebruiken!</td>
      </tr>
      <tr>
        <td><strong>Pakketleidingen</strong></td>
        <td>Oorspronkelijke vorm, goed vastgezet. Let op: bij een pakket is er één centraal afvulpunt; lekkages hoor je vaak pas tijdens vullen → controleer met lekspray!</td>
        <td><strong>Non-Conform markeren</strong> en aanleveren bij TD.</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Beoordeling Cilinderconditie & Verplichte Eindchecks$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Uiterlijke staat cilinder</h4>
    <ul>
      <li><strong>Naar 'te vullen':</strong> Onberispelijk, enkel licht stof of minimale lijmresten.</li>
      <li><strong>Reconditioneren:</strong> Veel lijmresten, beschadigde stickers/seals, lichte tot matige roest of verfbeschadiging.</li>
      <li><strong>Non-Conform / Keur markeren:</strong> Sterke corrosie, deuken/schade of buiten keurdatum.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>4 Verplichte cilindercontroles</h4>
    <ul>
      <li><strong>Labels:</strong> Conform verpakkingsvoorschrift → niet OK? Herstellen!</li>
      <li><strong>Kleurcode schouder/body:</strong> Conform voorschrift → niet OK? Afkeur (NC)!</li>
      <li><strong>Keurdatum:</strong> Geldig (Ramses blokkeert verlopen cilinders) → niet OK? Afkeur (geel label)!</li>
      <li><strong>Vuldruk &le; Werkdruk cilinder:</strong> Niet OK? Direct afkeur (NC)!</li>
    </ul>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Prefilling Checks vóór start vulling$soltb$, $soltb$[{"text":"Mijn werkkleding en handschoenen zijn schoon, olie- en vetvrij"},{"text":"Keurdatum, kleurcodering en maximale werkdruk van elke cilinder zijn gecontroleerd"},{"text":"Cilinderafsluiters, buitendraad, koppelstukken (recht pennetje) en O-ringen zijn 100% gaaf en vetvrij"},{"text":"Koperen serpentines en pakketleidingen zijn in originele vorm en cilinders staan op de bodem"},{"text":"Volle en lege cilinders staan duidelijk gescheiden op het vulstation"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Prefilling Checks (Officiële SOL Test)$soltb$, $soltb$[{"question":"Wat is een belangrijke oorzaak van veel ongevallen bij het afvullen van gassen?","options":["Te schoon gereedschap","Niet-opgemerkte vervuiling en lekkages","Het splitsen van volle en lege cilinders","Het controleren van de keurdatum"],"correct":1},{"question":"Waarom moeten je werkkleding en handschoenen schoon zijn?","options":["Alleen omdat dat netter staat voor bezoekers","Vanwege veiligheid (vet en organisch afval kunnen een ongeval veroorzaken) én omdat GMP dit voorschrijft","Alleen in de zomer","Dat is niet verplicht bij technische gassen"],"correct":1},{"question":"Er is een heel klein hoekje uit een O-ring. Mag je deze nog gebruiken?","options":["Nee, absoluut niet — direct vervangen","Ja, als het een klein hoekje is wel"],"correct":0},{"question":"De koperen serpentines hangen verbogen en zijn niet meer in hun originele vorm. Wat doe je?","options":["Ik buig ze zelf snel even terug en ga afvullen","Ik gebruik deze aansluiting niet en meld het zodat een monteur/TD dit vakkundig repareert"],"correct":1},{"question":"Waarop moet je extra letten bij het afvullen van een cilinderpakket?","options":["Een pakket heeft één centraal afvulpunt en onderlinge leidingen; let tijdens afvullen scherp op hoorbare lekkages en controleer met spray","Bij een pakket hoef je nooit op lekkages te letten","Pakketten hebben geen werkdruk"],"correct":0}]$soltb$, 5);

  -- 10. Spoelen van Cilinders en Pakketten (Emmen & Tilburg)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Spoelen van Cilinders en Pakketten (Emmen & Tilburg)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Spoelen van Cilinders en Pakketten (Emmen & Tilburg)$soltb$,
      $soltb$Waarom en hoe we spoelen (RPV, nieuw/herkeurd, stijgbuizen gaskant vs. liggend, CO₂-spoelgewichten, analyse bij max. 10 bar) inclusief de volledige spoeltabellen voor SOL Tilburg én SOL Emmen.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-10.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-10.jpg$soltb$,
      'published',
      now(),
      10,
      16,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Waarom en hoe we spoelen (RPV, nieuw/herkeurd, stijgbuizen gaskant vs. liggend, CO₂-spoelgewichten, analyse bij max. 10 bar) inclusief de volledige spoeltabellen voor SOL Tilburg én SOL Emmen.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-10.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-10.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 10,
        estimated_duration_minutes = 16,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom spoelen? Gouden principes$soltb$, $soltb$<p>Onvoldoende spoelen leidt direct tot <strong>afkeur, klantklachten, extra lab- en transportkosten en reputatieschade</strong>. Bij medicinale gassen is minimaal 3× spoelen bovendien een <strong>wettelijke eis</strong>.</p>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Gouden regel: Vaker met kleine hoeveelheden!</div>
  <strong>"3× een beetje" werkt — "1× de drievoudige hoeveelheid" NIET!</strong><br/>
  Bij elke afzonderlijke spoel- en aflaatbeurt worden aanwezige onzuiverheden en vocht meegenomen. Bij gasvormige producten geldt: <strong>laatste spoelbeurt altijd max. 10 bar</strong>, daarna analyseren en zo nodig herhalen tot het gas conform is (noteer het resultaat voor elk rek/pakket!).
</div>
<ul>
  <li><strong>Blauw label / blauwe tape (= nieuw of herkeurd):</strong> Cilinder bevat nog omgevingslucht of stikstof → <strong>vaker spoelen</strong> en bij stijgbuizen voorbehandelen met stikstof.</li>
  <li><strong>RPV-afsluiter (restdukventiel) in gebruik:</strong> Bevat al het juiste restgas → bij diverse AliSOL/technische gassen minder spoelbeurten nodig dan bij nieuw/herkeur.</li>
</ul>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Slim spoelen bij Vloeibare Gassen (CO₂ & N₂O) en Stijgbuizen$soltb$, $soltb$<p>Vocht zit als 'ijsklompjes' in de vloeistof en kan alleen via de <strong>gasfase</strong> uit de cilinder gespoeld worden:</p>
<ul>
  <li><strong>Stijgbuis MÉT gaskant (bijv. MarcoGas, Huisman, CO₂ koeltechnisch):</strong> Nieuwe cilinders voorbehandelen met N₂; altijd spoelen <strong>langs de gaskant</strong> (stijgbuis omzeilen).</li>
  <li><strong>Stijgbuis ZÓNDER gaskant (bijv. Lachgas Medtronic):</strong> Nieuwe cilinders voorbehandeld met N₂; cilinders <strong>liggend (horizontaal)</strong> spoelen om het gasoppervlak te vergroten!</li>
  <li><strong>Hoeveelheden per spoelbeurt:</strong>
    <ul>
      <li><strong>N₂O (Lachgas):</strong> altijd <strong>5 sec. in</strong> en <strong>30 sec. uit</strong>.</li>
      <li><strong>CO₂ t/m 14 liter:</strong> min. <strong>0,2 kg</strong> CO₂ per spoelbeurt.</li>
      <li><strong>CO₂ 15 t/m 50 liter:</strong> min. <strong>0,5 kg</strong> CO₂ per spoelbeurt.</li>
      <li><strong>CO₂ pakketten:</strong> min. <strong>5,0 kg</strong> CO₂ per spoelbeurt.</li>
    </ul>
  </li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Spoeltabel SOL Tilburg & Algemene Vuistregels (Minimaal aantal keer)$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Categorie</th>
        <th>Product / Type</th>
        <th>In gebruik</th>
        <th>Nieuw / Herkeur</th>
        <th>Opmerking</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Medisch (RPV &amp; MDT)</strong></td>
        <td>Gasvormig enkel gas &amp; Booster (O₂, Lucht)</td>
        <td><strong>3×</strong></td>
        <td><strong>3×</strong></td>
        <td>Min. 5 bar (nieuw eerst aflaten)</td>
      </tr>
      <tr>
        <td><strong>Medisch (RPV &amp; MDT)</strong></td>
        <td>Gasvormig mengsel</td>
        <td><strong>3×</strong></td>
        <td><strong>3×</strong></td>
        <td>Max. 10 bar</td>
      </tr>
      <tr>
        <td><strong>Medisch Vloeibaar</strong></td>
        <td>CO₂ EP / N₂O zonder stijgbuis</td>
        <td><strong>3×</strong></td>
        <td><strong>5×</strong></td>
        <td>Rechtop</td>
      </tr>
      <tr>
        <td><strong>Medisch Vloeibaar</strong></td>
        <td>N₂O MDT mét stijgbuis (Medtronic)</td>
        <td><strong>3×</strong></td>
        <td><strong>5× (behandeld!)</strong></td>
        <td><strong>Liggend</strong> spoelen</td>
      </tr>
      <tr>
        <td><strong>AliSOL (RPV)</strong></td>
        <td>Gasvormig enkel gas / mengsel</td>
        <td><strong>1×</strong></td>
        <td><strong>3×</strong></td>
        <td>Enkel: min. 5 bar · Mengsel: max. 10 bar</td>
      </tr>
      <tr>
        <td><strong>AliSOL (RPV)</strong></td>
        <td>Vloeibaar (CO₂)</td>
        <td><strong>1×</strong></td>
        <td><strong>5×</strong></td>
        <td>—</td>
      </tr>
      <tr>
        <td><strong>Technisch</strong></td>
        <td>Gasvormig (Ar 4.8/5.0, N₂ 4.8/5.0, Weldmix, Formeer)</td>
        <td><strong>3×</strong></td>
        <td><strong>3×</strong></td>
        <td>Max. 10 bar + analyse vóór vullen!</td>
      </tr>
      <tr>
        <td><strong>Technisch Vloeibaar</strong></td>
        <td>CO₂ technisch</td>
        <td><strong>3×</strong></td>
        <td><strong>5×</strong></td>
        <td>Rechtop</td>
      </tr>
      <tr>
        <td><strong>Hoogzuiver Vloeibaar</strong></td>
        <td>CO₂ 4.0 &amp; Koeltechnisch (stijgbuis)</td>
        <td><strong>5×</strong></td>
        <td><strong>5× (behandeld!)</strong></td>
        <td><strong>Langs de gaskant</strong></td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Spoeloverzicht SOL Emmen (A6-kaartje Gasvormig)$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Categorie (SOL Emmen)</th>
        <th>Producten</th>
        <th>In gebruik</th>
        <th>Nieuw / Herkeur</th>
        <th>Druk / Opmerking</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Medisch &amp; Lucht (RPV)</strong></td>
        <td>Enkel gas (O₂ 200/300, Ar MD)</td>
        <td><strong>3×</strong></td>
        <td><strong>3×</strong></td>
        <td>Min. 5 bar</td>
      </tr>
      <tr>
        <td><strong>Medisch &amp; Lucht (RPV)</strong></td>
        <td>Mengsel (Carbogeen, Lucht 4.0 / droog / ademlucht)</td>
        <td><strong>1×</strong></td>
        <td><strong>4×</strong></td>
        <td>Min. 5 bar</td>
      </tr>
      <tr>
        <td><strong>AliSOL (RPV)</strong></td>
        <td>Enkel gas (O₂, N₂*)</td>
        <td><strong>1×*</strong></td>
        <td><strong>3×</strong></td>
        <td>Min. 5 bar (*herhaal als NC)</td>
      </tr>
      <tr>
        <td><strong>AliSOL (RPV)</strong></td>
        <td>Mengsel AliSOL</td>
        <td><strong>1×</strong></td>
        <td><strong>4×</strong></td>
        <td>Min. 5 bar</td>
      </tr>
      <tr>
        <td><strong>Technisch Gasvormig</strong></td>
        <td>Enkel gas (O₂, Ar, N₂*)</td>
        <td><strong>1×</strong></td>
        <td><strong>3×</strong></td>
        <td>Min. 5 bar (*max. 20 bar)</td>
      </tr>
      <tr>
        <td><strong>Technisch Gasvormig</strong></td>
        <td>Mengsel (Weldmix / Enermix)</td>
        <td><strong>3×</strong></td>
        <td><strong>3×</strong></td>
        <td>Analyse conform vóór vullen</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Spoelen & Analyseren$soltb$, $soltb$[{"text":"Ik heb gecontroleerd of er blauwe labels/tapes (nieuw/herkeurd) of stijgbuizen in de batch zitten"},{"text":"Het voorgeschreven aantal spoelbeurten en gewicht/druk uit de vulinstructie is volledig uitgevoerd"},{"text":"Stijgbuiscilinders met gaskant zijn langs de gaskant gespoeld; Medtronic zonder gaskant liggend"},{"text":"Na de laatste spoeling (max. 10 bar bij gasvormig) is geanalyseerd en het resultaat genoteerd"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Spoelen van Cilinders & Pakketten$soltb$, $soltb$[{"question":"Waarom is 3× spoelen met een kleine hoeveelheid effectiever dan 1× spoelen met de drievoudige hoeveelheid?","options":["Omdat dat sneller gaat","Omdat bij elke afzonderlijke spoel- en aflaatcyclus opnieuw verdunde onzuiverheden en vocht worden afgevoerd","Dat maakt geen enkel verschil","Omdat de weegschaal anders niet werkt"],"correct":1},{"question":"Hoe vaak moet een medicinaal gasvormig product (zoals Medicinale Zuurstof) minimaal gespoeld worden?","options":["1 keer","2 keer","Altijd minimaal 3 keer (wettelijke eis)","Alleen bij nieuwe cilinders"],"correct":2},{"question":"Hoe spoel je een vloeibaar-gascilinder mét stijgbuis maar ZÓNDER aparte gaskant (zoals Medtronic lachgas)?","options":["Ondersteboven hangend","Liggend (horizontaal), zodat het contactoppervlak met de gasfase groter is en vocht via het gas mee afblaast (3× in gebruik, 5× nieuw/herkeurd)","1 keer rechtop met 50 bar","Niet spoelen"],"correct":1},{"question":"Bij welke maximale druk voer je bij gasvormige producten de analyse uit na de laatste spoelbeurt?","options":["Bij 200 bar","Bij maximaal 10 bar","Bij 50 bar","Bij vacuüm"],"correct":1}]$soltb$, 6);

  -- 11. Bestickering Medische Eigendomscilinders
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Bestickering Medische Eigendomscilinders$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Bestickering Medische Eigendomscilinders$soltb$,
      $soltb$Regels voor productstickers (van de cilindereigenaar) en farmaceutische/medicinale labels (altijd van SOL in de taal van de klant: NL/DE/ES) op medische eigendomscilinders.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-11.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-11.jpg$soltb$,
      'published',
      now(),
      11,
      14,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Regels voor productstickers (van de cilindereigenaar) en farmaceutische/medicinale labels (altijd van SOL in de taal van de klant: NL/DE/ES) op medische eigendomscilinders.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-11.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-11.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 11,
        estimated_duration_minutes = 14,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Twee verplichte labels op medische eigendomscilinders$soltb$, $soltb$/toolbox-images/stickers/page_3.jpg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wie is verantwoordelijk voor welk label?$soltb$, $soltb$<p>Wij vullen medische eigendomscilinders voor onder andere <strong>Huisman, Air Liquide (Medidis), Westfalen en SOL Duitsland / Nippon Duitsland</strong>. Op elke cilinder horen twee correcte labels:</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Productsticker (ADR / Gevaarsetiket op schouder)</h4>
    <ul>
      <li>Is in principe het label van de <strong>cilindereigenaar (klant)</strong> en moet conform door hen aangeleverd worden.</li>
      <li>Bij <em>Medische Lucht</em> hoort de productsticker op de <strong>schouder</strong>; <em>Zuurstof Medicinaal</em> heeft een <strong>volledig witte body én witte schouder</strong>.</li>
      <li><strong>SOL NL is echter altijd eindverantwoordelijk</strong> dat cilinders nooit zonder correcte gevaarsetikettering op transport gaan (ADR)!</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Medicinaal / Farmaceutisch label (op body)</h4>
    <ul>
      <li>Is <strong>ALTIJD een label van SOL</strong>.</li>
      <li>Moet verplicht in de <strong>taal van het land van de klant</strong> zijn: <strong>Nederlands</strong> voor NL, <strong>Duits</strong> voor Duitsland, <strong>Spaans</strong> voor Spanje.</li>
      <li>Een Nederlands label op een cilinder voor een Duitse klant mag <strong>NOOIT</strong> ("beter iets dan niets" is verboden!).</li>
    </ul>
  </div>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Praktijkvoorbeelden: ontbrekende, beschadigde of verkleurde stickers$soltb$, $soltb$/toolbox-images/stickers/page_7.jpg$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Hoe handel je bij ontbrekende of beschadigde stickers?$soltb$, $soltb$<h3>A. Productsticker ontbreekt, is onleesbaar of verkleurd (bijv. blauw i.p.v. groen)</h3>
<ul>
  <li><strong>Gaat het om 1 of 2 cilinders (klein aantal)?</strong> Vervang door een conforme SOL-productsticker (oude resten verwijderen).</li>
  <li><strong>Gaat het om meerdere cilinders / grote aantallen / de hele batch?</strong> <strong>NIET zomaar afvullen!</strong> Markeer als Non-Conform en overleg eerst met de <strong>productieleider</strong> (pas na overleg en correct bestickeren mag worden afgevuld; logistiek/productieleider spreekt de klant aan).</li>
</ul>
<h3>B. Medicinaal label ontbreekt, verkeerde versie of beschadigd</h3>
<ul>
  <li><strong>Voor Nederland:</strong> Direct (laten) vervangen door het juiste actuele SOL NL-label.</li>
  <li><strong>Voor Duitsland / Spanje:</strong> Let op versienummer en datum! Zit het juiste Duitse/Spaanse label er niet op? <strong>Niet vullen (Non-Conform)</strong> en direct melden bij de <strong>productieleider</strong> (die stemt af met SOL D / SOL ES).</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Let op verlopen keurdatum!</div>
  Is de keurdatum van een cilinder verlopen? Zet deze <strong>vooraan in de bak apart met een GEEL label</strong> — nooit afvullen!
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Controle medische eigendomscilinders$soltb$, $soltb$[{"text":"Kleurcodering en keurdatum van de cilinder zijn gecontroleerd (verlopen = voor in de bak met geel label)"},{"text":"Productsticker op de schouder is aanwezig, leesbaar en niet verkleurd"},{"text":"Het farmaceutische SOL-label is in de juiste taal (NL / DE / ES) met het juiste versienummer"},{"text":"Bij afwijkingen op meerdere eigendomscilinders vul ik niet en meld ik dit direct bij de productieleider"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Bestickering Eigendomscilinders (Officiële SOL Test)$soltb$, $soltb$[{"question":"Medische lucht: waar op de cilinder hoort de productsticker?","options":["Op de body","Op de hals","Op de kap","Op de schouder"],"correct":3},{"question":"Zuurstof Medicinaal: welke kleur(en) heeft de cilinder?","options":["Witte body, witte schouder","Witte body, zwarte schouder","Groene body, witte schouder","Groene body, zwarte schouder"],"correct":0},{"question":"Wie is in de basis verantwoordelijk voor het aanleveren van eigendomscilinders met een goede productsticker?","options":["De klant (eigendommer)","De chauffeur"],"correct":0},{"question":"Mogen wij cilinders naar de klant sturen zonder goede productsticker?","options":["Nee, nooit (SOL is verantwoordelijk voor conforme ADR-etikettering bij vervoer)","Ja, bij eigendomscilinders wel"],"correct":0},{"question":"Waar moet het farmaceutisch label op medische cilinders verplicht aan voldoen?","options":["Het moet altijd lichtblauw zijn","Het moet opgesteld zijn in de taal van het land van de klant (NL / DE / ES)","Het moet altijd in het Engels zijn","Alleen een batchnummer is voldoende"],"correct":1},{"question":"Als het een Duitse klant betreft, mag er dan een Nederlands farmaceutisch label op als er niets anders voorhanden is?","options":["Nee, dat mag niet (niet vullen en melden bij productieleider)","Ja, beter iets dan niets"],"correct":0},{"question":"Wat doe je als er meerdere eigendomscilinders zijn zonder of met beschadigde productstickers?","options":["Gewoon afvullen en wegsturen","Nieuwe stickers over de kapotte stickers heen plakken","Eerst overleggen met de productieleider; pas na overleg en correct bestickeren afvullen","Alle cilinders rood spuiten"],"correct":2},{"question":"De keurdatum van een cilinder is verlopen. Wat doe je?","options":["Achter in de bak zetten met een rood label","Achter in de bak zetten met een geel label","Voor in de bak apart zetten met een rood label","Voor in de bak apart zetten met een geel label (mag niet gevuld worden)"],"correct":3}]$soltb$, 6);

  -- 12. Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering$soltb$,
      $soltb$Het verschil tussen het ADR-gevaarsetiket ('banaan-etiket') en het farmaceutische etiket/sleeve op geregistreerde geneesmiddelen (O₂, synthetische lucht, lachgas en dewars).$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-12.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-12.jpg$soltb$,
      'published',
      now(),
      12,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Het verschil tussen het ADR-gevaarsetiket ('banaan-etiket') en het farmaceutische etiket/sleeve op geregistreerde geneesmiddelen (O₂, synthetische lucht, lachgas en dewars).$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-12.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-12.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 12,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$1. Het Gevaarsetiket ('Banaan-etiket' / ADR-sticker)$soltb$, $soltb$<p>Iedere gevulde cilinder en dewar — zowel technisch als medicinaal — moet voorzien zijn van een onbeschadigd <strong>gevaarsetiket</strong> (op de schouder, vaak het 'banaan-etiket' of productsticker genoemd) volgens CLP/ADR:</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Voorbeeldproduct</th>
        <th>GHS / ADR Gevaar</th>
        <th>Kernwaarschuwing op etiket</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Zuurstof (O₂)</strong></td>
        <td>Brandbevorderend (oxiderend) + gas onder druk</td>
        <td>Kan brand veroorzaken of bevorderen · Verwijderd houden van brandbare stoffen · Vrij houden van olie en vet.</td>
      </tr>
      <tr>
        <td><strong>Formeer 10</strong></td>
        <td>Brandbaar gas + gas onder druk</td>
        <td>Zeer licht ontvlambaar · Verwijderd houden van warmte, vonken, open vuur en hete oppervlakken.</td>
      </tr>
      <tr>
        <td><strong>Argon (Ar)</strong></td>
        <td>Gas onder druk (niet brandbaar, niet giftig)</td>
        <td>Bevat gas onder druk; kan ontploffen bij verwarming · Verstikkend in hoge concentraties.</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$2. Farmaceutische Etikettering op Geneesmiddelen$soltb$, $soltb$<p>Op alle geregistreerde geneesmiddelen komt <strong>náást het gevaarsetiket</strong> ook verplicht een <strong>farmaceutisch etiket</strong> (label op de body of krimpkous/sleeve over de body):</p>
<ul>
  <li><strong>Medicinale zuurstof CILINDERS</strong> én <strong>Medicinale zuurstof DEWARS</strong></li>
  <li><strong>Medicinale synthetische lucht</strong> (mengsel 21% O₂ in N₂)</li>
  <li><strong>Medicinale distikstofoxide (lachgas, N₂O)</strong></li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Let op versienummer &amp; specifieke klantstromen!</div>
  Controleer altijd op het <strong>juiste product én het juiste versienummer</strong> volgens de verpakkingsinstructie.<br/>
  <strong>Altijd eerst overleggen met de productieleider (Iwan) vóór bestickeren bij:</strong><br/>
  • Lucht Spanje · • Lucht Duitsland · • Dewars Vivisol
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Eindcontrole Etikettering$soltb$, $soltb$[{"text":"Elke cilinder en dewar heeft een recht, onbeschadigd ADR-gevaarsetiket van het juiste gas"},{"text":"Elke medische cilinder en dewar heeft daarnaast het juiste farmaceutische etiket/sleeve met actueel versienummer"},{"text":"Voor Lucht Spanje, Lucht Duitsland en Dewars Vivisol is vooraf afgestemd met de productieleider"},{"text":"Bij twijfel raadpleeg ik altijd eerst de verpakkingsinstructie of leidinggevende"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: ADR & Farmaceutische Labels$soltb$, $soltb$[{"question":"Welke etiketten moeten aanwezig zijn op een cilinder of dewar met een geregistreerd geneesmiddel (zoals Medicinale Zuurstof)?","options":["Alleen een farmaceutisch etiket","Alleen een ADR-gevaarsetiket","Zowel het ADR-gevaarsetiket als het farmaceutische etiket (met juist versienummer)","Alleen een barcodesticker"],"correct":2},{"question":"Bij welke drie specifieke stromen moet je altijd eerst de productieleider raadplegen over het farmaceutisch label?","options":["Argon 4.8, Stikstof 5.0 en CO₂ technisch","Lucht Spanje, Lucht Duitsland en Dewars Vivisol","Droogijs blokken en pellets","Alleen bij lege cilinders"],"correct":1},{"question":"Welke gevaaraanduiding hoort op het ADR-etiket van Formeer 10?","options":["Brandbevorderend (oxiderend)","Brandbaar gas i.c.m. gas onder druk (zeer licht ontvlambaar)","Giftig en bijtend","Geen gevaarsymbool nodig"],"correct":1}]$soltb$, 4);

  -- 13. Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)$soltb$,
      $soltb$Betekenis en verplichte acties bij Gele, Rode, Blauwe en Roze labels (losse cilinders) en tapes (pallets, pakketten en vaste kappen), inclusief 'Unfilling' in Ramses.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-13.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-13.jpg$soltb$,
      'published',
      now(),
      13,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Betekenis en verplichte acties bij Gele, Rode, Blauwe en Roze labels (losse cilinders) en tapes (pallets, pakketten en vaste kappen), inclusief 'Unfilling' in Ramses.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-13.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-13.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 13,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wanneer gebruik je een Label en wanneer Tape?$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Labels</h4>
    <p>Gebruiken we voor <strong>individuele cilinders</strong> (om de afsluiter/hals).</p>
  </div>
  <div class="sol-card">
    <h4>Tapes</h4>
    <p>Gebruiken we voor <strong>pallets, cilinderpakketten en cilinders met vaste kappen</strong>.</p>
  </div>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 4 Kleurcodes en Verplichte Acties$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Kleur</th>
        <th>Betekenis</th>
        <th>Verplichte Actie door Operator</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>GEEL</strong></td>
        <td><strong>Over de keurdatum</strong></td>
        <td><strong>Mag absoluut NIET gevuld worden!</strong> Apart zetten voor herkeuring (vooraan in de bak).</td>
      </tr>
      <tr>
        <td><strong>ROOD</strong></td>
        <td><strong>Non-Conform (andere afwijking)</strong></td>
        <td>Cilinder <strong>fysiek én in Ramses</strong> uit de batch halen:<br/>1. Omschrijving afwijking + <strong>initialen + datum</strong> op het rode label schrijven.<br/>2. <strong>"Unfilling"</strong> uitvoeren in Ramses.<br/>3. SOL-cilinder in de <strong>NC-bak</strong> zetten; <em>klant-eigendomscilinder bij de rest van de klantpartij laten staan</em>.</td>
      </tr>
      <tr>
        <td><strong>BLAUW</strong></td>
        <td><strong>Nieuw, herkeurd of hersteld</strong></td>
        <td>Extra opletten: <strong>vaker spoelen</strong> volgens het spoelschema + lektest op afsluiter. Bij SOL-cilinder blauwe tape na behandeling verwijderen; <em>bij eigendomscilinder label/tape laten hangen!</em></td>
      </tr>
      <tr>
        <td><strong>ROZE</strong></td>
        <td><strong>Klantklacht</strong></td>
        <td>Cilinder direct uit de partij halen en <strong>onmiddellijk bij het laboratorium neerzetten</strong> (niets aan wijzigen of aflaten!).</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Correct gebruik van Labels & Tapes$soltb$, $soltb$[{"text":"Gele cilinders (buiten keur) worden nooit aangesloten of gevuld"},{"text":"Op elk rood NC-label schrijf ik reden, mijn initialen en de datum én voer ik direct 'Unfilling' uit in Ramses"},{"text":"Rode SOL-cilinders zet ik in de NC-bak; rode eigendomscilinders laat ik bij de klantpartij staan"},{"text":"Roze cilinders (klantklacht) breng ik ongewijzigd en direct naar het lab"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Labels & Tapes$soltb$, $soltb$[{"question":"Welke 3 stappen zijn verplicht bij een cilinder met een ROOD label (non-conform)?","options":["Alleen aan de kant zetten zonder verdere actie","1) Afwijking + initialen + datum op label schrijven, 2) 'Unfilling' in Ramses, 3) SOL-cilinder in NC-bak (eigendom bij partij laten staan)","Toch vullen en daarna melden","Direct naar het lab brengen zonder tekst"],"correct":1},{"question":"Wat betekent een ROZE label of tape aan een cilinder?","options":["Nieuwe cilinder die extra gespoeld moet worden","Klantklacht — cilinder direct uit de batch halen en onmiddellijk bij het lab neerzetten","Over de keurdatum","Klaar voor verzending"],"correct":1},{"question":"Waarvoor gebruik je gekleurde tape in plaats van een hanglabel?","options":["Alleen als de labels op zijn","Voor pallets, pakketten en cilinders met vaste kappen","Alleen voor zuurstof","Voor kantooradministratie"],"correct":1},{"question":"Wat doe je met het blauwe label/tape op een eigendomscilinder van een klant?","options":["Direct weggooien vóór het spoelen","Extra spoelen volgens schema en bij eigendom het label/tape laten hangen","Vervangen door rood","Niet spoelen"],"correct":1}]$soltb$, 4);

  -- 14. Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)$soltb$,
      $soltb$Werkwijze bij cilinders met blauwe tape of blauw label: aangepast spoelschema, verplichte lekdetectie met zeepoplossing op de afsluiterhals en afhandeling na vulling.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-14.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-14.jpg$soltb$,
      'published',
      now(),
      14,
      9,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Werkwijze bij cilinders met blauwe tape of blauw label: aangepast spoelschema, verplichte lekdetectie met zeepoplossing op de afsluiterhals en afhandeling na vulling.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-14.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-14.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 14,
        estimated_duration_minutes = 9,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom vragen blauw gemarkeerde cilinders extra aandacht?$soltb$, $soltb$<p>Cilinders die nieuw uit de fabriek komen, net periodiek herkeurd zijn of een nieuwe afsluiter hebben gekregen, zijn herkenbaar aan <strong>blauwe tape of een blauw label</strong>. Hierbij gelden twee specifieke risico's:</p>
<ol>
  <li><strong>Inwendige atmosfeer:</strong> De cilinder bevat nog omgevingslucht, stikstof of restvocht van de keuring in plaats van zuiver productgas. Daarom moet er <strong>extra gespoeld en geanalyseerd</strong> worden (bijv. vloeibaar medisch/technisch <strong>5× i.p.v. 3×</strong>; AliSOL gasvormig <strong>3× i.p.v. 1×</strong>; AliSOL vloeibaar <strong>5× i.p.v. 1×</strong>).</li>
  <li><strong>Nieuw gemonteerde afsluiter:</strong> De schroefdraadverbinding tussen afsluiter en cilinderhals is nog niet onder bedrijfsdruk getest op onze vullijn.</li>
</ol>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Verplichte Lekdetectie tussen Afsluiter en Cilinder$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Zeepoplossing-lektest op alle blauw gemarkeerde SOL NL-cilinders</div>
  Bij iedere nieuwe, herkeurde of herstelde SOL NL-cilinder moet tijdens/na het vullen met een <strong>goedgekeurde zeepoplossing (lekspray)</strong> de gasdichtheid <strong>tussen de afsluiter en de cilinderhals</strong> worden gecontroleerd.
</div>
<ul>
  <li><strong>Geen lekkage &amp; analyse conform:</strong> Verwijder na behandeling de blauwe tape van de SOL NL-cilinder (let op: bij <em>klant-eigendomscilinders</em> laat je blauw label/tape wél hangen).</li>
  <li><strong>Wél lekkage zichtbaar (belvorming):</strong> Cilinder direct als <strong>Non-Conform (rood label met reden, initialen, datum + Unfilling in Ramses)</strong> markeren en veilig aflaten/apart zetten!</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Behandeling Blauw Gemarkeerde Cilinders$soltb$, $soltb$[{"text":"Ik pas het verhoogde spoelschema voor 'Nieuw / Herkeur' toe (en controleer voorbehandeling bij stijgbuizen)"},{"text":"Ik controleer bij elke blauw gemarkeerde SOL-cilinder de gasdichtheid tussen afsluiter en cilinder met zeepoplossing"},{"text":"Bij lekkage markeer ik de cilinder direct als Non-Conform (rood label + Unfilling)"},{"text":"Na goedkeuring verwijder ik de blauwe tape bij SOL-cilinders (bij eigendomscilinders laten zitten)"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Nieuw, Herkeurd & Hersteld$soltb$, $soltb$[{"question":"Hoe controleer je of de nieuw gemonteerde afsluiter van een herkeurde SOL NL-cilinder gasdicht in de cilinderhals zit?","options":["Alleen op gehoor van 2 meter afstand","Met een zeepoplossing (lekdetectiespray) op de verbinding tussen afsluiter en cilinder","Door met een sleutel extra na te draaien onder 200 bar","Dat is al bij het transport getest"],"correct":1},{"question":"Hoe vaak moet een nieuwe of herkeurde AliSOL vloeibaar-CO₂ cilinder (RPV) minimaal gespoeld worden?","options":["1 keer (net als in gebruik)","3 keer","5 keer","Niet spoelen"],"correct":2},{"question":"Wat doe je na het succesvol spoelen, vullen en lektesten met de blauwe tape op een SOL NL-cilinder?","options":["Blauwe tape verwijderen (alleen bij eigendomscilinders van klanten laten hangen)","Altijd laten zitten voor de volgende vulling","Overschilderen","Vervangen door een geel label"],"correct":0}]$soltb$, 4);

  -- 15. Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)$soltb$,
      $soltb$AliSOL voedingsgassen, Warenwet & ISO/FSSC 22000, de 3 P's (People, Proces, Product), risicobeheersing (P×G, PRP's, CP's en CCP's) en omgaan met Non-Conformiteiten.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
      'published',
      now(),
      15,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$AliSOL voedingsgassen, Warenwet & ISO/FSSC 22000, de 3 P's (People, Proces, Product), risicobeheersing (P×G, PRP's, CP's en CCP's) en omgaan met Non-Conformiteiten.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 15,
        estimated_duration_minutes = 15,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$AliSOL Voedingsgassen & Wettelijk Kader (ISO/FSSC 22000)$soltb$, $soltb$<p>SOL Nederland produceert onder de merknaam <strong>AliSOL</strong> gassen die rechtstreeks in voedsel en dranken terechtkomen — denk aan het invriezen met vloeibare stikstof, koolzuurbubbels (CO₂) in frisdrank en bier, en het verpakken van vlees en groenten onder beschermende atmosfeer (MAP).</p>
<ul>
  <li>Verplicht vanuit de <strong>Warenwet</strong> (EU Verordening 852/2004 &amp; Richtlijn 1333/2008).</li>
  <li>SOL Nederland is geregistreerd bij de <strong>NVWA</strong> als levensmiddelenbedrijf en gecertificeerd volgens <strong>ISO / FSSC 22000</strong> op basis van <strong>HACCP</strong> (<em>Hazard Analysis and Critical Control Points</em>).</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">De 3 P's &amp; De 3 Lenzen van Voedselveiligheidscultuur</div>
  <strong>Het hoofd stuurt de arm:</strong> niet werken op de automatische piloot, maar bewust handelen volgens de <strong>3 P's (People · Proces · Product)</strong> — waarbij <strong>PEOPLE</strong> de allerbelangrijkste factor is!<br/>
  Kijk altijd tegelijk door 3 lenzen: <strong>1. IK</strong> (bewust van mijn acties) · <strong>2. WIJ</strong> (open samenwerking &amp; communicatie) · <strong>3. WAT</strong> (focus op een veilig eindproduct voor de consument).
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$SOL Group — Food Safety Culture Pill 1$soltb$, $soltb$https://youtu.be/9RokEqJPDyE$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Risicoanalyse (P × G) en PRP's, CP's & CCP's$soltb$, $soltb$<p>Het HACCP-team beoordeelt elke processtap op <strong>Kans (P, Probability) × Ernst (G, Gravity)</strong> en beheerst risico's met drie lagen maatregelen:</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Niveau</th>
        <th>Betekenis</th>
        <th>Voorbeeld op onze werkvloer</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>PRP's</strong><br/><em>(Pre-Requisite Programs)</em></td>
        <td>Preventieve basisvoorwaarden (GMP / goede hygiëne): altijd actief.</td>
        <td>Afgebakend en schoon buitenterrein, logische flow binnen, goed onderhouden installaties zonder verontreiniging bij onderhoud, beoordeelde leveranciers.</td>
      </tr>
      <tr>
        <td><strong>CP's / oPRP's</strong><br/><em>(Operationele controlepunten)</em></td>
        <td>Extra gerichte beheersmaatregelen waar PRP's alleen niet volstaan.</td>
        <td><strong>Spoelen van AliSOL-cilinders</strong> en registreren op de vulstaat (1× in gebruik, 3× of 5× bij nieuw/herkeurd omdat het vervuilingsrisico dan groter is).</td>
      </tr>
      <tr>
        <td><strong>CCP's</strong><br/><em>(Critical Control Points)</em></td>
        <td>Kritische controlepunten waar meten, noteren en ingrijpen bij afwijking verplicht is.</td>
        <td>Eindanalyse van voedingsgassen op zuiverheid/onzuiverheden vóór vrijgave volgens procedure <strong>QA.014.b</strong>.</td>
      </tr>
    </tbody>
  </table>
</div>
<h3>Omgaan met Non-Conformiteiten (NC's — Culture Pill 5)</h3>
<p>Niet elke afwijking is te voorkomen, maar hoe we ermee omgaan bepaalt onze cultuur: <strong>1) Directe actie</strong> (blokkeren/oplossen direct probleem) → <strong>2) Oorzaak achterhalen</strong> → <strong>3) Correctieve actie</strong> (oorzaak wegnemen, goedgekeurd door HACCP/Quality Manager). Meld afwijkingen en zorgen altijd open!</p>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Mijn bijdrage aan Voedselveiligheid (AliSOL)$soltb$, $soltb$[{"text":"Ik voer alle vereiste spoelbeurten en analyses op het juiste moment uit volgens QA.014.b en noteer ze op de vulstaat"},{"text":"Bij onderhoud of storingen zorg ik dat er geen verontreiniging op aansluitingen of cilinders optreedt"},{"text":"Afwijkingen of twijfels over AliSOL-cilinders meld ik direct als Non-Conformiteit (open communicatie)"},{"text":"Ik werk niet op de automatische piloot: ik ben me bewust dat ons gas in voedsel voor consumenten komt"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Voedselveiligheidscultuur & HACCP$soltb$, $soltb$[{"question":"Onder welke merknaam en certificering produceert SOL Nederland voedingsgassen?","options":["Weldmix onder VCA","AliSOL onder HACCP / ISO-FSSC 22000 (geregistreerd bij de NVWA)","Alleen technische stikstof zonder certificering","Medidis onder ADR"],"correct":1},{"question":"Hoe wordt in de HACCP-analyse de grootte van een risico bepaald?","options":["Alleen op basis van de prijs van het gas","Kans dat het voorkomt (P) × Ernst van de gevolgen (G), eerst beoordeeld zonder controlemaatregelen","Door het aantal cilinders op een pallet te tellen","Alleen als er een klacht binnenkomt"],"correct":1},{"question":"Wat is volgens Food Safety Culture Pill 7 de allerbelangrijkste PRP (basisvoorwaarde)?","options":["Nieuwe verf op de vloer","PEOPLE — het bewustzijn, gedrag en de betrokkenheid van medewerkers","Een snellere printer","Meer papierwerk"],"correct":1},{"question":"Wat is jouw rol als operator bij een CP of CCP (zoals spoelen en analyseren van AliSOL)?","options":["Alleen uitvoeren als er tijd over is","Controleren/meten volgens de procedure op het gevraagde moment, noteren én bij afwijking direct correctieve actie starten/melden","Dat doet alleen het externe laboratorium achteraf","Alleen nieuwe cilinders noteren"],"correct":1}]$soltb$, 5);

  -- 16. Gedragsgerichte Veiligheid — BBS (SF.016.a)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Gedragsgerichte Veiligheid — BBS (SF.016.a)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Gedragsgerichte Veiligheid — BBS (SF.016.a)$soltb$,
      $soltb$Behavior Based Safety (SF.016.a): de veiligheidspiramide van Heinrich, de 3 voorwaarden voor veilig werken (Ik kan, Ik weet, Ik wil) en het geven van directe positieve en correctieve feedback.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
      'published',
      now(),
      16,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Behavior Based Safety (SF.016.a): de veiligheidspiramide van Heinrich, de 3 voorwaarden voor veilig werken (Ik kan, Ik weet, Ik wil) en het geven van directe positieve en correctieve feedback.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 16,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De Veiligheidspiramide & Waarom Gedrag Centraal Staat$soltb$, $soltb$<p>De veiligheidspiramide van <strong>Heinrich</strong> laat zien dat onder elk ernstig ongeval (<strong>1</strong>) gemiddeld <strong>29</strong> lichtere ongevallen, <strong>300</strong> bijna-ongevallen (<em>near misses</em>) en duizenden onveilige handelingen of situaties liggen. Onderzoek van <strong>Terry E. McSween (2003)</strong> toont aan waardoor ongevallen ontstaan:</p>
<ul>
  <li><strong>76% Gedrag</strong> (menselijke handelingen &amp; gewoonten)</li>
  <li><strong>20% Gevaarlijke acties en werksituaties</strong></li>
  <li><strong>4% Overige factoren</strong></li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">De 3 vereisten voor veilig werken</div>
  1. <strong>"Ik kan…"</strong> — de juiste middelen, veilige installaties en PBM's.<br/>
  2. <strong>"Ik weet…"</strong> — kennis, instructie en training.<br/>
  3. <strong>"Ik wil…"</strong> — veilig gedrag, motivatie en elkaar aanspreken.
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De Kracht van Directe Feedback op de Werkvloer$soltb$, $soltb$<p>Metingen uit BBS-programma's laten zien dat onveilig gedrag met een <strong>factor 4× tot 5× daalt</strong> wanneer collega's en leidinggevenden elkaar <strong>onmiddellijk ter plekke</strong> feedback geven (in plaats van weken later in een vergadering).</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Positieve feedback (veilig gedrag versterken)</h4>
    <ol>
      <li><strong>Beschrijf feitelijk wat je ziet:</strong> <em>"Ik zie dat je handschoenen, veiligheidsschoenen en lange mouwen draagt."</em></li>
      <li><strong>Benoem het positieve effect:</strong> <em>"Zo voorkom je brand- en snijwonden."</em></li>
      <li><strong>Luister naar je collega</strong> en sluit positief af.</li>
    </ol>
  </div>
  <div class="sol-card">
    <h4>Correctieve feedback (onveilig gedrag bijsturen)</h4>
    <ol>
      <li><strong>Beschrijf het geobserveerde gedrag neutraal:</strong> <em>"Je hebt de veiligheidskooi niet naar beneden gedaan."</em></li>
      <li><strong>Bespreek het mogelijke gevolg:</strong> <em>"Als een vulslang breekt, kun je die tegen je hoofd krijgen."</em></li>
      <li><strong>Vraag naar de reden &amp; luister:</strong> Los blokkades samen op en noteer leerpunten op de observatielijst.</li>
    </ol>
  </div>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: BBS in mijn dagelijkse dienst$soltb$, $soltb$[{"text":"Ik controleer vóór een taak of ik beschik over 'Ik kan' (middelen) en 'Ik weet' (juiste procedure)"},{"text":"Ik geef collega's ook een compliment (positieve feedback) als ik goed veiligheidsgedrag zie"},{"text":"Als ik onveilig gedrag zie, spreek ik mijn collega direct, respectvol en feitelijk aan"},{"text":"Ik sta zelf open voor veiligheidsfeedback van collega's en meld bijna-ongevallen (near misses)"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Behavior Based Safety (SF.016.a)$soltb$, $soltb$[{"question":"Welk aandeel van arbeidsongevallen hangt volgens het onderzoek van McSween (2003) samen met gedrag?","options":["4%","20%","76%","0%"],"correct":2},{"question":"Wanneer heeft veiligheidsfeedback het grootste positieve effect?","options":["Eenmaal per jaar tijdens het beoordelingsgesprek","Onmiddellijk ter plekke op het moment van de observatie","Pas nadat er een ongeval is gebeurd","Via een anonieme brief aan het eind van de maand"],"correct":1},{"question":"Wat is de derde stap bij het geven van correctieve feedback nadat je het gedrag en het risico hebt benoemd?","options":["Direct weglopen","Vragen naar de reden voor het onveilige gedrag en luisteren naar je collega","Een boete uitschrijven","Het negeren als het een ervaren collega is"],"correct":1}]$soltb$, 4);

  -- 17. Good Housekeeping & Spill Kits (SF.009.b)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Good Housekeeping & Spill Kits (SF.009.b)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Good Housekeeping & Spill Kits (SF.009.b)$soltb$,
      $soltb$Orde, netheid en veiligheid op de werkvloer (SF.009.b) plus de verplichte spill-procedures voor gemorst ammoniumnitraat (explosiegevaar bij absorptiekorrels!) en olie/chemicaliën.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-17.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-17.jpg$soltb$,
      'published',
      now(),
      17,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Orde, netheid en veiligheid op de werkvloer (SF.009.b) plus de verplichte spill-procedures voor gemorst ammoniumnitraat (explosiegevaar bij absorptiekorrels!) en olie/chemicaliën.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-17.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-17.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 17,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Alles op zijn eigen plaats (SF.009.b)$soltb$, $soltb$<p><strong>Good Housekeeping</strong> ("goed huishouden") betekent meer dan schoonmaken: het draait om <strong>organisatie, netheid, onderhoud, milieubescherming en veiligheid</strong>. Een overzichtelijke werkplek geeft rust en focus, verhoogt de kwaliteit en voorkomt struikel- en aanrijdongevallen.</p>
<ul>
  <li>Sla gevaarlijke stoffen veilig op (cilinders altijd vastzetten, gevaarsetiketten leesbaar).</li>
  <li>Houd <strong>vluchtroutes, nooduitgangen en brandblussers</strong> altijd 100% vrij.</li>
  <li>Gebruik alleen wat je nodig hebt en ruim gereedschap of afval direct na gebruik op.</li>
  <li><strong>Niet eten, drinken, roken of voedsel bewaren</strong> op de productiewerkplek.</li>
  <li>Ruim geknoeide stoffen (<em>spills</em>) altijd onmiddellijk en op de juiste manier op!</li>
</ul>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Spill-procedures: Ammoniumnitraat vs. Olie & Chemicaliën$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">LEVENSGEVAAR — Gemorst Ammoniumnitraat (buiten de opvangbak)</div>
  Gebruik bij gemorst ammoniumnitraat <strong>NOOIT organisch materiaal zoals reguliere absorptiekorrels, zaagsel of poetsdoeken!</strong> Dit veroorzaakt <strong>explosiegevaar</strong>!<br/><br/>
  <strong>Verplichte werkwijze met de speciale spill kit bij de ammoniumnitraattank:</strong><br/>
  1. Laat het gemorste ammoniumnitraat eerst <strong>stollen</strong>.<br/>
  2. Veeg het op met de <strong>plastic veger en blik</strong> uit de nitraat-spill kit.<br/>
  3. Deponeer het in de daarvoor bestemde <strong>IBC met water bij F1</strong>.
</div>
<div class="sol-callout sol-callout-sky">
  <div class="sol-callout-title">Gemorste olie en/of overige chemicaliën</div>
  Gebruik hiervoor de <strong>interventie spill kit</strong>:<br/>
  • <strong>SOL Tilburg:</strong> aanwezig in <strong>F1</strong><br/>
  • <strong>SOL Emmen:</strong> aanwezig bij de <strong>rollerbank</strong><br/>
  <strong>Vergeet niet:</strong> Meld elk gebruik van een spill kit direct bij de veiligheidsmanager / brancheverantwoordelijke zodat de kit direct wordt aangevuld!
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Dagelijkse Good Housekeeping ronde$soltb$, $soltb$[{"text":"Alle losse cilinders staan geborgd en vluchtroutes + brandblussers zijn volledig vrij"},{"text":"Geen rondslingerend afval, losse slangen, eten of drinken op de werkplek"},{"text":"Ik weet waar de interventie spill kit staat (F1 in Tilburg / bij de rollerbank in Emmen)"},{"text":"Ik gebruik bij gemorst ammoniumnitraat nooit absorptiekorrels, maar plastic veger & blik → IBC met water"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Good Housekeeping & Spills (SF.009.b)$soltb$, $soltb$[{"question":"Hoe ruim je gemorst ammoniumnitraat buiten de opvangbak veilig op?","options":["Met organische absorptiekorrels of zaagsel","Laten stollen, opvegen met plastic veger en blik uit de nitraat-spill kit en in de met water gevulde IBC bij F1 doen","Met een oliedoek opvegen en in de gewone prullenbak gooien","Laten liggen tot de volgende week"],"correct":1},{"question":"Waarom mogen organische absorptiekorrels NOOIT bij ammoniumnitraat worden gebruikt?","options":["Dat maakt vlekken op de vloer","Dit veroorzaakt explosiegevaar!","De korrels zijn te duur","Ze lossen op in water"],"correct":1},{"question":"Wat moet je altijd doen nadat je materiaal uit de interventie spill kit (F1 Tilburg / rollerbank Emmen) hebt gebruikt?","options":["Niets, dat ziet iemand vanzelf","Direct melden bij de veiligheidsmanager / brancheverantwoordelijke zodat de spill kit wordt aangevuld","De lege ton verstoppen","Water bijvullen in de kit"],"correct":1}]$soltb$, 4);

  -- 18. Ergonomie: Tillen en Rollen van Gascilinders
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Ergonomie: Tillen en Rollen van Gascilinders$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Ergonomie: Tillen en Rollen van Gascilinders$soltb$,
      $soltb$Gezond tillen, veilig rollen en opheffen van cilinders, gevaren bij cilinderpallets en de officiële SOL Arbo-richtlijnen voor 50-liter cilinders per shift.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-18.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-18.jpg$soltb$,
      'published',
      now(),
      18,
      12,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Gezond tillen, veilig rollen en opheffen van cilinders, gevaren bij cilinderpallets en de officiële SOL Arbo-richtlijnen voor 50-liter cilinders per shift.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-18.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-18.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 18,
        estimated_duration_minutes = 12,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Gezond Tillen & Draaien: 'Beter tillen is niet tillen!'$soltb$, $soltb$<p>Gebruik waar mogelijk altijd beschikbare hulpmiddelen (trolley, elektrische pompwagen, heftruck). Moet je toch handmatig tillen:</p>
<ul>
  <li>Til altijd met <strong>twee handen</strong>, sta recht en zo dicht mogelijk voor het voorwerp.</li>
  <li><strong>Buig door je knieën en houd je rug recht</strong>; houd de last dicht tegen het lichaam tussen knie- en schouderhoogte.</li>
  <li><strong>Draai met je voeten, NOOIT vanuit je rug!</strong> Loop liever twee keer of til zware lasten gelijktijdig met een collega.</li>
</ul>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Veilig Rollen, Pallets & Vallende Cilinders$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Gouden veiligheidsregels bij gascilinders</div>
  • <strong>Vang een vallende cilinder NOOIT op!</strong> Cilinders zijn gebouwd om die klap op te vangen — jij niet. Laat vallen en spring direct aan de kant!<br/>
  • <strong>Rol of til NOOIT aan de afsluiter!</strong> Eén hand op de beschermkap (of schouder), de andere hand duwt tegen de body.<br/>
  • <strong>Rol nooit twee cilinders tegelijk</strong> en rol een cilinder <strong>nooit horizontaal</strong> over de vloer (beschadigt/opent de afsluiter en beschadigt etiketten).
</div>
<ul>
  <li><strong>PBM's bij cilinderhandling:</strong> Veiligheidsschoenen en <strong>anti-impact handschoenen</strong> (let op beknellingsgevaar van vingers tussen cilinders!).</li>
  <li><strong>Cilinderpallets:</strong> Controleer altijd of de <strong>borging van de dwarsbalk</strong> goed vastzit voordat je deze losmaakt of cilinders in-/uitrolt, en zet pallets nooit op een helling.</li>
  <li><strong>Gevallen cilinder opheffen:</strong> Controleer eerst op lekkage/schade en struikelgevaar → pak met beide handen de beschermkap of schouder (nooit de afsluiter!) → til vanuit de knieën rechtop.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">SOL Arbo-normen voor 50-liter cilinders</div>
  • <strong>Vullen 50L cilinders:</strong> Maximaal <strong>16 cilinders per persoon, per shift</strong> handmatig in- en uitrollen (vraag hulp en verdeel het werk!).<br/>
  • <strong>Sorteren 50L cilinders op het platform:</strong> Maximaal <strong>2 uur per dienst</strong>, waarbij je al <strong>na 1 uur afwisselt</strong> met andere werkzaamheden.
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig Rollen & Tillen$soltb$, $soltb$[{"text":"Ik draag veiligheidsschoenen en anti-impact handschoenen bij cilinderhandling"},{"text":"Ik rol altijd maximaal één cilinder tegelijk met één hand op de kap en één op de body (nooit aan de afsluiter)"},{"text":"Ik controleer de borging van pallet-dwarsbalken en vang een vallende cilinder NOOIT op"},{"text":"Ik houd me aan de Arbo-grens van max. 16× 50L cilinders in-/uitrollen per persoon per shift en wissel na 1 uur sorteren af"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Tillen en Rollen$soltb$, $soltb$[{"question":"Wat doe je als een zware gascilinder tijdens het in- of uitrollen dreigt om te vallen?","options":["Snel met beide armen opvangen","Met je voet tegenhouden","NOOIT opvangen — laat de cilinder vallen en spring direct aan de kant","Aan de afsluiter omhoog trekken"],"correct":2},{"question":"Hoeveel 50-liter cilinders mag één medewerker volgens de SOL Arbo-richtlijn maximaal per shift handmatig in- en uitrollen bij het vullen?","options":["Maximaal 16 cilinders per persoon per shift","Maximaal 60 cilinders","Onbeperkt","Maximaal 50 cilinders"],"correct":0},{"question":"Waarom mag je een cilinder nooit horizontaal over de vloer rollen of aan de afsluiter verplaatsen?","options":["Omdat de vloer dan vies wordt","De afsluiter kan beschadigen of openslaan tegen een obstakel en etiketten/lak raken beschadigd","Dat gaat te langzaam","Alleen bij lege cilinders mag dat wel"],"correct":1}]$soltb$, 4);

  -- 19. Veilig Werken met de Elektrische Pompwagen
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veilig Werken met de Elektrische Pompwagen$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Werken met de Elektrische Pompwagen$soltb$,
      $soltb$Inspectie vóór gebruik, veilig meelopen naast de truck, omgaan met kuilen/bochten en veilig laden en lossen op vrachtwagen en laadklep.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-19.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-19.jpg$soltb$,
      'published',
      now(),
      19,
      8,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Inspectie vóór gebruik, veilig meelopen naast de truck, omgaan met kuilen/bochten en veilig laden en lossen op vrachtwagen en laadklep.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-19.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-19.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 19,
        estimated_duration_minutes = 8,
        is_mandatory = false,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Vóór, tijdens en na het rijden met de elektrische pompwagen$soltb$, $soltb$<p>De elektrische pompwagen verlaagt de fysieke belasting aanzienlijk, maar brengt door het eigen gewicht en de lading <strong>aanrijd- en beknellingsgevaar</strong> met zich mee.</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Controle vóór gebruik</h4>
    <ul>
      <li>Controleer of de batterij voldoende geladen is.</li>
      <li>Inspecteer op aanrijdschade, scheve vorken en beschadigde wielen.</li>
      <li>Verwijder zelf wikkelfolie, plastic en touwtjes tussen de vorkwielen.</li>
      <li>Meld gebreken direct bij de <strong>shift leader</strong>.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Tijdens &amp; na het rijden</h4>
    <ul>
      <li><strong>Loop naast de pompwagen</strong> (niet recht ervoor of erachter) om je voeten en enkels te beschermen!</li>
      <li>Let op de beperkte bodemspeling: vermijd putten en kuilen en neem bochten rustig.</li>
      <li>Parkeer bij pauze of einde taak op een veilige plek: houd <strong>looppaden, rijroutes, vluchtwegen en nooduitgangen vrij</strong>.</li>
    </ul>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Kritische regel bij Vrachtwagen &amp; Laadklep</div>
  Houd altijd veilige afstand tot de rand en let op de draaicirkel: <strong>maak de draai NOOIT op de laadklep zelf, maar altijd ín de vrachtwagen!</strong>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Elektrische Pompwagen$soltb$, $soltb$[{"text":"Batterij en vorkwielen gecontroleerd; los plastic of touw bij de wielen verwijderd"},{"text":"Ik loop tijdens het verplaatsen naast de truck zodat mijn voeten beschermd blijven"},{"text":"Bij laden/lossen draai ik nooit op de laadklep, maar uitsluitend binnen in de vrachtwagen"},{"text":"Ik parkeer de pompwagen buiten looppaden, vluchtwegen en nooduitgangen"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Elektrische Pompwagen$soltb$, $soltb$[{"question":"Waar loop je ten opzichte van de elektrische pompwagen tijdens het rijden?","options":["Recht voor de pompwagen uit (achteruit lopend)","Naast de truck, om je voeten tegen aanrijding en beknelling te beschermen","Zittend op de vorken","Maakt niet uit"],"correct":1},{"question":"Wat is de verplichte regel bij het laden of lossen van een vrachtwagen met laadklep?","options":["Snel schuin op de laadklep draaien","Maak de draai nooit op de laadklep, maar altijd in de vrachtwagen zelf","Met twee pallets op elkaar over de laadklep rijden","De pompwagen op de laadklep geparkeerd laten staan tijdens pauze"],"correct":1}]$soltb$, 3);

  -- 20. Veilig Gebruik van Warmtepistolen (SF.018.a)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veilig Gebruik van Warmtepistolen (SF.018.a)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Gebruik van Warmtepistolen (SF.018.a)$soltb$,
      $soltb$Veiligheidsregels voor het krimpen van sleeves en afsluiter-seals met warmtepistolen (max. 2000W, ATEX-verbod, afkoelen in houder en positie van de rode scheurstrip).$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-20.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-20.jpg$soltb$,
      'published',
      now(),
      20,
      8,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Veiligheidsregels voor het krimpen van sleeves en afsluiter-seals met warmtepistolen (max. 2000W, ATEX-verbod, afkoelen in houder en positie van de rode scheurstrip).$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-20.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-20.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 20,
        estimated_duration_minutes = 8,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Risico's & Verplichte Voorzorgen (SF.018.a / Safety Alert 2020/04)$soltb$, $soltb$<p>Warmtepistolen (föhns) worden dagelijks gebruikt voor het aanbrengen van medicinale sleeves en krimpseals, maar brengen serieuze risico's mee: <strong>brandwonden, brand (papier/labels/sleeves), elektrocutie, struikelen over het snoer en explosiegevaar</strong>.</p>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">STRIKT VERBODEN bij Warmtepistolen</div>
  • <strong>VERBODEN in het ATEX-gebied (formeerhok)!</strong><br/>
  • Verboden te gebruiken bij een defecte schakelaar/knop, met elektrische adapters of met een zelf gewisselde stekker.<br/>
  • Richt de hete luchtstroom nooit naar jezelf of collega's en leg een warme kop nooit ergens tegenaan.<br/>
  • Gebruik de stroomkabel nooit om het pistool aan te dragen, op te hangen of de stekker uit het stopcontact te trekken.
</div>
<ul>
  <li><strong>Plaatsing &amp; opbergen:</strong> Zet het pistool altijd in de <strong>vaste houder</strong> (of stabiel met de <strong>kop omhoog</strong> zodat hij niet kan omvallen). Berg het pistool pas elders op wanneer het <strong>volledig is afgekoeld</strong>.</li>
  <li><strong>Technische eisen:</strong> Maximaal vermogen <strong>2000 W</strong> (NR.016.DITP), voorzien van geldige <strong>jaarlijkse keuring</strong>, snoer struikelvrij geleid en vrij van losse bijsluiters/etiketten.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Krimpfolies op afsluiters correct aanbrengen</div>
  Plaats de krimpfolie altijd met het <strong>rode puntje (de scheurstrip) naar boven</strong> en <strong>krimp NIET rechtstreeks op de scheurstrip</strong>, zodat de klant het seal probleemloos kan openen!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Werken met het Warmtepistool$soltb$, $soltb$[{"text":"Ik bevind mij NIET in een ATEX-zone (formeerhok) en er liggen geen brandbare papieren/labels vlakbij"},{"text":"Knop, snoer, stekker en jaarlijkse keuringssticker van het warmtepistool (max. 2000W) zijn in orde"},{"text":"Bij krimpfolies op afsluiters zit het rode puntje (scheurstrip) boven en krimp ik niet op de scheurstrip"},{"text":"Na gebruik zet ik het pistool in de houder / met de kop omhoog en berg het pas na volledige afkoeling op"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Warmtepistolen (SF.018.a)$soltb$, $soltb$[{"question":"Waar mag een warmtepistool onder geen enkele voorwaarde worden meegenomen of gebruikt?","options":["Bij medicinale zuurstofcilinders na het vullen","In het ATEX-gebied (formeerhok) of nabij brandbare/ontvlambare stoffen","Op een werkbank met houder","In Tilburg"],"correct":1},{"question":"Hoe breng je een krimpfolie (seal) op een cilinderafsluiter correct aan?","options":["Met het rode puntje naar beneden en extra lang op de strip verhitten","Met het rode puntje (scheurstrip) naar boven en NIET op de scheurstrip zelf krimpen","Met een open gasbrander","Scheef over de afsluiter"],"correct":1},{"question":"Hoe zet je een warmtepistool weg direct na gebruik?","options":["Direct warm in een gesloten la leggen","Aan het snoer ophangen","In de houder (of stabiel met de kop omhoog); pas elders opbergen als hij helemaal is afgekoeld","Op een stapel papieren bijsluiters leggen"],"correct":2}]$soltb$, 3);

  -- 21. Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)$soltb$,
      $soltb$Visuele keuring vóór elk gebruik, controle van het blauwe EN 12195-2 label, afkeurcriteria en veilig vastzetten van cilinders zonder contact met afsluiters.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-21.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-21.jpg$soltb$,
      'published',
      now(),
      21,
      8,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Visuele keuring vóór elk gebruik, controle van het blauwe EN 12195-2 label, afkeurcriteria en veilig vastzetten van cilinders zonder contact met afsluiters.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-21.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-21.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 21,
        estimated_duration_minutes = 8,
        is_mandatory = false,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De Labelcheck & Afkeurcriteria van Spanbanden$soltb$, $soltb$<p>Een spanband is een arbeidsmiddel zonder vaste vervaldatum: een oudere band mag gebruikt worden <strong>mits deze voldoet aan EN 12195-2 én vóór ieder gebruik door jou visueel is goedgekeurd</strong>.</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Het blauwe label (verplicht aanwezig!)</h4>
    <ul>
      <li>Moet <strong>aanwezig, onbeschadigd en leesbaar</strong> zijn.</li>
      <li>Vermeldt <strong>EN 12195-2</strong> en de <strong>LC</strong> (<em>Lashing Capacity</em> bij direct sjorren).</li>
      <li>Bevat geen STF-waarde → niet gebruiken voor neersjorren over een lading.</li>
      <li><strong>"Niet voor hijsen!" / "Not for lifting":</strong> gebruik een spanband NOOIT als hijsmiddel!</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Direct afkeuren bij:</h4>
    <ul>
      <li>Ontbrekend, onleesbaar of doorgesneden label.</li>
      <li>Insnijdingen, scheuren, sterke slijtage in het weefsel of beschadigde stiksels.</li>
      <li>Vervormde, verroeste of haperende ratels, gespen of haken.</li>
      <li>Aantasting door chemicaliën, hitte/vuur of scherpe randen.</li>
    </ul>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Specifieke regel voor Gascilinders</div>
  Zorg er altijd voor dat spanbanden om de cilinderbody lopen en <strong>de afsluiters / kranen NOOIT raken!</strong>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Spanband vóór gebruik$soltb$, $soltb$[{"text":"Het blauwe EN 12195-2 label is aanwezig en volledig leesbaar"},{"text":"Bandweefsel en stiksels zijn vrij van insnijdingen, rafels en chemische schade"},{"text":"Ratel en haken werken soepel en zijn niet vervormd of doorgeroest"},{"text":"De spanband zit strak om de cilinderbody en raakt nergens een afsluiter of scherpe rand"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Spanbanden$soltb$, $soltb$[{"question":"Mag een spanband waarvan het blauwe EN 12195-2 label ontbreekt of onleesbaar is nog gebruikt worden als het weefsel er goed uitziet?","options":["Ja, zolang de ratel werkt","Nee, een ontbrekend of onleesbaar label betekent direct afkeuren en niet gebruiken","Alleen voor lege cilinders","Ja, tot 5 jaar oud"],"correct":1},{"question":"Waarop moet je specifiek letten bij het vastzetten van gascilinders met een spanband?","options":["De spanband om de afsluiters trekken zodat ze niet draaien","Zorgen dat de spanband de afsluiters/kranen NOOIT raakt en nooit als hijsmiddel wordt gebruikt","Een knoop in de spanband leggen voor extra spanning","De ratel met een buis verlengen"],"correct":1}]$soltb$, 3);

  -- 22. Elektrisch Handgereedschap — NEN 3140 (20.006)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Elektrisch Handgereedschap — NEN 3140 (20.006)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Elektrisch Handgereedschap — NEN 3140 (20.006)$soltb$,
      $soltb$Arbeidsmiddeleninstructie elektrisch handgereedschap (20.006): dubbele isolatie, 30 mA aardlekschakelaar, jaarlijkse NEN 3140 keuring, besloten ruimtes/ATEX en dodemansknop bij slijpmachines.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-22.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-22.jpg$soltb$,
      'published',
      now(),
      22,
      9,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Arbeidsmiddeleninstructie elektrisch handgereedschap (20.006): dubbele isolatie, 30 mA aardlekschakelaar, jaarlijkse NEN 3140 keuring, besloten ruimtes/ATEX en dodemansknop bij slijpmachines.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-22.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-22.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 22,
        estimated_duration_minutes = 9,
        is_mandatory = false,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Eisen en Inspectie vóór Gebruik (NEN 3140)$soltb$, $soltb$<ul>
  <li>Gebruik uitsluitend <strong>dubbel geïsoleerd</strong> gereedschap op een circuit met een <strong>aardlekschakelaar van max. 30 mA</strong> en een geldige <strong>jaarlijkse NEN 3140 keuring</strong>.</li>
  <li><strong>Controleer vóór elk gebruik:</strong>
    <ul>
      <li>Isolatie van het snoer (<strong>max. 2 meter</strong> conform NEN 3140): beschadigd snoer <strong>NOOIT met tape repareren</strong>, maar volledig laten vervangen!</li>
      <li>Stekker moet <strong>aangespoten</strong> en onbeschadigd zijn.</li>
      <li>Schakelaar en koolborstels werken zonder haperen of vonken.</li>
    </ul>
  </li>
  <li><strong>Slijpmachines:</strong> Elektrische handslijpmachines moeten voorzien zijn van een goed werkende <strong>dodemansknop</strong>; machines <strong>&gt; 2000 W</strong> moeten daarnaast een <strong>inschakelbeveiliging</strong> hebben.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Belangrijke verboden bij elektrisch gereedschap</div>
  • <strong>Gebruik GEEN 220 V gereedschap in besloten ruimtes!</strong><br/>
  • Gebruik in explosiegevaarlijke (ATEX) omgeving uitsluitend gecertificeerd explosieveilig gereedschap.<br/>
  • Niet gebruiken in natte/vochtige omstandigheden; draag geen losse kleding of sieraden bij draaiende delen.<br/>
  • Verwijder eerst boorkopsleutels, zet het werkstuk vast in klem/bankschroef en <strong>haal altijd de stekker eruit</strong> bij het wisselen van boor of slijpschijf!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Elektrisch Handgereedschap$soltb$, $soltb$[{"text":"Jaarlijkse NEN 3140 keuringssticker is geldig; aangespoten stekker en snoer zijn onbeschadigd"},{"text":"Ik draag geen sieraden of loshangende kleding en draag de vereiste PBM's (veiligheidsbril/gehoorbescherming)"},{"text":"Werkstuk zit vastgeklemd en losse boorkopsleutels zijn verwijderd vóór inschakelen"},{"text":"Ik schakel de stroom volledig uit bij wisselen van schijf/boor en draag het gereedschap nooit aan het snoer"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Elektrisch Handgereedschap (20.006)$soltb$, $soltb$[{"question":"Wat doe je als de isolatie van het snoer van een elektrisch handgereedschap beschadigd is?","options":["Netjes omwikkelen met isolatietape en doorwerken","Het snoer niet zelf repareren, maar het gereedschap buiten gebruik stellen en het snoer laten vervangen","Alleen gebruiken op droge vloeren","Een verlengsnoer eraan knopen"],"correct":1},{"question":"Welke regel geldt voor 220 V elektrisch gereedschap in besloten ruimtes?","options":["Altijd toegestaan met handschoenen","Gebruik GEEN 220 V gereedschap in besloten ruimtes!","Alleen toegestaan zonder aardlekschakelaar","Alleen toegestaan met een snoer van 20 meter"],"correct":1},{"question":"Waarmee moet elke elektrisch aangedreven handslijpmachine verplicht zijn uitgerust?","options":["Een vastzetknop zodat hij blijft draaien als je hem neerlegt","Een goed werkende dodemansknop (en boven 2000 W ook een inschakelbeveiliging)","Een losse stekker","Geen beschermkap"],"correct":1}]$soltb$, 3);

  -- 23. Veilig Werken met Handgereedschap (20.007)
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Veilig Werken met Handgereedschap (20.007)$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Werken met Handgereedschap (20.007)$soltb$,
      $soltb$Arbeidsmiddeleninstructie handgereedschap (20.007): voorkomen van uitschieten en wegschietende bramen bij hamers, ring-/moersleutels, schroevendraaiers, inbussleutels, vijlen en beitels.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-23.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-23.jpg$soltb$,
      'published',
      now(),
      23,
      8,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Arbeidsmiddeleninstructie handgereedschap (20.007): voorkomen van uitschieten en wegschietende bramen bij hamers, ring-/moersleutels, schroevendraaiers, inbussleutels, vijlen en beitels.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-23.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-23.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 23,
        estimated_duration_minutes = 8,
        is_mandatory = false,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Eisen per Type Handgereedschap (20.007)$soltb$, $soltb$<p>Ernstige hand- en oogletsels ontstaan vaak door gereedschap te gebruiken waarvoor het niet bedoeld is (zoals een schroevendraaier als beitel), door bramen of door het verlengen van sleutels met een pijp.</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Gereedschap</th>
        <th>Veiligheidseisen &amp; Gebruiksregels</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Ring- &amp; moersleutels</strong></td>
        <td>Gebruik bij voorkeur een <strong>ringsleutel boven een steek-/moersleutel</strong>. Goed passend (geen vulplaatjes!), bek zonder bramen, en <strong>de steel NOOIT verlengen</strong> met een pijp!</td>
      </tr>
      <tr>
        <td><strong>Inbussleutels</strong></td>
        <td>Exact passende maat; vervormingshoek max. 30°; <strong>nooit verlengen met een pijp en nooit met een hamer op slaan</strong>.</td>
      </tr>
      <tr>
        <td><strong>Hamers &amp; Slaggereedschap</strong></td>
        <td>Gave, gladde steel stevig geborgd in de kop; <strong>geen bramen</strong> op kop of beitel (weggeslagen bramen zijn projectielen!); handbescherming op beitels + <strong>altijd veiligheidsbril dragen</strong>!</td>
      </tr>
      <tr>
        <td><strong>Schroevendraaiers &amp; Vijlen</strong></td>
        <td>Juiste maat, stevig vastzittend heft (bij los heft direct afkeuren!), schroevendraaier nooit als beitel of koevoet gebruiken.</td>
      </tr>
      <tr>
        <td><strong>Tangen &amp; Zagen</strong></td>
        <td>Tangbek en scharnier schoon en braamvrij; zaagblad scherp, goed ingespannen met de <strong>zaagtanden naar voren</strong>.</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Handgereedschap$soltb$, $soltb$[{"text":"Ik gebruik elk stuk handgereedschap uitsluitend waarvoor het ontworpen is (exact passende maat)"},{"text":"Hamers, beitels en sleutels zijn vrij van bramen en hebben stevige heften/stelen"},{"text":"Ik verleng sleutels of inbussleutels NOOIT met een pijp"},{"text":"Bij elk gebruik van slaggereedschap draag ik verplicht een veiligheidsbril en handschoenen"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Handgereedschap (20.007)$soltb$, $soltb$[{"question":"Welke sleutel heeft veiligheidshalve de voorkeur en wat mag je nooit met de steel doen?","options":["Steeksleutel met een vulplaatje en een stuk pijp erop","Ringsleutel boven moersleutel, exact passend en de steel NOOIT verlengen","Waterpomptang op hoge-drukkoppelingen","Inbussleutel losslaan met een hamer"],"correct":1},{"question":"Waarom zijn bramen op de kop van een hamer of beitel gevaarlijk en welke PBM is altijd verplicht bij slaggereedschap?","options":["Bramen kunnen als scherpe metaalsplinters wegschieten; draag altijd een veiligheidsbril","Alleen omdat het gereedschap dan zwaarder wordt","Alleen gehoorbescherming is voldoende","Bramen geven juist extra grip"],"correct":0}]$soltb$, 3);

  -- 24. Legionellapreventie op de Werkvloer
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Legionellapreventie op de Werkvloer$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Legionellapreventie op de Werkvloer$soltb$,
      $soltb$Hoe legionellabacteriën groeien (20–50 °C in stilstaand water), besmetting via waternevel, ziekteverschijnselen en de beheersmaatregelen van SOL Nederland.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-24.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-24.jpg$soltb$,
      'published',
      now(),
      24,
      8,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Hoe legionellabacteriën groeien (20–50 °C in stilstaand water), besmetting via waternevel, ziekteverschijnselen en de beheersmaatregelen van SOL Nederland.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-24.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-24.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 24,
        estimated_duration_minutes = 8,
        is_mandatory = false,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wanneer groeit Legionella en hoe raak je besmet?$soltb$, $soltb$<p><strong>Legionella</strong> groeit in stilstaand of langzaam stromend water bij een temperatuur tussen <strong>20 °C en 50 °C</strong> (optimaal rond <strong>37 °C</strong>), vooral waar bezinksel aanwezig is (zoals ongebruikte waterslangen, nooddouches, boilers, koeltorens en hogedrukspuiten).</p>
<ul>
  <li><strong>Besmettingsroute:</strong> Uitsluitend door het <strong>inademen van besmette waternevel</strong> (aerosolen) tot diep in de longen. Het drinken van water vormt géén risico en de ziekte is niet besmettelijk van mens op mens.</li>
  <li><strong>Ziektebeeld (incubatietijd 2–19 dagen, gem. 5–6 dagen):</strong> Kan leiden tot lichte <em>legionellagriep</em> óf ernstige <strong>veteranenziekte</strong> (snel opkomende hoofdpijn, spierpijn, longontsteking met koorts &gt; 39 °C, hoesten en kortademigheid — zonder tijdige antibiotica levensbedreigend).</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Beheersmaatregelen &amp; PBM bij geconstateerde besmetting</div>
  • <strong>Temperatuurbeheersing:</strong> Koudwaterleidingen <strong>&lt; 20 °C</strong> en warmwaterleidingen <strong>&gt; 70 °C</strong>.<br/>
  • <strong>Circulatie, periodiek doorspoelen</strong> van waterslangen en (nood)douches zonder verneveling, en periodieke wateranalyse.<br/>
  • Is er een legionellabesmetting geconstateerd en moet er gespoeld/gewerkt worden? Draag dan adembescherming met <strong>FFP3-filter</strong>!
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Legionellapreventie$soltb$, $soltb$[{"text":"Ik laat geen gevulde waterslangen langdurig stilstaand in de warmte/zon hangen"},{"text":"Bij het periodiek spoelen van waterslangen en douches voorkom ik verneveling"},{"text":"Bij werkzaamheden aan een besmet systeem draag ik adembescherming met FFP3-filter"}]$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Legionella$soltb$, $soltb$[{"question":"Bij welke watertemperatuur groeit de legionellabacterie en hoe raak je besmet?","options":["Onder 10 °C door het drinken van water","Tussen 20 en 50 °C (optimum 37 °C) in stilstaand water, door het inademen van besmette waternevel","Boven 80 °C via huidcontact","Door overdracht van collega op collega"],"correct":1},{"question":"Welke temperatuurregels en adembescherming (bij besmetting) gelden in het legionellabeheersplan?","options":["Koud water < 20 °C, warm water > 70 °C, en bij geconstateerde besmetting een FFP3-masker","Alle leidingen op 37 °C houden en een stofkapje FFP1","Alleen in de winter spoelen","Temperatuur maakt niet uit"],"correct":0}]$soltb$, 3);

  -- 25. Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat
  SELECT id INTO v_tb_id FROM public.toolboxes WHERE lower(trim(title)) = lower(trim($soltb$Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat$soltb$)) LIMIT 1;
  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat$soltb$,
      $soltb$Goed werkgeverschap en goed werknemerschap (BW art. 7:611): voorkomen en melden van grensoverschrijdend gedrag en te hoge werkdruk, inclusief interne en externe vertrouwenspersonen.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-25.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-25.jpg$soltb$,
      'published',
      now(),
      25,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Goed werkgeverschap en goed werknemerschap (BW art. 7:611): voorkomen en melden van grensoverschrijdend gedrag en te hoge werkdruk, inclusief interne en externe vertrouwenspersonen.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-25.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-25.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 25,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat valt onder Psychosociale Arbeidsbelasting (PSA)?$soltb$, $soltb$<p>Een veilige werkplek bij SOL Nederland betekent zowel fysieke veiligheid als sociale veiligheid (onderdeel van goed werkgeverschap, Burgerlijk Wetboek art. 7:611). PSA omvat twee hoofdthema's:</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Grensoverschrijdend gedrag (Nultolerantie)</h4>
    <ul>
      <li><strong>Pesten:</strong> buitensluiten of vernederen (ook "onder het mom van een grapje").</li>
      <li><strong>Intimidatie:</strong> schelden, schreeuwen of bedreigen.</li>
      <li><strong>Discriminatie:</strong> op afkomst, leeftijd, geslacht of gerichtheid.</li>
      <li><strong>Lichamelijke agressie:</strong> duwen, slaan of schoppen.</li>
      <li><strong>Seksuele intimidatie:</strong> ongewenste opmerkingen of aanrakingen (sinds 1 juli 2024 ook wettelijk strafbaar in het openbaar/op het werk).</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Te hoge werkdruk</h4>
    <ul>
      <li>Bespreek signalen van overbelasting tijdig met je <strong>leidinggevende en/of HR</strong>.</li>
      <li><strong>Piekbelasting:</strong> (deel)taken tijdelijk verdelen over meerdere collega's.</li>
      <li><strong>Structureel te hoge belasting:</strong> takenpakket structureel herverdelen.</li>
      <li><strong>Uitval:</strong> voor key-functies zijn deeltaken geborgd via back-ups.</li>
    </ul>
  </div>
</div>$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Vertrouwenspersonen & Meldpunten bij SOL Nederland$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Waar kun je vertrouwelijk terecht? (Personeelshandboek Hfdst. 4)</div>
  • <strong>Interne vertrouwenspersoon:</strong> De HR Manager van SOL Nederland.<br/>
  • <strong>Externe vertrouwenspersoon:</strong> Via case manager bij de arbodienst, <strong>Laura Möhlman — tel. 030-2572914</strong> (altijd een boodschap inspreken voor terugbelcontact).<br/>
  • <strong>Te hoge werkdruk:</strong> Rechtstreeks bespreken met je direct leidinggevende en/of HR.
</div>
<p>Afhankelijk van de ernst van grensoverschrijdend gedrag hanteert SOL een strikt sanctiebeleid (van officiële waarschuwing of inhouding bonus tot non-actiefstelling of ontslag). <em>"Als de onderlinge relaties goed en respectvol zijn, komen we er inhoudelijk ook altijd samen uit."</em></p>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Respectvol & Gezond Samenwerken$soltb$, $soltb$[{"text":"Ik draag actief bij aan een respectvolle werksfeer en accepteer geen pestgedrag ('grapjes' ten koste van een ander)"},{"text":"Bij piek- of structurele werkdruk trek ik tijdig aan de bel bij mijn leidinggevende of HR"},{"text":"Ik weet dat ik zowel intern (HR Manager) als extern (Arbodienst: 030-2572914) vertrouwelijk terechtkan"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Psychosociale Arbeidsbelasting (PSA)$soltb$, $soltb$[{"question":"Welke twee hoofdonderwerpen vallen onder Psychosociale Arbeidsbelasting (PSA)?","options":["Alleen tilgewichten en geluid","Grensoverschrijdend gedrag en te hoge werkdruk","Alleen vakantieplanning","Alleen fysieke struikelgevaren"],"correct":1},{"question":"Bij wie kun je terecht als je vertrouwelijk grensoverschrijdend gedrag wilt bespreken of melden?","options":["Uitsluitend op sociale media","Bij de interne vertrouwenspersoon (HR Manager) of de externe vertrouwenspersoon via de arbodienst (Laura Möhlman, tel. 030-2572914)","Dat kan nergens gemeld worden","Alleen bij een externe klant"],"correct":1}]$soltb$, 4);

END $outer$;

-- Ensure UPDATE RLS policy exists on toolbox_completions so .upsert(..., { onConflict: 'toolbox_id,user_id' }) succeeds
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'toolbox_completions'
      AND policyname = 'Users can update own completions'
  ) THEN
    CREATE POLICY "Users can update own completions"
      ON public.toolbox_completions
      FOR UPDATE
      USING (auth.uid() = user_id OR public.is_admin())
      WITH CHECK (auth.uid() = user_id OR public.is_admin());
  END IF;
END $$;
