-- Upgrade all 25 SOL Nederland Toolboxes:
-- 1. Plain Dutch (B1/A2) tailored to practical operators & supervisors
-- 2. Fixed typos (restdukventiel -> restdrukventiel, eigendommer -> eigenaar, 220 V -> 230 V, generic productieleider)
-- 3. Added 24 crisp SOL-branded SVG infographics + official ADR/GHS hazard diamonds
-- 4. Replaced unsafe/broken cover images (tb-18 valve grab, tb-20 red strip, tb-06 clipped text, tb-12 clipped slide)
-- 5. Expanded every quiz to >= 4 practical questions with instant explanations
-- 6. Added all 3 Fakkelbrand demo videos & all 7 Food Safety Culture Pill links
-- 7. Added a 5-min Supervisor discussion box to every toolbox
-- Idempotent: preserves existing toolbox UUIDs so toolbox_completions & toolbox_sessions stay linked.

DO $outer$
DECLARE
  v_tb_id uuid;
BEGIN

  -- 1. Veiligheidstraining Zuurstof (O₂) — SF.004.c
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Zuurstof (O₂) — SF.004.c$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Zuurstof (O₂) — SF.004.c$soltb$,
      $soltb$Gevaren van gasvormige en vloeibare zuurstof (EIGA Doc 23.03/18), vetvrij werken, geschikte materialen en verplichte bescherming bij cilinders en dewars.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
      'published',
      now(),
      1,
      14,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Gevaren van gasvormige en vloeibare zuurstof (EIGA Doc 23.03/18), vetvrij werken, geschikte materialen en verplichte bescherming bij cilinders en dewars.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-01.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 1,
        estimated_duration_minutes = 14,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$In één oogopslag: hoeveel zuurstof is veilig & wat draag je?$soltb$, $soltb$/toolbox-images/diagrams/zuurstof-meter-en-pbm.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat is zuurstof? (EIGA Doc 23.03/18)$soltb$, $soltb$<p>Zuurstof (<strong>O₂</strong>) zie je niet, ruik je niet en proef je niet. In normale lucht zit ongeveer <strong>21% zuurstof</strong>.</p>
<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_5.1.svg" alt="ADR 5.1 · Oxiderend"/><div><strong>ADR 5.1 · Oxiderend</strong><br/><span>Laat brand veel sneller gaan</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS03.svg" alt="GHS03 · Brandbevorderend"/><div><strong>GHS03 · Brandbevorderend</strong><br/><span>Pas op met vet en vuur</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS04.svg" alt="GHS04 · Gas onder druk"/><div><strong>GHS04 · Gas onder druk</strong><br/><span>Cilinder kan barsten bij hitte</span></div></div>
</div>
<div class="sol-grid-2">
  <div class="sol-card sol-dont">
    <h4>Te veel zuurstof (&gt; 23% O₂)</h4>
    <p>Zuurstof brandt zelf niet. Maar het maakt <strong>vuur veel heter en sneller</strong>. Met extra zuurstof vliegen kleding, olie en zelfs metaal razendsnel in brand.</p>
  </div>
  <div class="sol-card sol-dont">
    <h4>Te weinig zuurstof (&lt; 19% O₂)</h4>
    <p>Je merkt het niet op tijd. Je valt plots flauw en kunt stikken. Een <strong>besloten ruimte</strong> mag je alleen in met een werkvergunning en een gasmeter (~21% O₂).</p>
  </div>
</div>
<div class="sol-callout sol-callout-sky">
  <div class="sol-callout-title">Koude vloeibare zuurstof (dewars &amp; tanks)</div>
  Vloeibare zuurstof vormt bij lekken een <strong>dikke witte wolk</strong>. Dat koude gas is <strong>zwaarder dan lucht</strong>. Het zakt in putten, kelders en sleuven. <strong>Blijf altijd uit de wolk!</strong>
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>Brandbevorderend / oxiderend:</strong> Laat andere dingen (zoals olie, hout of kleding) heftig branden.</li>
    <li><strong>Cryogeen:</strong> IJskoud vloeibaar gas (bijv. −183 °C bij vloeibare zuurstof). Geeft direct brandwonden door kou.</li>
    <li><strong>Zuurstofverrijking:</strong> Er zit meer dan normale lucht (meer dan 21%–23%) zuurstof in een ruimte of in je kleding.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Vetvrij werken, materialen & kleding luchten$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">STOP — Gebruik zuurstof NOOIT als perslucht!</div>
  Nooit voor banden oppompen, nooit voor luchtgereedschap en nooit om een motor te starten.
</div>
<ul>
  <li><strong>100% schoon en vetvrij:</strong> Olie, vet, handcrème en vies Teflon kunnen in zuurstof <strong>vanzelf in brand vliegen</strong>. Houd handen, doeken, gereedschap en koppelingen altijd schoon.</li>
  <li><strong>Alleen geschikte materialen:</strong> In zuivere zuurstof branden bijna alle materialen — zelfs staal. Gebruik alleen vrijgegeven spullen (zoals schoon koper/messing en <strong>Viton/FKM O-ringen</strong>).</li>
  <li><strong>Kleding luchten (15 minuten!):</strong> Ben je in een ruimte met te veel zuurstof geweest? Hang uit en lucht je kleding <strong>minstens 15 minuten buiten</strong> vóórdat je rookt of bij vonken komt.</li>
  <li><strong>Geen vuur of laswerk:</strong> Niet roken en geen vonken. Moet er gelast worden? Eerst meten én een werkvergunning regelen.</li>
</ul>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Veilig vullen, dewars & verplichte bescherming (PBM’s)$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Cilinders vullen</h4>
    <ul>
      <li>Zet elke cilinder <strong>vol op de bodem</strong> van pallet, rek of trolley. Laat hem nooit aan de slang hangen.</li>
      <li>Doe altijd eerst je <strong>controle vóór het vullen</strong> (prefilling checks).</li>
      <li>Water/vocht in een cilinder geeft roest. Dan wordt de wand zwak en kan hij barsten.</li>
      <li>Losse cilinders: altijd <strong>beschermkap erop</strong> en vastzetten.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Dewars &amp; vloeibare opslag</h4>
    <ul>
      <li>Houd het tankplatform schoon, vet- en olievrij.</li>
      <li>Let op tankdruk, niveau en overdrukbeveiliging.</li>
      <li><strong>Dewars vullen:</strong> alleen op beton of steen. <strong>Nooit op asfalt of hout!</strong> (Brand- en ontploffingsgevaar.)</li>
    </ul>
  </div>
</div>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Draag de juiste kleding — GEEN smeltende stof!</div>
  Synthetische kleding (zoals polyester of fleece) <strong>smelt vast in je huid</strong> bij brand.<br/>
  <strong>Cilinders:</strong> veiligheidsschoenen, brandvertragende jas/shirt met lange mouwen, schone lederen handschoenen.<br/>
  <strong>Dewars (vloeibaar):</strong> gelaatsscherm, gehoorbescherming, brandvertragende lange mouwen en <strong>cryogene handschoenen</strong>.
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Praktijkchecklist: Werken met zuurstof$soltb$, $soltb$[{"text":"Handen, handschoenen, gereedschap en koppelingen zijn 100% schoon en vetvrij"},{"text":"Ik draag brandvertragende kleding met lange mouwen (geen fleece of polyester)"},{"text":"Elke cilinder staat vol op de bodem en hangt nooit aan de vulaansluiting"},{"text":"Dewars vul ik alleen op beton/steen (geen asfalt of hout) met scherm en cryogene handschoenen"},{"text":"Na te veel zuurstof in de lucht lucht ik mijn kleding minstens 15 minuten buiten"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Veiligheidstraining Zuurstof (TE.a.SF.004)$soltb$, $soltb$[{"question":"Wat is het grootste gevaar van zuurstof (O₂)?","options":["Het is zelf brandbaar","Het is giftig","Het laat vuur veel sneller en feller branden (brandbevorderend)","Het maakt je slaperig"],"correct":2,"explanation":"Zuurstof brandt zelf niet, maar zorgt dat olie, kleding en zelfs metaal razendsnel en hevig kunnen verbranden."},{"question":"Welke twee dingen zorgen samen voor het grootste gevaar bij zuurstof vullen?","options":["Koud weer en een schone O-ring","Vet/vuil of verkeerde materialen samen met extra zuurstof","Te veel ventilatie en een werkvergunning","Stikstof en argon in dezelfde hal"],"correct":1,"explanation":"Vet, olie, handcrème of vuile onderdelen kunnen in zuurstof spontaan ontbranden."},{"question":"Stelling: Koud zuurstofgas uit een lek is lichter dan lucht en vliegt meteen omhoog.","options":["Juist","Fout — koud zuurstofgas is zwaarder dan lucht en blijft laag hangen"],"correct":1,"explanation":"Daarom zakt de witte dampwolk in putten, kelders en sleuven. Blijf altijd uit de wolk."},{"question":"Hoe lang moet je kleding luchten na werk in een ruimte met te veel zuurstof?","options":["2 minuten","5 minuten","Minstens 15 minuten buiten","Niet nodig als je je handen wast"],"correct":2,"explanation":"Zuurstof blijft in stof hangen. Pas na 15 minuten goed luchten buiten is je kleding weer veilig."},{"question":"Welk materiaal reageert NIET heftig met zuurstof (als het 100% schoon is)?","options":["Olie en vet","Handcrème of poetsdoek","Vervuild Teflon","Schoon koper of beton"],"correct":3,"explanation":"Alleen goedgekeurde schone materialen zoals koper, messing, beton en Viton/FKM zijn veilig."},{"question":"Mag je zuurstof gebruiken als perslucht (bijv. voor een band of stof wegblazen)?","options":["Ja, in de buitenlucht wel","Nee, NOOIT — levensgevaarlijk brand- en ontploffingsgevaar"],"correct":1,"explanation":"Kleding of vet kan direct ontbranden door een straal zuurstof."},{"question":"Waarom mag je een dewar met vloeibare zuurstof nooit op asfalt of hout vullen?","options":["Het asfalt wordt te glad","Vloeibare zuurstof kan met asfalt of hout heftig ontploffen/branden","Het weegt te zwaar","Alleen omdat de dewar dan vies wordt"],"correct":1,"explanation":"Asfalt en hout bevatten brandbare stoffen. Een plas vloeibare zuurstof maakt ze explosief."},{"question":"Welke bescherming is verplicht bij het vullen van zuurstof-dewars?","options":["Alleen veiligheidsschoenen","Gelaatsscherm, gehoorbescherming, brandvertragende lange mouwen en cryogene handschoenen","Latex handschoenen en korte mouwen","Alleen een veiligheidsbril"],"correct":1,"explanation":"Deze spullen beschermen je tegen bevriezing én tegen brandwonden."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Waar in ons eigen vulstation kan vet, olie of handcrème per ongeluk op een koppeling komen?</li>
    <li>Welke kleding draagt iedereen vandaag? Zit er smeltende stof (zoals een fleecevest) bij?</li>
    <li>Waar zakt een witte wolk naartoe als een dewar hier lekt?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Loop langs het zuurstofstation en check met één operator samen: zijn de handschoenen schoon, liggen de O-ringen apart en staan alle cilinders op de bodem?</p>
</div>$soltb$, 7);

  -- 2. Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Zuurstof Fakkelbrand — SOL Emmen (SF.006.e)$soltb$,
      $soltb$Hoe een zuurstof-fakkelbrand ontstaat (lekkage, snelle druk en vet/vuil), wat de 3 oorzaken zijn en de exacte noodstappen voor SOL Emmen.$soltb$,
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
    SET description = $soltb$Hoe een zuurstof-fakkelbrand ontstaat (lekkage, snelle druk en vet/vuil), wat de 3 oorzaken zijn en de exacte noodstappen voor SOL Emmen.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$De 3 oorzaken van een fakkelbrand — zo voorkom je hem$soltb$, $soltb$/toolbox-images/diagrams/fakkelbrand-driehoek.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Hoe ontstaat een steekvlam (fakkelbrand)?$soltb$, $soltb$<p>Bij het vullen van zuurstof (200–300 bar) gaat het bijna altijd mis door <strong>lekkage, te snel openen of vuil</strong>:</p>
<ul>
  <li><strong>Waar lekt het vaak?</strong> Tussen cilinderkraan en vulaansluiting, tussen koppelstuk en slang, of tussen kraan en koppelstuk.</li>
  <li><strong>Snelle druk geeft hitte:</strong> Gooi je een kraan in één keer open? Dan wordt de zuurstof ineens samengeperst en <strong>extreem heet</strong>. Denk aan een fietspomp die warm wordt — maar dan bij 200+ bar!</li>
  <li><strong>Zelfontbranding:</strong> Vet, olie, vuil of een kapotte O-ring vliegt door die hitte vanzelf in brand. Daarna <strong>brandt zelfs metaal mee als een lasvlam</strong>.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Welke O-ring mag bij zuurstof?</div>
  Alleen een gave O-ring van <strong>Viton / FKM</strong>. Bewaar ze schoon in een aparte lade — nooit gemengd met andere rubbers!
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>Adiabatische compressie:</strong> Gas wordt héél snel samengeperst en schiet in temperatuur omhoog. Voorkom je door de kraan altijd TRAAG open te draaien.</li>
    <li><strong>Viton / FKM:</strong> Speciaal rubber voor O-ringen dat veel beter tegen zuurstof kan.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$Video 1: Snelle druk geeft extreme hitte (adiabatische compressie)$soltb$, $soltb$https://www.youtube.com/watch?v=wWqODeTSJ8g$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Meer korte proeffilms (aanrader bij groepssessie)$soltb$, $soltb$<div class="sol-pill-links">
  <a class="sol-pill-link" href="https://www.youtube.com/watch?v=LrfHnKtKvws" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">2</span><span><strong>Zuurstof laat vuur exploderen</strong><br/>Zie hoe fel brand wordt met extra zuurstof.</span></a>
  <a class="sol-pill-link" href="https://www.youtube.com/watch?v=zFyqilT0ld0" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">3</span><span><strong>Olie en vuil branden vanzelf</strong><br/>Wat er gebeurt met vet in zuivere zuurstof.</span></a>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Noodschema: SOL Emmen vergeleken met SOL Tilburg$soltb$, $soltb$/toolbox-images/diagrams/fakkelbrand-emmen-vs-tilburg.svg$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Exacte stappen voor SOL Emmen$soltb$, $soltb$<p><span class="sol-loc-badge sol-loc-emmen">SOL EMMEN</span> Let op: in Tilburg werkt de noodknop anders!</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Bij zuurstoflekkage (geen brand)</h4>
    <ol>
      <li>Draai de hoofdafsluiter van de vulrekken <strong>TRAAG dicht</strong> (als dat veilig kan).</li>
      <li>Open de <strong>afblaas</strong> om de druk van het rek te halen.</li>
      <li>Blijf op afstand tot het sissen helemaal stopt.</li>
      <li>Maak de lekkage dicht of koppel af — <strong>NOOIT onder druk!</strong></li>
      <li>Opnieuw starten? Draai de kranen weer <strong>TRAAG open</strong>.</li>
    </ol>
  </div>
  <div class="sol-card sol-dont">
    <h4>2. Bij fakkelbrand / groot gevaar</h4>
    <ol>
      <li><strong>Meteen het gebouw uit!</strong> Breng jezelf en collega’s in veiligheid.</li>
      <li><strong>Stop buiten de pomp</strong> aan de zuurstoftank.</li>
      <li>Waarschuw <strong>BHV / hulpdiensten</strong> volgens het noodplan.</li>
    </ol>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Altijd aan bij aan- en afkoppelen</div>
  Veiligheidsschoenen · brandvertragende jas/shirt met lange mouwen (geen fleece/polyester) · schone lederen handschoenen.
</div>$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Preventiechecklist Fakkelbrand (SOL Emmen)$soltb$, $soltb$[{"text":"Alle cilinders staan vol op de bodem (hangen nooit aan een slang)"},{"text":"Aansluitingen en gereedschap zijn schoon en 100% vetvrij"},{"text":"De O-ring is helemaal heel en gemaakt van Viton / FKM"},{"text":"Ik draai zuurstofkranen altijd TRAAG open en dicht"},{"text":"Ik koppel NOOIT iets af waar nog druk op staat"},{"text":"Ik draag schoenen, brandvertragende lange mouwen en lederen handschoenen"}]$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Fakkelbrand SOL Emmen (TE.b.SF.006-Emmen)$soltb$, $soltb$[{"question":"Wat is de belangrijkste gevaareigenschap van zuurstof?","options":["Brandbaar","Giftig","Brandbevorderend","Inert"],"correct":2,"explanation":"Zuurstof voedt een brand zodat zelfs metaal als een steekvlam kan branden."},{"question":"Welke situatie kan leiden tot een fakkelbrand?","options":["Een nieuwe Viton O-ring gebruiken","Vet op de afsluiter of een lekkende koppeling","De hoofdafsluiter heel traag openen","Koude buitenlucht"],"correct":1,"explanation":"Vet/vuil en lekkages in combinatie met druk veroorzaken snelle zelfontbranding."},{"question":"Wat is in SOL Emmen de juiste volgorde bij een zuurstoflekkage?","options":["Eerst onder druk losdraaien → dan hoofdafsluiter dicht","1. Hoofdafsluiter rek TRAAG dicht → 2. Afblaas open → 3. Wachten tot druk weg is → 4. Afkoppelen","Met water koelen en doorvullen","Afblaas dichtlaten en pomp sneller zetten"],"correct":1,"explanation":"Eerst altijd de toevoer traag dicht en druk aflaten vóór je aan een koppeling komt."},{"question":"Waarom moet je een zuurstofkraan altijd TRAAG openen?","options":["Om het piepen te dempen","Tegen adiabatische compressie (extreme hittepiek door snelle druk)","Anders slijt het handwiel","Om minder gas te gebruiken"],"correct":1,"explanation":"Snel openen maakt het gas in milliseconden gloeiend heet."},{"question":"Wat doe je in SOL Emmen bij een echte fakkelbrand?","options":["Zelf blussen met een handblusser bij het rek","Meteen het gebouw verlaten, buiten de pomp bij de O₂-tank stoppen en BHV alarmeren","De cilinder naar buiten rollen","Wachten tot hij leeggebrand is"],"correct":1,"explanation":"Jouw veiligheid gaat voor alles: wegwezen en buiten de toevoer stoppen."},{"question":"Welke PBM’s zijn verplicht bij aan- en afkoppelen van zuurstofcilinders?","options":["Fleecevest en gewone tuinhandschoenen","Veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen","Alleen een helm en oordoppen","Alleen een bril"],"correct":1,"explanation":"Fleece smelt op de huid. Alleen brandvertragende kleding met lange mouwen beschermt goed."}]$soltb$, 8);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Wie kan precies aanwijzen waar buiten de knop zit om de zuurstofpomp te stoppen?</li>
    <li>Wat doe je als je tijdens drukte tóch de neiging hebt om de kraan snel open te draaien?</li>
    <li>Liggen de Viton/FKM O-ringen nu netjes apart en schoon op onze werkplek?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Laat een operator (veilig, zonder druk) aanwijzen: hoofdafsluiter, afblaas en de noodstopknop buiten bij de tank.</p>
</div>$soltb$, 9);

  -- 3. Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Zuurstof Fakkelbrand — SOL Tilburg (SF.006.e)$soltb$,
      $soltb$Voorkomen van fakkelbranden (vetvrij, Viton/FKM, traag openen) en de exacte noodknop- en lekkageprocedure voor het afvulhok in SOL Tilburg.$soltb$,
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
    SET description = $soltb$Voorkomen van fakkelbranden (vetvrij, Viton/FKM, traag openen) en de exacte noodknop- en lekkageprocedure voor het afvulhok in SOL Tilburg.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Zuurstof-afvulhok SOL Tilburg$soltb$, $soltb$/toolbox-images/afvulrek-zuurstof.jpg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$De 3 oorzaken van een fakkelbrand — zo voorkom je hem$soltb$, $soltb$/toolbox-images/diagrams/fakkelbrand-driehoek.svg$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom gaat het mis? (SF.006.e)$soltb$, $soltb$<p>Een fakkelbrand is een <strong>extreem hete steekvlam</strong> waarbij zelfs metaal brandt. Hij ontstaat bijna altijd door:</p>
<ul>
  <li><strong>Vet of vuil op de aansluiting:</strong> olie, vet, handcrème of vies Teflon ontbrandt vanzelf in zuurstof.</li>
  <li><strong>Verkeerde of kapotte O-ring:</strong> gebruik bij zuurstof altijd een hele <strong>Viton/FKM O-ring</strong> uit een apart schoon bakje.</li>
  <li><strong>Kraan te snel openen:</strong> snelle druk geeft een enorme hittepiek (<em>adiabatische compressie</em> — denk aan een hete fietspomp, maar dan bij 200+ bar).</li>
  <li><strong>Hangende cilinders of druk nog op de slang:</strong> zet elke cilinder op de bodem en koppel nooit onder druk af.</li>
</ul>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$Video 1: Olie, vet en vuil branden spontaan in zuurstof$soltb$, $soltb$https://www.youtube.com/watch?v=zFyqilT0ld0$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Meer korte proeffilms (aanrader bij groepssessie)$soltb$, $soltb$<div class="sol-pill-links">
  <a class="sol-pill-link" href="https://www.youtube.com/watch?v=wWqODeTSJ8g" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">2</span><span><strong>Snelle druk = extreme hitte</strong><br/>Proef van adiabatische compressie.</span></a>
  <a class="sol-pill-link" href="https://www.youtube.com/watch?v=LrfHnKtKvws" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">3</span><span><strong>Zuurstof laat vuur exploderen</strong><br/>Zie hoe snel en fel brand wordt.</span></a>
</div>$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Noodschema: SOL Tilburg vergeleken met SOL Emmen$soltb$, $soltb$/toolbox-images/diagrams/fakkelbrand-emmen-vs-tilburg.svg$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Specifieke stappen voor SOL Tilburg$soltb$, $soltb$<p><span class="sol-loc-badge sol-loc-tilburg">SOL TILBURG</span> Let op: gebruik hier altijd de <strong>noodknop</strong>!</p>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Bij zuurstoflekkage (volgorde 1 t/m 4)</div>
  <ol>
    <li>Draai de hoofdafsluiter van de <strong>overige vulrekken TRAAG dicht</strong> (als dat veilig kan).</li>
    <li>Druk op de <strong>noodknop (noodstop)</strong>. Het lekkende rek blaast dan <strong>automatisch af</strong>.</li>
    <li><strong>Blijf op afstand</strong> tot het afblazen helemaal stopt.</li>
    <li>Verhelp de lekkage of koppel de lekkende cilinder af.<br/><em>Opnieuw starten:</em> eerst hoofdafsluiter van het lege rek dicht → noodstop resetten → vulafsluiter <strong>TRAAG</strong> openen.</li>
  </ol>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Bij fakkelbrand / calamiteit</div>
  <ol>
    <li><strong>Verlaat METEEN het gebouw!</strong> Draai NIET aan de kraan van het brandende rek.</li>
    <li><strong>Druk op de noodknop buiten het afvulhok!</strong></li>
    <li>Lukt dat niet? <strong>Stop de pomp aan de zuurstoftank.</strong></li>
  </ol>
</div>$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist Zuurstof-afvulhok Tilburg$soltb$, $soltb$[{"text":"Alle controles vóór het vullen zijn gedaan; cilinders staan op de bodem"},{"text":"Koppelstukken zijn schoon en hebben een gave Viton/FKM O-ring"},{"text":"Ik draai afsluiters altijd TRAAG open en koppel nooit onder druk af"},{"text":"Ik weet exact waar de noodknop buiten het afvulhok zit"},{"text":"Ik draag schoenen, brandvertragende lange mouwen en lederen handschoenen"}]$soltb$, 8);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Fakkelbrand SOL Tilburg (TE.b.SF.006-Tilburg)$soltb$, $soltb$[{"question":"Wat is het belangrijkste gevaar van zuurstof?","options":["Brandbaar","Giftig","Brandbevorderend","Inert"],"correct":2,"explanation":"Zuurstof laat vuur en hete vonken exploderen tot een steekvlam."},{"question":"Welke fout kan een fakkelbrand veroorzaken?","options":["Vet op de afsluiter of een lekkende koppeling","Een schone Viton/FKM O-ring","Kraan traag openen","Schoon koperen koppelstuk"],"correct":0,"explanation":"Vervuiling en lekkage onder hoge druk leiden tot spontane ontbranding."},{"question":"Wat is in SOL Tilburg de juiste volgorde bij een zuurstoflekkage?","options":["Lekkende cilinder losdraaien → dan noodknop drukken","1. Overige rekken TRAAG dicht → 2. Noodknop indrukken → 3. Wachten op afstand → 4. Lekkage oplossen","Noodstop resetten → kraan snel openen","Afblaas dichthouden en doorvullen"],"correct":1,"explanation":"De noodknop stopt de toevoer en laat het lekkende rek automatisch drukloos lopen."},{"question":"Wat doe je in SOL Tilburg bij een echte fakkelbrand?","options":["Eerst zelf aan de kraan van het brandende rek draaien","Meteen het gebouw uit en buiten het afvulhok op de noodknop drukken","De brandende cilinder naar buiten duwen","Met water op de kraan spuiten"],"correct":1,"explanation":"Kom nooit dicht bij een brandend zuurstofrek: eerst naar buiten en de noodknop indrukken."},{"question":"Hoe start je na een lekkage veilig weer op in Tilburg?","options":["Noodstop resetten en kraan meteen vol open gooien","Eerst hoofdafsluiter van het afgeblazen rek dicht → noodstop resetten → vulafsluiter TRAAG open","Alleen de pomp aanzetten"],"correct":1,"explanation":"Als je eerst dichtdraait en daarna traag opent voorkom je een plotselinge drukstoot en hittepiek."},{"question":"Welke PBM’s zijn verplicht bij aan- en afkoppelen van zuurstofcilinders?","options":["Veiligheidsschoenen, brandvertragende bovenkleding en lederen handschoenen","Synthetische jas en wegwerphandschoenen","Alleen gehoorbescherming","Geen specifieke kleding nodig"],"correct":0,"explanation":"Alleen brandvertragende kleding met lange mouwen smelt niet vast bij brand."}]$soltb$, 9);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Weet iedereen hier het verschil tussen de procedure in Emmen en Tilburg?</li>
    <li>Waar zit precies de noodknop buiten het afvulhok — en staat er vandaag niets voor?</li>
    <li>Wat doe je als je een lekkage hoort tijdens een 2-uren druktepiek?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Controleer met het team of de looproute naar de noodknop buiten het hok 100% vrij is.</p>
</div>$soltb$, 10);

  -- 4. Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Kooldioxide (CO₂) & Droogijs — SF.005$soltb$,
      $soltb$De 3 vormen van CO₂ (EIGA Doc 23.06/18), verstikkingsgevaar, tankopslag, vullen op gewicht & tarra, breekplaten en veilig werken met droogijs (−78 °C).$soltb$,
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
    SET description = $soltb$De 3 vormen van CO₂ (EIGA Doc 23.06/18), verstikkingsgevaar, tankopslag, vullen op gewicht & tarra, breekplaten en veilig werken met droogijs (−78 °C).$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$De 3 vormen van CO₂, gevaar in de lucht & vullen op gewicht$soltb$, $soltb$/toolbox-images/diagrams/co2-drie-fasen-en-gewicht.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 3 vormen en gevaren van CO₂ (EIGA Doc 23.06/18)$soltb$, $soltb$<p>Kooldioxide (<strong>CO₂</strong>) is <strong>zwaarder dan lucht</strong>. Het zakt naar de grond en blijft hangen in bakken en putten. CO₂ heeft 3 vormen:</p>
<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_2.2.svg" alt="ADR 2.2 · Niet-brandbaar gas"/><div><strong>ADR 2.2 · Niet-brandbaar gas</strong><br/><span>Maar wél verstikkend!</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS04.svg" alt="GHS04 · Gas onder druk"/><div><strong>GHS04 · Gas onder druk</strong><br/><span>Kan ontploffen bij hitte</span></div></div>
</div>
<ul>
  <li><strong>Gas</strong> (onzichtbaar)</li>
  <li><strong>Vloeibaar</strong> (alleen onder 31 °C én onder druk)</li>
  <li><strong>Vast = droogijs (−78 °C)</strong>: ontstaat onder <strong>4,18 bar</strong> of kouder dan <strong>−57 °C</strong>.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Verstikkingsgevaar — let op deze cijfers!</div>
  Normale lucht heeft ~0,04% CO₂ (400 ppm). De wettelijke norm is max. <strong>0,5% (5.000 ppm)</strong>.<br/>
  • Vanaf <strong>3%</strong> wordt ademhalen al zwaar.<br/>
  • Vanaf <strong>10%</strong> raak je <strong>binnen 1 minuut bewusteloos</strong> en kun je stikken!
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$CO₂-tanks & vullen op gewicht (NOOIT op druk!)$soltb$, $soltb$<h3>Opslagtanks</h3>
<ul>
  <li>Overdrukbeveiliging bij ~25 bar én een <strong>lagedrukalarm bij 8–10 bar</strong> (tegen bevriezen tot vast droogijs en verstoppingen!).</li>
  <li>Zit vloeistof tussen twee afsluiters opgesloten? Dan moet daar een overdrukventiel zitten. Slangen krijgen een <strong>breekkabel (whipcheck)</strong> tegen zwiepen.</li>
</ul>
<h3>Cilinders vullen = ALTIJD op gewicht</h3>
<ul>
  <li>In een CO₂-cilinder zit vloeistof én gas. De drukmeter blijft lang hetzelfde (~57 bar) — die ziet NIET hoe vol hij is!</li>
  <li>Vul op een gekeurde weegschaal tot max. <strong>75% van de waterinhoud</strong>.</li>
  <li><strong>Tarra checken:</strong> laat eerst restgas weg. Weeg de lege cilinder. Klopt het gewicht niet met de ingeslagen tarra of is die onleesbaar? <strong>Direct afkeuren!</strong></li>
  <li><strong>Breekplaat:</strong> knapt de breekplaat op een afsluiter? <strong>Meteen de ruimte uit</strong> tot de cilinder leeg is!</li>
</ul>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>Tarra:</strong> Het lege gewicht van de cilinder zelf (ingeslagen op de schouder).</li>
    <li><strong>Breekplaat:</strong> Dun veiligheidsplaatje op de kraan dat kapot springt bij te hoge druk, zodat de cilinder niet barst.</li>
    <li><strong>Sublimeren:</strong> Droogijs verandert direct van ijs in gas (zonder nat te worden).</li>
  </ul>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Droogijs (−78 °C) & verplichte PBM’s (SOL Emmen)$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Droogijspers &amp; bakken</h4>
    <ul>
      <li>Let op bewegende delen en oliedruk. Meld olielekkage meteen!</li>
      <li>Droogijs verdampt continu tot koud CO₂-gas onderin de bak.</li>
      <li><strong>Buig NOOIT met je hoofd in een droogijsbak!</strong></li>
      <li>Check de <strong>CO₂-monitor</strong> en ventileer opslag en busje/vrachtwagen.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Verplichte bescherming (PBM’s)</h4>
    <ul>
      <li><strong>CO₂-cilinders vullen:</strong> veiligheidsschoenen en lange mouwen.</li>
      <li><strong>Droogijs maken &amp; scheppen:</strong> veiligheidsbril, gehoorbescherming, lange mouwen en <strong>cryogene handschoenen</strong> (−78 °C verbrandt je huid meteen!).</li>
    </ul>
  </div>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig werken met CO₂ & Droogijs$soltb$, $soltb$[{"text":"Restgas is afgelaten en het lege gewicht klopt met de leesbare tarra"},{"text":"Ik vul CO₂-cilinders alleen op gewicht (nooit op drukmeter)"},{"text":"De breekplaat op de afsluiter is heel"},{"text":"De CO₂-monitor staat aan en de ruimte is goed geventileerd"},{"text":"Bij droogijs draag ik bril, gehoorbesch., lange mouwen en cryogene handschoenen en buig ik niet in de bak"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Kooldioxide & Droogijs (TE.b.SF.005)$soltb$, $soltb$[{"question":"Wat is het grootste gevaar van kooldioxide (CO₂)?","options":["Brandbaar","Explosief","Verstikkend (en extreem koud bij droogijs)","Radioactief"],"correct":2,"explanation":"CO₂ verdringt zuurstof en hoopt zich laag op. Droogijs geeft ook directe koude-brandwonden."},{"question":"Stelling: CO₂ is zwaarder dan lucht.","options":["Juist — het zakt naar de bodem van bakken en putten","Fout — het stijgt meteen op"],"correct":0,"explanation":"Daarom mag je nooit voorover in een droogijsbak buigen."},{"question":"Waarom vul je CO₂-cilinders altijd op gewicht en nooit op druk?","options":["Weegschalen zijn goedkoper","De drukmeter blijft gelijk (~57 bar) zolang er vloeistof en gas in zit","CO₂ heeft geen druk","Alleen bij 50L cilinders"],"correct":1,"explanation":"Op een drukmeter zie je niet of een cilinder halfvol of overvuld is."},{"question":"Waarom zit er een lagedrukalarm (8–10 bar) op de CO₂-opslagtank?","options":["Tegen brand","Om te voorkomen dat de vloeistof bevriest tot droogijs en leidingen verstopt","Alleen om bij te bestellen","Tegen geluid"],"correct":1,"explanation":"Onder de ~4,18 bar wordt vloeibaar CO₂ vast droogijs dat afsluiters blokkeert."},{"question":"Vanaf hoeveel % CO₂ wordt ademen al moeilijk?","options":["0,04%","3% (en bij 10% raak je binnen 1 min bewusteloos)","50%","CO₂ heeft geen invloed"],"correct":1,"explanation":"Al bij 3% merk je benauwdheid. Bij 10% kan iemand binnen één minuut buiten westen zijn."},{"question":"Wat doe je als een breekplaat op een CO₂-cilinder knapt?","options":["Snel een stuk tape erover plakken","Meteen de ruimte verlaten tot de cilinder leeg is","De kraan vaster draaien","Met water koelen"],"correct":1,"explanation":"Er komt met veel geweld koud CO₂-gas vrij (verstikking + lawaai + kou)."},{"question":"Welke PBM’s moet je aan bij droogijs maken (SOL Emmen)?","options":["Alleen veiligheidsschoenen","Veiligheidsbril, gehoorbescherming, lange mouwen en cryogene handschoenen","Korte mouwen en latex handschoenen","Alleen een stofkapje"],"correct":1,"explanation":"Droogijs is −78 °C en geeft in enkele seconden diepe vrieswonden."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Wat doen wij als de CO₂-monitor begint te piepen?</li>
    <li>Zijn er vandaag droogijsbakken of laadruimtes waar CO₂ zich onderin kan verzamelen?</li>
    <li>Waarom keuren we een cilinder meteen af als de tarra onleesbaar is?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check samen of de CO₂-monitor werkt (groen lampje / geen storing) en of er genoeg cryogene handschoenen klaarliggen.</p>
</div>$soltb$, 7);

  -- 5. Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veiligheidstraining Inerte Gassen (Stikstof & Argon) — SF.007.a$soltb$,
      $soltb$Eigenschappen en het stille verstikkingsgevaar van stikstof (N₂) en argon (Ar) volgens EIGA Doc 23.05/18, veilige zuurstofgrenzen en PBM’s.$soltb$,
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
    SET description = $soltb$Eigenschappen en het stille verstikkingsgevaar van stikstof (N₂) en argon (Ar) volgens EIGA Doc 23.05/18, veilige zuurstofgrenzen en PBM’s.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Luchtsamenstelling, veilige O₂-zone & koude dampwolk$soltb$, $soltb$/toolbox-images/diagrams/inerte-gassen-lucht-en-damp.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Stikstof (N₂) en Argon (Ar): wat zijn het?$soltb$, $soltb$<p>Normale droge lucht bestaat uit <strong>78% Stikstof (N₂)</strong>, <strong>21% Zuurstof (O₂)</strong> en <strong>1% Argon (Ar)</strong>.</p>
<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_2.2.svg" alt="ADR 2.2 · Inert gas"/><div><strong>ADR 2.2 · Inert gas</strong><br/><span>Niet brandbaar, niet giftig</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS04.svg" alt="GHS04 · Gas onder druk"/><div><strong>GHS04 · Gas onder druk</strong><br/><span>Kan ontploffen bij hitte</span></div></div>
</div>
<ul>
  <li>Je kunt ze <strong>niet zien, niet ruiken en niet proeven</strong>.</li>
  <li>Ze zijn niet brandbaar en niet giftig.</li>
  <li><strong>Stikstof</strong> is ongeveer even zwaar als lucht. <strong>Argon</strong> is zwaarder dan lucht.</li>
  <li><strong>Vloeibare N₂ / Ar die verdampt</strong> is veel zwaarder dan lucht en zakt in putten, kelders en sleuven.</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Het stille gevaar: verstikking & extreme kou$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Je voelt zuurstoftekort NIET aankomen!</div>
  Stikstof en argon duwen de zuurstof weg — zonder geur of benauwd gevoel vooraf. Onder <strong>19% zuurstof</strong> is werken onveilig. Bij heel weinig O₂ raak je binnen enkele ademhalingen bewusteloos!
</div>
<ul>
  <li><strong>Besloten ruimte of tank:</strong> alleen in met een <strong>werkvergunning</strong> en gasmeting tussen <strong>19% en 23% O₂</strong>.</li>
  <li><strong>Extreem koud (vloeibaar):</strong> geeft directe vrieswonden op huid en ogen, schade aan je longen, én maakt gewoon staal <strong>bros</strong> (breekt makkelijk!).</li>
  <li><strong>Cilinders:</strong> vocht binnenin geeft roest (barstgevaar). Losse cilinders altijd vastzetten met een beschermkap.</li>
</ul>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>Inert gas:</strong> Een gas dat nergens mee reageert of brandt — maar dat wél alle zuurstof kan wegdrukken.</li>
    <li><strong>Bros worden:</strong> Metaal wordt door extreme kou zo hard als glas en kan bij een kleine tik breken.</li>
  </ul>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Verplichte PBM’s bij Stikstof & Argon$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Cilinders vullen (N₂ / Ar)</h4>
    <ul>
      <li>Veiligheidsschoenen</li>
      <li>Lange mouwen</li>
      <li>Werkhandschoenen (leder / anti-impact)</li>
      <li>Bril en oorkappen/oordoppen bij afblazen</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Dewars vullen (vloeibaar N₂ / Ar)</h4>
    <ul>
      <li><strong>Gelaatsscherm (vizier)</strong></li>
      <li><strong>Ruim zittende cryogene handschoenen</strong></li>
      <li><strong>Lange mouwen</strong> en lange broek óver de schoenen</li>
      <li><strong>Veiligheidsschoenen</strong></li>
    </ul>
  </div>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig werken met Stikstof & Argon$soltb$, $soltb$[{"text":"De ruimte is goed geventileerd (zuurstofgehalte minimaal 19%)"},{"text":"Bij een witte dampwolk blijf ik buiten de wolk en ga ik niet in putten of kelders"},{"text":"Bij dewars draag ik scherm, cryogene handschoenen, lange mouwen, broek over schoen en veiligheidsschoenen"},{"text":"Niet-aangesloten cilinders staan vast en hebben een beschermkap"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Inerte Gassen (TE.a.SF.007)$soltb$, $soltb$[{"question":"Wat is het grootste gevaar van stikstof en argon?","options":["Brandgevaar","Giftigheid","Verstikking (duwt zuurstof weg)","Zuurstofverrijking"],"correct":2,"explanation":"Ze branden niet en zijn niet giftig, maar nemen de plek van zuurstof in."},{"question":"Stelling: Je ruikt het meteen als er te veel stikstof in de lucht zit.","options":["Juist","Fout — stikstof en argon zijn volledig reukloos, kleurloos en smaakloos"],"correct":1,"explanation":"Je hebt daarom altijd ventilatie of een zuurstofmeter nodig."},{"question":"Wat zijn de gevaren van vloeibare (cryogene) stikstof of argon?","options":["Zelfontbranding","Bevriezing, verstikking en bros worden van staal","Alleen hoofdpijn","Geen enkel gevaar"],"correct":1,"explanation":"Door extreme kou bevriest je huid meteen en knapt gewoon staal makkelijk af."},{"question":"Wat is het minimum zuurstofgehalte om veilig te werken?","options":["12%","15%","19% (veilige zone 19% – 23% O₂)","25%"],"correct":2,"explanation":"Onder 19% mag niemand werken zonder ademluchttoestel."},{"question":"Waarom moet je broekspijp bij dewars óver de veiligheidsschoen vallen?","options":["Dat staat netter","Zodat gemorste vloeibare stikstof niet IN je schoen loopt","Tegen stof","Is alleen verplicht in de winter"],"correct":1,"explanation":"Vloeibare stikstof in je schoen geeft meteen zware bevriezingswonden."},{"question":"Wat doe je als een collega flauwvalt in een put waar stikstof lekt?","options":["Meteen erachteraan springen om hem te trekken","NIET zomaar erin gaan — direct alarm slaan / BHV met ademlucht","Water in de put gieten"],"correct":1,"explanation":"Zonder ademlucht val je zelf binnen seconden ook flauw!"}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Waar in onze hal zitten lage plekken of putten waar koud argon of damp zich kan ophopen?</li>
    <li>Zijn er operators die hun broekspijp wel eens IN hun schoenen/laarzen stoppen bij dewars?</li>
    <li>Wat spreken we af als iemand een witte dampwolk ziet bij de tank?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Controleer bij het dewar-vulpunt of de PBM’s (gelaatsscherm + cryogene handschoenen) schoon en compleet klaarliggen.</p>
</div>$soltb$, 7);

  -- 6. Brandbare Gassen en Mengsels (ATEX-vulbox)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Brandbare Gassen en Mengsels (ATEX-vulbox)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Brandbare Gassen en Mengsels (ATEX-vulbox)$soltb$,
      $soltb$Veilig vullen in de ATEX-vulbox: lektest, verdunnen onder 4%, 3× spoelen, vaste analysevolgorde en afblazen via reduceer PCV104.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-06-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-06-v2.jpg$soltb$,
      'published',
      now(),
      6,
      16,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Veilig vullen in de ATEX-vulbox: lektest, verdunnen onder 4%, 3× spoelen, vaste analysevolgorde en afblazen via reduceer PCV104.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-06-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-06-v2.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 6,
        estimated_duration_minutes = 16,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Het 5-stappen vulprotocol + beslisboom V120 vs. PCV104$soltb$, $soltb$/toolbox-images/diagrams/atex-5-stappen-en-pcv104.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Welke brandbare gassen vullen we in de ATEX-vulbox?$soltb$, $soltb$<p>In het ATEX-vulhok (formeerhok) vullen we:</p>
<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_2.1.svg" alt="ADR 2.1 · Brandbaar gas"/><div><strong>ADR 2.1 · Brandbaar gas</strong><br/><span>H₂, ethyleen, Formeer</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS02.svg" alt="GHS02 · Zeer ontvlambaar"/><div><strong>GHS02 · Zeer ontvlambaar</strong><br/><span>Eén vonk = explosie</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS04.svg" alt="GHS04 · Gas onder druk"/><div><strong>GHS04 · Gas onder druk</strong><br/><span>Lek kan zelf ontbranden</span></div></div>
</div>
<ul>
  <li><strong>Zuiver brandbaar:</strong> Waterstof (H₂) en Ethyleen (C₂H₄)</li>
  <li><strong>Formeer:</strong> Waterstof in Stikstof (H₂ / N₂)</li>
  <li><strong>Weldmix RVS H:</strong> Waterstof in Argon (H₂ / Ar)</li>
  <li><strong>5% Ethyleen in Stikstof</strong></li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Extreem ontploffingsgevaar — 100% vonkvrij werken!</div>
  • Waterstof onder hoge druk kan bij een lek <strong>vanzelf ontbranden</strong>. De vlam is <strong>onzichtbaar!</strong><br/>
  • Neem <strong>NOOIT</strong> gewone telefoons, warmtepistolen of niet-ATEX gereedschap mee naar binnen!
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>ATEX-zone:</strong> Plek waar ontplofbaar gas kan hangen. Hier mag alleen speciaal vonkvrij (EX) gereedschap komen.</li>
    <li><strong>Inert gas:</strong> Stikstof (N₂) of Argon (Ar) — gebruikt om veilig te testen en te verdunnen.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 5 stappen kort en duidelijk$soltb$, $soltb$<ol>
  <li><strong>Lektest (~100 bar inert gas):</strong> Cilinders op de bodem. Bij een pakket: open afsluiter <strong>V126</strong>. Zet ~100 bar <strong>Argon</strong> (Weldmix RVS H) of <strong>Stikstof</strong> (rest) erop. Check elke koppeling met de gaslekzoeker. Laat daarna de druk af.</li>
  <li><strong>Verdunnen tot onder 4%:</strong> Open alle kranen zodat restgas zich verdeelt. Verdun met inert gas tot <strong>minder dan 4%</strong> brandbaar gas (kijk op de tabel). Laat pas dán af via <strong>V120</strong> en sluit V120 weer.</li>
  <li><strong>Minstens 3× spoelen:</strong> 2× met min. 5 bar inert gas. De 3e keer met <strong>5 tot max. 10 bar</strong>.</li>
  <li><strong>Analyseren in vaste volgorde (max. 10 bar!):</strong>
    <ul>
      <li>Eerst <strong>ppm water (Shaw)</strong> en <strong>ppm CO₂ (buisje)</strong>.</li>
      <li><strong>Pas daarna ppm zuurstof (Teledyne)!</strong> Nooit andersom — anders ontploffingsgevaar!</li>
      <li>Waarde te hoog? Opnieuw spoelen en meten.</li>
    </ul>
  </li>
  <li><strong>Vullen:</strong> Te veel H₂ of ethyleen gevuld? <strong>Eerst verdunnen met inert gas</strong> vóór je afblaast!</li>
</ol>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Onthoud de 4%-regel bij afblazen!</div>
  • <strong>Onder 4%:</strong> aflaten via gewone aflaat <strong>V120</strong>.<br/>
  • <strong>Boven 4% of zuiver H₂/ethyleen:</strong> ALTIJD afblazen via reduceer <strong>PCV104</strong>!
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Bij lekkage of brand in het ATEX-hok$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Bij lekkage</h4>
    <ol>
      <li>Sluit hoofdafsluiter vulrek (of pakket dichtdraaien).</li>
      <li>Laat het rek veilig af.</li>
      <li>Check kraan en O-ring. Sluit een slechte cilinder + slang apart af.</li>
    </ol>
  </div>
  <div class="sol-card sol-dont">
    <h4>Bij brand / calamiteit</h4>
    <ol>
      <li>Sluit alleen als het veilig is de hoofdafsluiter aan de muur. <strong>Meteen de vulbox uit!</strong></li>
      <li>Lukt dat niet: sluit buiten de toevoer van brandbaar + inert gas. <strong>Meteen het gebouw uit!</strong></li>
    </ol>
  </div>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Vullen in de ATEX-vulbox$soltb$, $soltb$[{"text":"Geen telefoon, warmtepistool of niet-ATEX spul bij me"},{"text":"Alle cilinders staan vol op de bodem"},{"text":"Lektest op ~100 bar inert gas gedaan (pakket: V126 open)"},{"text":"Restgas verdund tot onder 4% vóór aflaten via V120"},{"text":"Min. 3× gespoeld en geanalyseerd in volgorde: eerst H₂O & CO₂, daarna pas O₂"},{"text":"Boven 4% of zuiver: uitsluitend afgeblazen via reduceer PCV104"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Brandbare Gassen & Mengsels$soltb$, $soltb$[{"question":"Tot onder welk percentage verdun je eerst vóór je via V120 mag aflaten?","options":["Onder 20%","Onder 10%","Onder 4%","Verdunnen hoeft niet"],"correct":2,"explanation":"Onder 4% ligt onder de ontvlambare grens. Pas dan mag je de gewone aflaat V120 gebruiken."},{"question":"Hoe vaak spoel je minimaal bij brandbare mengsels?","options":["1× met 50 bar","Min. 3× (2× min. 5 bar + 1× tussen 5 en 10 bar)","2× met 30 bar","Alleen nieuwe cilinders"],"correct":1,"explanation":"Door 3× klein te spoelen haal je het meeste vuil en vocht uit de cilinder."},{"question":"Wat is de juiste volgorde bij analyseren (max. 10 bar)?","options":["Eerst zuurstof, daarna water","Eerst water (Shaw) en CO₂ (buisje), daarna pas zuurstof (Teledyne)","Volgorde maakt niet uit","Alleen druk meten"],"correct":1,"explanation":"Zo verklein je het gevaar dat zuurstof en brandbaar gas onveilig samenkomen."},{"question":"Welke klep gebruik je om > 4% waterstof of zuivere ethyleen af te blazen?","options":["Gewone aflaat V120","Reduceer PCV104","Koppeling losdraaien","Afsluiter V126"],"correct":1,"explanation":"Boven 4% mag je NOOIT voluit via V120 aflaten — altijd gecontroleerd via PCV104."},{"question":"Wat maakt een waterstofvlam extra verraderlijk?","options":["Hij is fel paars","Hij ruikt heel sterk","Hij is bijna onzichtbaar","Hij is koud"],"correct":2,"explanation":"Je ziet een waterstofvlam bij daglicht vaak niet eens, maar hij is extreem heet."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Wat doe je met je telefoon voordat je de ATEX-vulbox binnenstapt?</li>
    <li>Waarom staat in stap 1 voor Weldmix RVS H Argon en voor Formeer Stikstof?</li>
    <li>Wie kan precies V126, V120 en PCV104 aanwijzen?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Controleer de buiteningang van het formeerhok: hangt het ATEX-bord duidelijk en ligt er geen niet-EX gereedschap binnen?</p>
</div>$soltb$, 7);

  -- 7. Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Handelen bij Lekkages en Calamiteiten — SOL Tilburg (SF.006.e)$soltb$,
      $soltb$Overzicht voor alle vulstations in SOL Tilburg: Zuurstof, Lucht Booster (V306), Balans/Weldar, CO₂, Lachgas, 2-componenten mengsels, Dewars en ATEX.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-07-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-07-v2.jpg$soltb$,
      'published',
      now(),
      7,
      15,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Overzicht voor alle vulstations in SOL Tilburg: Zuurstof, Lucht Booster (V306), Balans/Weldar, CO₂, Lachgas, 2-componenten mengsels, Dewars en ATEX.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-07-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-07-v2.jpg$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Snelle keuzehulp: oranje (lekkage) vs. rood (brand/gevaar)$soltb$, $soltb$/toolbox-images/diagrams/tilburg-calamiteiten-stoplicht.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Echte foto SOL Tilburg: noodstopknop O₂-rekken buiten het hok$soltb$, $soltb$/toolbox-images/real/tilburg-noodstop-o2.png$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Echte foto SOL Tilburg: bedieningspaneel CB 1 (stop-/aflaatknop)$soltb$, $soltb$/toolbox-images/real/tilburg-cb1-paneel.png$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Onthoud deze 3 basisregels altijd$soltb$, $soltb$<ul>
  <li>Cilinders staan <strong>altijd op de bodem</strong> van trolley of pallet. Laat ze nooit hangen aan een slang of knik-arm.</li>
  <li><strong>Koppel NOOIT iets af waar nog druk op staat.</strong></li>
  <li>Gebruik alleen schone, hele O-ringen uit hun eigen bakje.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Let op bij 2-componenten mengsels (O₂ / Ar / CO₂)</div>
  Lekt het rek tijdens het vullen? Dan klopt de mengverhouding niet meer. Na reparatie moet je het hele rek <strong>volledig opnieuw vullen!</strong>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Acties per vulstation (SOL Tilburg)$soltb$, $soltb$<p><span class="sol-loc-badge sol-loc-tilburg">SOL TILBURG</span> Hang deze tabel ook geprint in de vulhal.</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Vulstation / Gas</th>
        <th>Oranje: Lekkage</th>
        <th>Rood: Calamiteit / Brand</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Zuurstof (O₂)</strong></td>
        <td>1. Overige rekken TRAAG dicht<br/>2. Noodstop indrukken (blaast zelf af)<br/>3. Wachten op afstand<br/>4. Lek herstellen</td>
        <td>1. Meteen eruit + noodstop buiten indrukken!<br/>2. Lukt dat niet: stop pomp bij O₂-tank.</td>
      </tr>
      <tr>
        <td><strong>Lucht Booster (SM-rek)</strong></td>
        <td>Stop booster → hoofdafsluiter dicht → cilinders dicht → rek aflaten → O-ring/arm checken.</td>
        <td>Stop booster → sluit afsluiter <strong>V306</strong> → gebouw uit!</td>
      </tr>
      <tr>
        <td><strong>Lucht Balans &amp; Weldar (Ar/He)</strong></td>
        <td>Hoofdafsluiter rek dicht → cilinders dicht → aflaten → O-ring checken.</td>
        <td>Hoofdafsluiters dicht → gebouw uit → stop pomp bij tank!</td>
      </tr>
      <tr>
        <td><strong>CO₂ &amp; Lachgas (N₂O)</strong></td>
        <td><strong>Stopknop</strong> indrukken → cilinder dicht → slang aflaten → O-ring checken.</td>
        <td><strong>Noodstop vulunit</strong> indrukken → gebouw uit → evt. pomp bij tank stoppen.</td>
      </tr>
      <tr>
        <td><strong>2-Comp. Mengsels (O₂/Ar/CO₂)</strong></td>
        <td>Hoofdafsluiter dicht → langzaam aflaten → herstellen → <strong>helemaal opnieuw vullen!</strong></td>
        <td>Hoofdafsluiters dicht → gebouw uit → stop pomp bij tank!</td>
      </tr>
      <tr>
        <td><strong>Dewars N₂ &amp; O₂</strong></td>
        <td>Tankkraan dicht → koppeling voorzichtig aantrekken met sleutel.</td>
        <td><strong>N₂:</strong> tankkraan dicht (kou + verstikking!).<br/><strong>O₂:</strong> noodstop → hoofdschakelaar uit → dewar/tank dicht.</td>
      </tr>
      <tr>
        <td><strong>Brandbare gassen (ATEX)</strong></td>
        <td>Hoofdafsluiter dicht (pakket dicht) → aflaten → koppeling herstellen.</td>
        <td>Hoofdafsluiter aan muur dicht → vulbox uit! Anders buiten gas dicht → gebouw uit!</td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Noodknoppen op mijn werkplek$soltb$, $soltb$[{"text":"Ik weet per vulstation waar hoofdafsluiter, aflaat en noodstop zitten"},{"text":"Ik weet waar afsluiter V306 zit bij de Lucht Booster"},{"text":"Ik weet buiten hoe ik een tankpomp stop in nood"},{"text":"Na een lek bij een 2-componenten mengsel vul ik altijd de hele batch opnieuw"}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Lekkages & Calamiteiten Tilburg$soltb$, $soltb$[{"question":"Waarom moet je een 2-componenten mengsel na een lek helemaal opnieuw vullen?","options":["De cilinders zijn te koud","De juiste mengverhouding is niet meer zeker","Alleen bij stikstof nodig","De O-ring krimpt"],"correct":1,"explanation":"Door het lekken weet je niet meer hoeveel van elk gas er precies in de cilinders zit."},{"question":"Welke afsluiter sluit je bij nood op de Lucht Booster (SM-rek)?","options":["V120","V306 (en dan het gebouw uit)","PCV104","Alleen de slang"],"correct":1,"explanation":"V306 sluit de toevoer naar het SM-rek af."},{"question":"Wat doe je bij een lek tijdens vullen van CO₂ of Lachgas (N₂O)?","options":["Meteen onder druk losdraaien","Stopknop → cilinder dicht → slang aflaten → O-ring checken","Doorvullen tot het stopt","Water erover gooien"],"correct":1,"explanation":"Eerst stoppen en druk eraf, dan pas nakijken."},{"question":"Welke regel geldt bij ELK vulstation vóórdat je iets losdraait?","options":["Hard tikken met een hamer","Nooit iets afkoppelen waar nog druk op staat","Alleen bij zuurstof opletten","Slang laten hangen"],"correct":1,"explanation":"Een koppeling onder druk kan wegschieten en zwaar letsel veroorzaken."},{"question":"Wat is het verschil tussen oranje en rood in het noodschema?","options":["Oranje = middag, rood = ochtend","Oranje = kleine lekkage oplossen na drukloos maken; rood = direct naar buiten en noodstop buiten","Geen verschil"],"correct":1,"explanation":"Bij brand of groot gevaar blijf je nooit binnen om kranen te repareren."}]$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Welk vulstation voelt het minst vertrouwd om in nood te stoppen?</li>
    <li>Zijn alle noodknoppen in de hal vandaag goed zichtbaar en niet geblokkeerd door pallets?</li>
    <li>Hoe waarschuwen we elkaar het snelst als iemand het gebouw uit moet?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Doe een korte loopronde van 2 minuten langs 3 stations (O₂, Lucht Booster V306 en CO₂/N₂O) en laat iedereen de noodstop aanwijzen.</p>
</div>$soltb$, 8);

  -- 8. Extra Instructie Ammoniumnitraattank (Na Ongeval)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Extra Instructie Ammoniumnitraattank (Na Ongeval)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Extra Instructie Ammoniumnitraattank (Na Ongeval)$soltb$,
      $soltb$Leren van het ongeval bij de nitraattank: verplichte helm met volledig vizier en de 5 vaste stappen met terugplaatsen van de blinde dop.$soltb$,
      $soltb$Veiligheid & Gassen$soltb$,
      $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
      'published',
      now(),
      8,
      9,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Leren van het ongeval bij de nitraattank: verplichte helm met volledig vizier en de 5 vaste stappen met terugplaatsen van de blinde dop.$soltb$,
        category = $soltb$Veiligheid & Gassen$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-08.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 8,
        estimated_duration_minutes = 9,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$5 veilige stappen: stap 4 (BLINDE DOP EERST!) redt je handen$soltb$, $soltb$/toolbox-images/diagrams/nitraattank-5-stappen.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat is er gebeurd? (Leren van een echt ongeval)$soltb$, $soltb$<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_5.1.svg" alt="ADR 5.1 · Oxiderend"/><div><strong>ADR 5.1 · Oxiderend</strong><br/><span>Ammoniumnitraat</span></div></div>
  <div class="sol-hazard-item"><img src="/ghs/GHS03.svg" alt="GHS03 · Brandbevorderend"/><div><strong>GHS03 · Brandbevorderend</strong><br/><span>Heet + risico op explosie</span></div></div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Het ongeval</div>
  De nitraatleiding zat verstopt. Een medewerker haalde de beschermbak onder de tank weg om te ontstoppen. De bak schoot uit zijn handen en raakte de <strong>kogelkraan</strong>. Die ging open. <strong>Heet ammoniumnitraat</strong> liep over beide handen → ernstige brandwonden.
</div>
<p>Daarom gelden nu strengere PBM-eisen én moet de <strong>blinde dop</strong> altijd terug op de afsluiter!</p>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Verplichte PBM’s & de 5 stappen$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Altijd aan bij werk aan de nitraattank!</div>
  • <strong>Helm met volledig gelaatsvizier</strong><br/>
  • <strong>Hitte- en chemisch bestendige handschoenen</strong><br/>
  • <strong>Lange mouwen</strong> en veiligheidsschoenen
</div>
<ol>
  <li>Haal de <strong>beschermbak</strong> rustig weg (raak de kogelkraan niet!).</li>
  <li>Haal voorzichtig de <strong>blinde dop</strong> van het afsluitertje.</li>
  <li>Maak de leiding schoon (haal vast nitraat eruit).</li>
  <li><strong>Zet METEEN de blinde dop weer vast terug!</strong> (Bescherming als het kraantje geraakt wordt.)</li>
  <li>Zet als laatste de <strong>beschermbak</strong> weer terug.</li>
</ol>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Werken aan de ammoniumnitraattank$soltb$, $soltb$[{"text":"Ik draag helm met volledig vizier, handschoenen en lange mouwen vóórdat ik begin"},{"text":"Ik haal de beschermbak rustig weg zonder de kogelkraan te raken"},{"text":"Na het schoonmaken zet ik EERST de blinde dop terug"},{"text":"Pas als de blinde dop vastzit, monteer ik de beschermbak terug"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Instructie Ammoniumnitraattank$soltb$, $soltb$[{"question":"Welke bescherming is verplicht bij storingen aan de nitraattank?","options":["Alleen een veiligheidsbril","Helm met volledig gelaatsvizier, handschoenen en lange mouwen","Korte mouwen voor meer ruimte","Alleen gehoorbescherming"],"correct":1,"explanation":"Heet nitraat kan spatten. Alleen een volledig vizier + goede handschoenen beschermen gezicht en handen."},{"question":"Wat moet er terug op de leiding VÓÓRdat je de beschermbak terugzet?","options":["Een plastic zakje","De blinde dop op het ontstoppingsafsluitertje","Een stuk tape","Niets, de kraan is dicht"],"correct":1,"explanation":"De blinde dop is de extra dubbele beveiliging als de kogelkraan per ongeluk geraakt wordt."},{"question":"Waardoor liep de medewerker bij het ongeval brandwonden op?","options":["Koude stikstof","De beschermbak gleed weg en sloeg de kogelkraan open, zodat heet nitraat vrijkwam","Een elektrische schok","Vallen van een trap"],"correct":1,"explanation":"Zonder blinde dop kwam het hete nitraat direct naar buiten."},{"question":"Wat doe je als je ziet dat de blinde dop ontbreekt?","options":["Negeren en de bak eroverheen schroeven","Meteen stoppen, melden bij supervisor/TD en eerst een goede blinde dop plaatsen","Alleen een doek erin proppen"],"correct":1,"explanation":"Een doek houdt geen heet nitraat onder druk tegen."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hebben we de juiste helm met vizier en hittehandschoenen binnen handbereik bij de tank?</li>
    <li>Zijn er andere kogelkraantjes op onze afdeling die je per ongeluk kunt stoten?</li>
    <li>Wat doe je als een klus onhandig zwaar is (zoals die bak alleen tillen)?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Controleer visueel bij de nitraattank of de blinde dop aanwezig en goed vastgedraaid is.</p>
</div>$soltb$, 6);

  -- 9. Prefilling Checks — Controle vóór het Vullen (SF.017)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Prefilling Checks — Controle vóór het Vullen (SF.017)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Prefilling Checks — Controle vóór het Vullen (SF.017)$soltb$,
      $soltb$De 6 controles vóór elke vulling: PBM’s, afsluiter, koperen slang, schroefdraad, O-ring, kleurcode, keurdatum en maximale werkdruk.$soltb$,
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
    SET description = $soltb$De 6 controles vóór elke vulling: PBM’s, afsluiter, koperen slang, schroefdraad, O-ring, kleurcode, keurdatum en maximale werkdruk.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$De 6 vaste checkpunten + Groen / Oranje / Rood-Geel beslishulp$soltb$, $soltb$/toolbox-images/diagrams/prefilling-cilinder-check.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom eerst controleren? (Veiligheid & GMP)$soltb$, $soltb$<p>Veel ongelukken gebeuren door <strong>vuil, kapotte schroefdraad, versleten O-ringen of lekkages</strong>. Voor medicinale en voedingsgassen eist de wet (<strong>GMP</strong>) dat alles brandschoon is:</p>
<ul>
  <li><strong>Kleding en handschoenen:</strong> gewassen, schoon en <strong>vrij van olie en vet</strong>.</li>
  <li><strong>Vol en leeg gescheiden:</strong> zet volle en lege cilinders nooit door elkaar.</li>
  <li><strong>Nooit hangen:</strong> elke cilinder staat op de bodem. Iets niet goed? <strong>Niet vullen en melden bij de productieleider!</strong></li>
</ul>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>GMP:</strong> Vaste regels om medische gassen net zo schoon en veilig te maken als medicijnen.</li>
    <li><strong>Serpentine:</strong> De gebogen koperen aansluitleiding tussen het vulrek en de cilinder.</li>
    <li><strong>Non-Conform (NC):</strong> Afgekeurd / niet in orde — rood label erop en apart zetten.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat is goed en wat is afkeur?$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Onderdeel</th>
        <th>Goed (mag vullen)</th>
        <th>Fout (actie!)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Cilinderafsluiter</strong></td>
        <td>Juiste type, heel, schoon, geen olie/vet.</td>
        <td><strong>Afkeuren:</strong> rood NC-label, niet vullen.</td>
      </tr>
      <tr>
        <td><strong>Koperen leiding (serpentine)</strong></td>
        <td>Hangt losjes in de originele bocht.</td>
        <td><strong>NOOIT zelf terugbuigen!</strong> Melden bij TD / monteur.</td>
      </tr>
      <tr>
        <td><strong>Buitendraad</strong></td>
        <td>Schoon en hele schroefdraad.</td>
        <td><strong>Afkeuren:</strong> rood NC-label.</td>
      </tr>
      <tr>
        <td><strong>Koppelstuk &amp; O-ring</strong></td>
        <td>Schoon, <strong>recht pennetje</strong>, gave O-ring (geen hapje eruit!).</td>
        <td><strong>Inleveren bij TD.</strong> O-ring met klein hapje = meteen weg!</td>
      </tr>
      <tr>
        <td><strong>Pakketleidingen</strong></td>
        <td>Goed vast, originele vorm. Let op: één vulpunt → check met lekspray!</td>
        <td><strong>Afkeuren:</strong> rood NC-label + TD bellen.</td>
      </tr>
    </tbody>
  </table>
</div>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Buitenkant cilinder</h4>
    <ul>
      <li><strong>Groen (vullen):</strong> netjes, hooguit beetje stof.</li>
      <li><strong>Oranje (opknappen):</strong> veel lijm, kapotte sticker, lichte roest.</li>
      <li><strong>Rood/Geel (niet vullen):</strong> zware roest, deuk of keur verlopen.</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>Altijd 4 vaste checks</h4>
    <ul>
      <li><strong>Stickers:</strong> juist en heel?</li>
      <li><strong>Kleur schouder/body:</strong> hoort bij dit gas?</li>
      <li><strong>Keurdatum:</strong> geldig? (Verlopen = <strong>geel label</strong>!)</li>
      <li><strong>Vuldruk ≤ werkdruk:</strong> hoger = direct NC!</li>
    </ul>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Controle vóór start vullen$soltb$, $soltb$[{"text":"Mijn kleding en handschoenen zijn schoon, olie- en vetvrij"},{"text":"Keurdatum, kleurcode en maximale werkdruk kloppen bij elke cilinder"},{"text":"Afsluiter, draad, koppelstuk (recht pennetje) en O-ring zijn heel en schoon"},{"text":"Koperen serpentines hangen mooi recht en cilinders staan op de bodem"},{"text":"Volle en lege cilinders staan duidelijk apart"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Prefilling Checks$soltb$, $soltb$[{"question":"Wat is een hoofdoorzaak van ongelukken bij het vullen?","options":["Te vaak schoonmaken","Niet-gezien vuil, kapotte O-ringen en lekkages","Vol en leeg apart zetten","Keurdatum checken"],"correct":1,"explanation":"Een klein lek of een beetje vet kan tijdens vullen grote gevolgen hebben."},{"question":"Waarom moeten je kleding en handschoenen schoon zijn?","options":["Alleen voor bezoekers","Voor veiligheid (vet/vuil geeft brandkans) én voor schone medicinale/voedingsgassen (GMP)","Alleen in de zomer","Alleen bij stikstof"],"correct":1,"explanation":"Schone kleding beschermt jou én de patiënt/klant."},{"question":"Er is een piepklein hoekje uit een O-ring. Mag hij nog één keer?","options":["Nee, nooit — meteen weggooien en vervangen","Ja, als het maar een klein hoekje is"],"correct":0,"explanation":"Een beschadigde O-ring kan onder 200–300 bar lekken of spontaan ontbranden."},{"question":"Een koperen serpentine is verbogen. Wat doe je?","options":["Zelf snel terugbuigen en vullen","Niet gebruiken en laten herstellen door TD / monteur"],"correct":1,"explanation":"Door buigen wordt koper zwak en kan de leiding onder hoge druk scheuren."},{"question":"Wat is extra lastig bij het controleren van een cilinderpakket?","options":["Er is één vulpunt en veel verborgen leidingen — dus extra luisteren en met lekspray checken","Pakketten hebben geen werkdruk","Pakketten hoeven nooit gecontroleerd te worden"],"correct":0,"explanation":"Een lek binnen in het rek zie je niet meteen; lekspray en luisteren zijn daarom cruciaal."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Wat is de meest voorkomende afkeur die jullie deze week bij cilinders zagen?</li>
    <li>Zijn er nog ergens schone reserve O-ringen tekort of door elkaar geraakt?</li>
    <li>Voelt iedereen zich vrij om een batch even stil te zetten bij twijfel?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Pak één binnenkomende lege cilinder en laat een operator hardop de 6 punten uit het schema aanwijzen.</p>
</div>$soltb$, 6);

  -- 10. Spoelen van Cilinders en Pakketten (Emmen & Tilburg)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Spoelen van Cilinders en Pakketten (Emmen & Tilburg)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Spoelen van Cilinders en Pakketten (Emmen & Tilburg)$soltb$,
      $soltb$Waarom 3× klein spoelen werkt, stijgbuizen (gaskant vs. liggend), CO₂-spoelgewichten en de aparte spoeltabellen voor SOL Tilburg én SOL Emmen.$soltb$,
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
    SET description = $soltb$Waarom 3× klein spoelen werkt, stijgbuizen (gaskant vs. liggend), CO₂-spoelgewichten en de aparte spoeltabellen voor SOL Tilburg én SOL Emmen.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Waarom 3× een beetje werkt + stijgbuizen rechtop of liggend$soltb$, $soltb$/toolbox-images/diagrams/spoelen-principe-en-stijgbuis.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De gouden regel: vaker met een klein beetje!$soltb$, $soltb$<p>Te weinig spoelen zorgt voor <strong>afgekeurd gas, klantklachten en extra labkosten</strong>. Bij medische gassen is minimaal 3× spoelen <strong>wettelijk verplicht</strong>.</p>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">“3× een beetje” werkt — “1× heel veel” NIET!</div>
  Elke keer spoelen en aflaten haalt een groot deel van het vuil en vocht weg.<br/>
  <strong>Gasvormig:</strong> laatste spoeling altijd <strong>max. 10 bar</strong> → dan analyseren → opschrijven op de vulstaat!
</div>
<ul>
  <li><strong>Blauw label / tape (= nieuw of herkeurd):</strong> bevat lucht of restvocht → <strong>vaker spoelen!</strong></li>
  <li><strong>RPV-afsluiter (restdrukventiel) in gebruik:</strong> houdt het oude goede gas binnen → soms minder vaak spoelen (check jouw vestigingstabel hieronder!).</li>
</ul>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>RPV / restdrukventiel:</strong> Speciale kraan die voorkomt dat de cilinder helemaal leegloopt of lucht naar binnen zuigt.</li>
    <li><strong>Stijgbuis:</strong> Buis binnen in de cilinder tot op de bodem om vloeistof (CO₂ / lachgas) eruit te halen.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Stijgbuizen & hoeveelheden bij CO₂ en Lachgas (N₂O)$soltb$, $soltb$<p>Vocht blijft soms als ‘ijsklompje’ in vloeistof hangen. Dat krijg je er alleen uit via de <strong>gasfase</strong>:</p>
<ul>
  <li><strong>Stijgbuis MÉT aparte gaskant</strong> (bijv. MarcoGas, Huisman, CO₂ koeltechn.): nieuw eerst behandelen met N₂; altijd <strong>rechtop spoelen via de gaskant</strong>.</li>
  <li><strong>Stijgbuis ZÓNDER gaskant</strong> (bijv. Lachgas Medtronic): nieuw eerst behandelen met N₂; <strong>liggend (horizontaal)</strong> spoelen!</li>
  <li><strong>Hoeveel per spoelbeurt?</strong>
    <ul>
      <li><strong>N₂O (Lachgas):</strong> <strong>5 sec. in</strong> en <strong>30 sec. uit</strong>.</li>
      <li><strong>CO₂ t/m 14 L:</strong> min. <strong>0,2 kg</strong> per keer.</li>
      <li><strong>CO₂ 15 t/m 50 L:</strong> min. <strong>0,5 kg</strong> per keer.</li>
      <li><strong>CO₂ pakketten:</strong> min. <strong>5,0 kg</strong> per keer.</li>
    </ul>
  </li>
</ul>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Spoeltabel SOL Tilburg (A6-kaartje)$soltb$, $soltb$<p><span class="sol-loc-badge sol-loc-tilburg">SOL TILBURG</span> Let op: gebruik in Emmen de tabel hieronder!</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Soort gas</th>
        <th>Product</th>
        <th>In gebruik</th>
        <th>Nieuw / Herkeur</th>
        <th>Opmerking</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>Medisch (RPV &amp; MDT)</strong></td><td>Enkel gas &amp; Booster (O₂, Lucht)</td><td><strong>3×</strong></td><td><strong>3×</strong></td><td>Min. 5 bar (nieuw eerst aflaten)</td></tr>
      <tr><td><strong>Medisch (RPV &amp; MDT)</strong></td><td>Mengsel</td><td><strong>3×</strong></td><td><strong>3×</strong></td><td>Max. 10 bar</td></tr>
      <tr><td><strong>Medisch Vloeibaar</strong></td><td>CO₂ EP / N₂O zonder stijgbuis</td><td><strong>3×</strong></td><td><strong>5×</strong></td><td>Rechtop</td></tr>
      <tr><td><strong>Medisch Vloeibaar</strong></td><td>N₂O MDT mét stijgbuis (Medtronic)</td><td><strong>3×</strong></td><td><strong>5× (behandeld!)</strong></td><td><strong>Liggend</strong> spoelen</td></tr>
      <tr><td><strong>AliSOL (RPV)</strong></td><td>Gasvormig enkel / mengsel</td><td><strong>1×</strong></td><td><strong>3×</strong></td><td>Enkel: min. 5 bar · Mengsel: max. 10 bar</td></tr>
      <tr><td><strong>AliSOL (RPV)</strong></td><td>Vloeibaar (CO₂)</td><td><strong>1×</strong></td><td><strong>5×</strong></td><td>—</td></tr>
      <tr><td><strong>Technisch</strong></td><td>Gasvormig (Ar, N₂, Weldmix, Formeer)</td><td><strong>3×</strong></td><td><strong>3×</strong></td><td>Max. 10 bar + analyse</td></tr>
      <tr><td><strong>Technisch Vloeibaar</strong></td><td>CO₂ technisch</td><td><strong>3×</strong></td><td><strong>5×</strong></td><td>Rechtop</td></tr>
      <tr><td><strong>Hoogzuiver Vloeibaar</strong></td><td>CO₂ 4.0 &amp; Koeltechnisch (stijgbuis)</td><td><strong>5×</strong></td><td><strong>5× (behandeld!)</strong></td><td><strong>Langs de gaskant</strong></td></tr>
    </tbody>
  </table>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Spoeltabel SOL Emmen (A6-kaartje)$soltb$, $soltb$<p><span class="sol-loc-badge sol-loc-emmen">SOL EMMEN</span> Let op de verschillen met Tilburg (bijv. mengsel AliSOL/Medisch &amp; technisch enkel gas)!</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Soort gas (Emmen)</th>
        <th>Product</th>
        <th>In gebruik</th>
        <th>Nieuw / Herkeur</th>
        <th>Opmerking</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>Medisch &amp; Lucht (RPV)</strong></td><td>Enkel gas (O₂ 200/300, Ar MD)</td><td><strong>3×</strong></td><td><strong>3×</strong></td><td>Min. 5 bar</td></tr>
      <tr><td><strong>Medisch &amp; Lucht (RPV)</strong></td><td>Mengsel (Carbogeen, Lucht 4.0 / droog / adem)</td><td><strong>1×</strong></td><td><strong>4×</strong></td><td>Min. 5 bar</td></tr>
      <tr><td><strong>AliSOL (RPV)</strong></td><td>Enkel gas (O₂, N₂*)</td><td><strong>1×*</strong></td><td><strong>3×</strong></td><td>Min. 5 bar (*herhaal als NC)</td></tr>
      <tr><td><strong>AliSOL (RPV)</strong></td><td>Mengsel AliSOL</td><td><strong>1×</strong></td><td><strong>4×</strong></td><td>Min. 5 bar</td></tr>
      <tr><td><strong>Technisch Gasvormig</strong></td><td>Enkel gas (O₂, Ar, N₂*)</td><td><strong>1×</strong></td><td><strong>3×</strong></td><td>Min. 5 bar (*max. 20 bar)</td></tr>
      <tr><td><strong>Technisch Gasvormig</strong></td><td>Mengsel (Weldmix / Enermix)</td><td><strong>3×</strong></td><td><strong>3×</strong></td><td>Analyse goed vóór vullen</td></tr>
    </tbody>
  </table>
</div>$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Spoelen & Analyseren$soltb$, $soltb$[{"text":"Ik heb de tabel van MIJN vestiging (Emmen of Tilburg) gebruikt"},{"text":"Ik heb gekeken of er blauwe labels/tapes (nieuw/herkeurd) of stijgbuizen in de batch zitten"},{"text":"Het juiste aantal spoelbeurten en gewicht/druk is helemaal uitgevoerd"},{"text":"Stijgbuis mét gaskant: via gaskant · zónder gaskant (Medtronic): liggend"},{"text":"Na laatste spoeling (max. 10 bar) geanalyseerd en opgeschreven op de vulstaat"}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Spoelen van Cilinders & Pakketten$soltb$, $soltb$[{"question":"Waarom werkt 3× een beetje spoelen beter dan 1× drie keer zo veel?","options":["Dat is sneller","Elke spoelbeurt voert opnieuw het verdunde vuil en vocht af","Dat maakt geen verschil","Anders werkt de weegschaal niet"],"correct":1,"explanation":"Na 3× spoelen blijft er veel minder restvuil achter dan na 1 grote spoelbeurt."},{"question":"Hoe vaak moet Medicinale Zuurstof minimaal gespoeld worden?","options":["1×","2×","Altijd min. 3× (wettelijke eis)","Alleen bij nieuwe cilinders"],"correct":2,"explanation":"Voor medicinale enkelgassen is minimaal 3× spoelen verplicht in zowel Emmen als Tilburg."},{"question":"Hoe spoel je een stijgbuiscilinder zónder gaskant (zoals Medtronic lachgas)?","options":["Ondersteboven","Liggend (3× in gebruik, 5× nieuw/herkeurd)","1× rechtop met 50 bar","Niet spoelen"],"correct":1,"explanation":"Liggend komt het vocht beter bij de gasfase zodat het mee naar buiten blaast."},{"question":"Bij welke maximale druk meet/analyseer je na de laatste spoelbeurt (gasvormig)?","options":["200 bar","Max. 10 bar","50 bar","Vacuüm"],"correct":1,"explanation":"Zo meet je betrouwbaar het resterende gas in de cilinder zonder onnodig gasverlies."},{"question":"Waarom hebben Emmen en Tilburg elk een eigen A6-kaartje?","options":["Alleen voor de kleur","Omdat aantallen spoelbeurten per product/installatie verschillen (bijv. AliSOL mengsel nieuw: 4× Emmen vs. 3× Tilburg)","Omdat de wet anders is"],"correct":1,"explanation":"Gebruik daarom altijd de kaart van je eigen vestiging!"}]$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hangt op elk vulstation vandaag het actuele A6-spoelkaartje van deze vestiging?</li>
    <li>Herkennen nieuwe collega’s het verschil tussen een RPV-afsluiter en een gewone kraan?</li>
    <li>Waarom schrijven we elke spoelbeurt en analyse meteen op de vulstaat (en niet aan het eind van de dag)?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check of het A6-kaartje bij één vulstation schoon, leesbaar en voor de juiste vestiging (Emmen of Tilburg) hangt.</p>
</div>$soltb$, 8);

  -- 11. Bestickering Medische Eigendomscilinders
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Bestickering Medische Eigendomscilinders$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Bestickering Medische Eigendomscilinders$soltb$,
      $soltb$Welk label komt op de schouder (productsticker/ADR) en welk label op de body (SOL farma-label in de taal van de klant: NL/DE/ES)?$soltb$,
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
    SET description = $soltb$Welk label komt op de schouder (productsticker/ADR) en welk label op de body (SOL farma-label in de taal van de klant: NL/DE/ES)?$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Overzicht: 2 verplichte stickers op de juiste plek$soltb$, $soltb$/toolbox-images/diagrams/bestickering-medisch-overzicht.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Voorbeeld uit de praktijk: medische eigendomscilinders$soltb$, $soltb$/toolbox-images/stickers/page_3.jpg$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wie zorgt voor welk label?$soltb$, $soltb$<p>We vullen medische eigendomscilinders voor onder meer <strong>Huisman, Air Liquide (Medidis), Westfalen en SOL / Nippon Duitsland</strong>. Elke cilinder heeft <strong>2 labels</strong> nodig:</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Productsticker (ADR, op de schouder)</h4>
    <ul>
      <li>Hoort eigenlijk van de <strong>eigenaar (klant)</strong> te zijn.</li>
      <li><em>Medische Lucht:</em> sticker op de <strong>schouder</strong>.</li>
      <li><em>Medische Zuurstof:</em> <strong>witte body én witte schouder</strong>.</li>
      <li><strong>SOL blijft altijd verantwoordelijk</strong> dat er geen cilinder zonder goede gevaarsticker de weg op gaat!</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Farma-label (op de body)</h4>
    <ul>
      <li>Is <strong>ALTIJD een label van SOL</strong>.</li>
      <li>Moet in de <strong>taal van de klant</strong> zijn: <strong>NL</strong>, <strong>DE</strong> (Duits) of <strong>ES</strong> (Spaans).</li>
      <li>Een NL-label op een Duitse cilinder mag <strong>NOOIT</strong>!</li>
    </ul>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Praktijkvoorbeelden: fout of verkleurd label$soltb$, $soltb$/toolbox-images/stickers/page_7.jpg$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat doe je als een sticker weg, kapot of verkleurd is?$soltb$, $soltb$<h3>A. Productsticker (schouder) weg of verkleurd</h3>
<ul>
  <li><strong>1 of 2 cilinders:</strong> oude resten weghalen en een goede SOL-productsticker plakken.</li>
  <li><strong>Meerdere cilinders / hele batch:</strong> <strong>NIET vullen!</strong> Zet apart (NC) en overleg eerst met de <strong>productieleider</strong>.</li>
</ul>
<h3>B. Farma-label (body) weg, kapot of verkeerde versie</h3>
<ul>
  <li><strong>Voor Nederland:</strong> vervangen door het actuele SOL NL-label.</li>
  <li><strong>Voor Duitsland / Spanje:</strong> check versie en datum! Klopt het niet? <strong>Niet vullen (NC)</strong> en melden bij de productieleider.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Keurdatum verlopen?</div>
  Zet de cilinder <strong>vooraan in de bak met een GEEL label</strong> — absoluut niet vullen!
</div>$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Medische eigendomscilinders$soltb$, $soltb$[{"text":"Kleurcode en keurdatum kloppen (verlopen = vooraan in bak met geel label)"},{"text":"Productsticker op de schouder is heel, goed leesbaar en niet verkleurd"},{"text":"Farma-label van SOL is in de juiste taal (NL / DE / ES) met juiste versie"},{"text":"Bij meerdere foute cilinders stop ik en vraag ik eerst de productieleider"}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Bestickering Eigendomscilinders$soltb$, $soltb$[{"question":"Waar hoort de productsticker op Medische Lucht?","options":["Op de body","Op de hals","Op de kap","Op de schouder"],"correct":3,"explanation":"Het ADR-/productetiket hoort op de schouder van de cilinder."},{"question":"Welke kleuren heeft een cilinder Medische Zuurstof?","options":["Witte body, witte schouder","Witte body, zwarte schouder","Groene body, witte schouder","Grijze body, witte schouder"],"correct":0,"explanation":"Medische zuurstof is helemaal wit: witte body en witte schouder."},{"question":"Wie moet in de basis zorgen dat de eigendomscilinder een goede productsticker heeft?","options":["De klant (eigenaar)","De chauffeur"],"correct":0,"explanation":"De eigenaar is als eerste aan zet — maar SOL mag zonder goed label toch niet verzenden!"},{"question":"Mogen we een cilinder zonder goede productsticker naar de klant sturen?","options":["Nee, nooit (ADR-verantwoordelijkheid)","Ja, bij eigendom wel"],"correct":0,"explanation":"Bij vervoer van gevaarlijke stoffen is een goed ADR-etiket wettelijk verplicht."},{"question":"In welke taal moet het farma-label staan?","options":["Altijd Engels","Altijd Nederlands","In de taal van het land van de klant (NL / DE / ES)","Alleen een barcode"],"correct":2,"explanation":"Een ziekenhuis of patiënt moet het medicijnlabel in zijn eigen taal kunnen lezen."},{"question":"Duits label op? Mag je tijdelijk een Nederlands label plakken?","options":["Nee, niet vullen en meteen melden bij productieleider","Ja, beter iets dan niets"],"correct":0,"explanation":"Verkeerde taal op een geneesmiddel is een ernstige GMP-afwijking."},{"question":"Meerdere eigendomscilinders missen hun productsticker. Wat doe je?","options":["Gewoon vullen","Nieuwe over de oude heen plakken","Eerst overleggen met productieleider; pas na overleg vullen/bestickeren","Rood spuiten"],"correct":2,"explanation":"Bij grote aantallen moet de klant hierop worden aangesproken via de productieleider."},{"question":"De keurdatum is verlopen. Waar zet je de cilinder?","options":["Achterin met rood label","Achterin met geel label","Vooraan met rood label","Vooraan in de bak apart met een geel label"],"correct":3,"explanation":"Zo ziet iedereen meteen dat de cilinder naar de keuring moet en niet gevuld mag worden."}]$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoe check je snel of een sticker verkleurd is (bijv. groen dat blauw geworden is)?</li>
    <li>Staan alle Duitse en Spaanse farma-labels netjes gescheiden van de Nederlandse?</li>
    <li>Wanneer handel je iets zelf af (1–2 cilinders) en wanneer stop je de batch?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Pak 1 medische cilinder van de vloer en controleer samen beide stickers: taal, versie en kleur.</p>
</div>$soltb$, 8);

  -- 12. Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Labels: ADR Gevaarsetiketten & Farmaceutische Etikettering$soltb$,
      $soltb$Verschil tussen het ADR-gevaarsetiket (‘banaan-etiket’) en het farmaceutische label/sleeve op medische gassen en dewars.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-12-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-12-v2.jpg$soltb$,
      'published',
      now(),
      12,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Verschil tussen het ADR-gevaarsetiket (‘banaan-etiket’) en het farmaceutische label/sleeve op medische gassen en dewars.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-12-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-12-v2.jpg$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Overzicht: ADR-sticker op schouder + Farma-label op body$soltb$, $soltb$/toolbox-images/diagrams/bestickering-medisch-overzicht.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$1. Het ADR-gevaarsetiket (“banaan-etiket”)$soltb$, $soltb$<p>Elke gevulde cilinder en dewar heeft een heel <strong>gevaarsetiket</strong> op de schouder. Daar staan de gevaarsymbolen en waarschuwingen op:</p>
<div class="sol-hazards">
  <div class="sol-hazard-item"><img src="/adr/ADR_5.1.svg" alt="ADR 5.1 · Zuurstof"/><div><strong>ADR 5.1 · Zuurstof</strong><br/><span>Oxiderend (brandbevorderend)</span></div></div>
  <div class="sol-hazard-item"><img src="/adr/ADR_2.1.svg" alt="ADR 2.1 · Formeer 10"/><div><strong>ADR 2.1 · Formeer 10</strong><br/><span>Zeer licht ontvlambaar</span></div></div>
  <div class="sol-hazard-item"><img src="/adr/ADR_2.2.svg" alt="ADR 2.2 · Argon / N₂ / CO₂"/><div><strong>ADR 2.2 · Argon / N₂ / CO₂</strong><br/><span>Gas onder druk · verstikkend</span></div></div>
</div>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Voorbeeld</th>
        <th>Gevaar</th>
        <th>Belangrijkste waarschuwing</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>Zuurstof (O₂)</strong></td><td>Brandbevorderend + druk</td><td>Weg van brandbare stoffen · vrij van olie en vet.</td></tr>
      <tr><td><strong>Formeer 10</strong></td><td>Brandbaar gas + druk</td><td>Zeer licht ontvlambaar · weg van vonken, vuur en hitte.</td></tr>
      <tr><td><strong>Argon (Ar)</strong></td><td>Gas onder druk</td><td>Niet brandbaar, wél verstikkend in hoge hoeveelheid.</td></tr>
    </tbody>
  </table>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$2. Farmaceutisch label (op geregistreerde medicijnen)$soltb$, $soltb$<p>Medicinale gassen zijn officiële medicijnen. Daarom moet er <strong>naast</strong> het ADR-etiket ook een <strong>farma-label of sleeve</strong> op:</p>
<ul>
  <li><strong>Medicinale zuurstof:</strong> cilinders én dewars</li>
  <li><strong>Medicinale synthetische lucht</strong> (21% O₂ in N₂)</li>
  <li><strong>Medicinaal lachgas</strong> (distikstofoxide, N₂O)</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Altijd eerst overleggen met de productieleider!</div>
  Check altijd het juiste <strong>versienummer</strong> op de verpakkingsinstructie. Overleg altijd <strong>vóór</strong> je plakt bij:<br/>
  • <strong>Lucht Spanje</strong> · • <strong>Lucht Duitsland</strong> · • <strong>Dewars Vivisol</strong>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Eindcontrole Etikettering$soltb$, $soltb$[{"text":"Elke cilinder en dewar heeft een recht, heel ADR-gevaarsetiket"},{"text":"Elke medische cilinder/dewar heeft ook het juiste farma-label of sleeve"},{"text":"Versienummer gecontroleerd op de verpakkingsinstructie"},{"text":"Bij Lucht Spanje, Lucht Duitsland en Dewars Vivisol eerst de productieleider gevraagd"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: ADR & Farmaceutische Labels$soltb$, $soltb$[{"question":"Welke labels moeten op een cilinder of dewar met Medicinale Zuurstof?","options":["Alleen het farma-label","Alleen het ADR-etiket","Allebei: ADR-gevaarsetiket én farma-label (juiste versie)","Alleen een barcode"],"correct":2,"explanation":"Het ADR-etiket is voor veilig vervoer, het farma-label voor veilig medisch gebruik."},{"question":"Bij welke drie stromen vraag je ALTIJD eerst de productieleider?","options":["Argon 4.8, Stikstof 5.0 en CO₂","Lucht Spanje, Lucht Duitsland en Dewars Vivisol","Droogijs blokken en pellets","Lege cilinders"],"correct":1,"explanation":"Deze stromen hebben afwijkende taal-/versie-eisen."},{"question":"Welk gevaar hoort op het ADR-etiket van Formeer 10?","options":["Brandbevorderend (5.1)","Brandbaar gas onder druk (2.1)","Giftig (2.3)","Geen symbool nodig"],"correct":1,"explanation":"Formeer bevat waterstof en is dus zeer licht ontvlambaar."},{"question":"Wat doe je als een farma-label een oud versienummer heeft?","options":["Gewoon gebruiken tot de rol op is","Niet plakken en de juiste versie opvragen bij de productieleider"],"correct":1,"explanation":"Een verouderd medicijnlabel kan onjuiste gebruiksinformatie bevatten."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoe check je snel of een rol farma-labels nog de juiste versie heeft?</li>
    <li>Zijn de oude rollen stickers overal weggehaald uit de bakken?</li>
    <li>Waar vinden nieuwe collega’s de verpakkingsinstructie?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check samen één rol farma-labels op de vullijn op versienummer en juiste opslag.</p>
</div>$soltb$, 6);

  -- 13. Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Kleurcodering Labels & Tapes (Geel, Rood, Blauw, Roze)$soltb$,
      $soltb$Wat betekenen Geel, Rood, Blauw en Roze? Duidelijk overzicht van de 4 kleuren voor losse cilinders (labels) en pallets/pakketten (tapes), inclusief Unfilling in Ramses.$soltb$,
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
    SET description = $soltb$Wat betekenen Geel, Rood, Blauw en Roze? Duidelijk overzicht van de 4 kleuren voor losse cilinders (labels) en pallets/pakketten (tapes), inclusief Unfilling in Ramses.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$De 4 kleuren in één oogopslag$soltb$, $soltb$/toolbox-images/diagrams/labels-tapes-kleurcodes.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Echte foto: de 4 SOL hanglabels (Geel, Blauw, Rood, Roze)$soltb$, $soltb$/toolbox-images/real/sol-labels.jpg$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wanneer gebruik je een label en wanneer tape?$soltb$, $soltb$<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Hanglabel</h4>
    <p>Voor <strong>losse cilinders</strong> (om de afsluiter of hals).</p>
  </div>
  <div class="sol-card">
    <h4>Gekleurde tape</h4>
    <p>Voor <strong>pallets, cilinderpakketten en vaste kappen</strong>.</p>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 4 kleuren en wat jij moet doen$soltb$, $soltb$<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Kleur</th>
        <th>Betekenis</th>
        <th>Wat doe jij?</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><span class="sol-tag sol-tag-geel">GEEL</span></td>
        <td><strong>Over keurdatum</strong></td>
        <td><strong>NIET vullen!</strong> Vooraan in de bak zetten voor herkeuring.</td>
      </tr>
      <tr>
        <td><span class="sol-tag sol-tag-rood">ROOD</span></td>
        <td><strong>Afgekeurd / NC</strong></td>
        <td>1. Schrijf reden + <strong>jouw initialen + datum</strong> op het label.<br/>2. Doe <strong>“Unfilling”</strong> in Ramses.<br/>3. SOL-cilinder in de <strong>NC-bak</strong>. <em>Eigendom van klant: bij de klantpartij laten staan!</em></td>
      </tr>
      <tr>
        <td><span class="sol-tag sol-tag-blauw">BLAUW</span></td>
        <td><strong>Nieuw / herkeurd / hersteld</strong></td>
        <td><strong>Vaker spoelen</strong> (check spoelschema) + lekspray op hals. SOL: tape eraf na goedkeur. <em>Klant: laten hangen!</em></td>
      </tr>
      <tr>
        <td><span class="sol-tag sol-tag-roze">ROZE</span></td>
        <td><strong>Klantklacht</strong></td>
        <td>Meteen uit de batch halen en <strong>direct naar het lab</strong> brengen. <strong>Niets aan veranderen of aflaten!</strong></td>
      </tr>
    </tbody>
  </table>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Goed gebruik van labels & tapes$soltb$, $soltb$[{"text":"Gele cilinders (buiten keur) vul ik nooit"},{"text":"Op elk rood label schrijf ik reden, initialen en datum + ik doe “Unfilling” in Ramses"},{"text":"Rode SOL-cilinder gaat in NC-bak; rode klantcilinder blijft bij de klantpartij"},{"text":"Roze cilinder (klacht) breng ik onveranderd meteen naar het lab"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Labels & Tapes$soltb$, $soltb$[{"question":"Welke 3 dingen doe je bij een ROOD label (afwijking / NC)?","options":["Alleen apart zetten","1) Reden + initialen + datum schrijven, 2) Unfilling in Ramses, 3) SOL in NC-bak (klant bij partij)","Toch vullen en later melden","Meteen naar het lab brengen"],"correct":1,"explanation":"Zonder tekst en Unfilling in Ramses weet de volgende collega niet wat er mis is."},{"question":"Wat doe je als je een ROZE label ziet (klantklacht)?","options":["Aflaten en opnieuw vullen","Direct uit de batch halen en onveranderd naar het lab brengen","Tape weghalen","Bij de lege cilinders zetten"],"correct":1,"explanation":"Het lab moet kunnen onderzoeken wat er in de cilinder zat — verander er dus niets aan!"},{"question":"Wanneer gebruik je gekleurde tape in plaats van een hanglabel?","options":["Alleen als labels op zijn","Bij pallets, pakketten en vaste kappen","Alleen bij zuurstof","Nooit"],"correct":1,"explanation":"Op pakketten, pallets of vaste kappen blijft een hanglabel niet goed zichtbaar."},{"question":"Wat doe je met een blauw label op een cilinder van een klant?","options":["Direct weggooien vóór het vullen","Extra spoelen en daarna laten hangen!","Vervangen door geel","Niet spoelen"],"correct":1,"explanation":"Alleen bij eigen SOL-cilinders haal je na afloop de blauwe tape eraf."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Waar liggen op onze afdeling de 4 kleuren labels, tapes en een watervaste stift?</li>
    <li>Vergeet men wel eens “Unfilling” in Ramses — en wat gaat er dan fout?</li>
    <li>Waar precies zet je een roze cilinder neer bij het lab?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check of alle 4 kleuren labels/tapes + een werkende stift aanwezig zijn bij de vulpost.</p>
</div>$soltb$, 7);

  -- 14. Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Nieuwe, Herkeurde en Herstelde Cilinders (Blauwe Markering)$soltb$,
      $soltb$Zo behandel je cilinders met blauwe tape of label: extra spoelen, precies op de hals lektesten met zeepoplossing en netjes afhandelen.$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-14-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-14-v2.jpg$soltb$,
      'published',
      now(),
      14,
      10,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Zo behandel je cilinders met blauwe tape of label: extra spoelen, precies op de hals lektesten met zeepoplossing en netjes afhandelen.$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-14-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-14-v2.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 14,
        estimated_duration_minutes = 10,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Waar spuit je lekspray & wat doe je daarna?$soltb$, $soltb$/toolbox-images/diagrams/blauw-label-lektest-flow.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Echte foto: gekleurde tapes (Rood NC, Geel Keur, Blauw Nieuw)$soltb$, $soltb$/toolbox-images/real/sol-tapes.png$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom vraagt een blauw label extra aandacht?$soltb$, $soltb$<p><span class="sol-tag sol-tag-blauw">BLAUW</span> staat voor <strong>nieuw, herkeurd of hersteld</strong> (nieuwe afsluiter). Er zijn 2 extra risico’s:</p>
<ol>
  <li><strong>Lucht of vocht binnenin:</strong> De cilinder is nog niet met ons gas gevuld geweest. Daarom <strong>vaker spoelen</strong> (bijv. vloeibaar medisch/technisch <strong>5× i.p.v. 3×</strong>; AliSOL gas <strong>3× i.p.v. 1×</strong>; AliSOL vloeibaar <strong>5× i.p.v. 1×</strong>).</li>
  <li><strong>Nieuwe kraan gemonteerd:</strong> De schroefdraad tussen kraan en hals is hier nog niet onder hoge druk getest.</li>
</ol>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Lektest met lekspray (zeepoplossing)$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Altijd spuiten op de naad tussen afsluiter en hals!</div>
  Spuit tijdens of na het vullen <strong>goedgekeurde lekspray</strong> rond de hals van elke blauwe SOL NL-cilinder. Kijk goed of er <strong>belletjes</strong> ontstaan.
</div>
<div class="sol-grid-2">
  <div class="sol-card sol-do">
    <h4>GEEN belletjes (dicht) &amp; analyse OK</h4>
    <p><strong>SOL-cilinder:</strong> blauwe tape weghalen.<br/><strong>Eigendomscilinder klant:</strong> blauw label/tape <strong>laten hangen!</strong></p>
  </div>
  <div class="sol-card sol-dont">
    <h4>WEL belletjes (lek!)</h4>
    <p>Meteen <span class="sol-tag sol-tag-rood">ROOD</span> NC-label erop (reden + initialen + datum) + <strong>Unfilling in Ramses</strong> + veilig aflaten en apart zetten!</p>
  </div>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Blauwe cilinders$soltb$, $soltb$[{"text":"Ik spoel vaker volgens het schema “Nieuw / Herkeur”"},{"text":"Ik spuit lekspray op de naad tussen afsluiter en cilinderhals"},{"text":"Bij belletjes geef ik direct een rood NC-label + Unfilling in Ramses"},{"text":"Bij SOL-cilinders haal ik na goedkeur de blauwe tape eraf (bij klant laat ik hem hangen)"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Nieuw, Herkeurd & Hersteld$soltb$, $soltb$[{"question":"Waar test je een blauw gemarkeerde SOL-cilinder op lekkage?","options":["Op de uitlaat op 2 meter afstand luisteren","Met lekspray precies op de naad tussen afsluiter en cilinderhals","Alleen de schroefdraad natmaken met water","Niet nodig, is al getest"],"correct":1,"explanation":"Een nieuwe kraan lekt het vaakst op de verbinding met de cilinderhals."},{"question":"Hoe vaak spoel je een nieuwe of herkeurde AliSOL vloeibaar-CO₂ cilinder (RPV)?","options":["1×","3×","5×","Niet spoelen"],"correct":2,"explanation":"In gebruik 1×, maar nieuw/herkeurd altijd 5× om lucht en vocht goed te verwijderen."},{"question":"Er zitten belletjes rond de hals van de afsluiter. Wat doe je?","options":["Nog een sleutel pakken en onder 200 bar strakker draaien","Meteen rood NC-label + Unfilling + veilig aflaten","Even wachten of het stopt"],"correct":1,"explanation":"Nooit aan een lekkende kraan sleutelen terwijl hij onder hoge druk staat!"},{"question":"Wat doe je met de blauwe tape na een goede test en analyse?","options":["Bij SOL-cilinders eraf halen; bij eigendom van klant laten hangen","Altijd eraf halen","Altijd laten hangen","Overschilderen"],"correct":0,"explanation":"Zo ziet de klant bij eigendomscilinders nog dat hij net gekeurd/hersteld is."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Staat er op elk vulstation een fles goedgekeurde lekspray (geen gewoon afwasmiddel!)?</li>
    <li>Zijn er collega’s die twijfelen of een tape van SOL of van een klant is?</li>
    <li>Zien we na de herkeur vaak kleine lekken aan de hals?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Controleer of de leksprayfles bij de vulpost gevuld, schoon en nog houdbaar is.</p>
</div>$soltb$, 7);

  -- 15. Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Voedselveiligheidscultuur & HACCP Food Safety Pills (QA.014.b)$soltb$,
      $soltb$AliSOL gassen voor eten en drinken, de 3 beschermingslagen (PRP, CP, CCP) in gewone taal, alle 7 Food Safety Culture Pills en omgaan met fouten (NC’s).$soltb$,
      $soltb$Kwaliteit & GMP$soltb$,
      $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
      'published',
      now(),
      15,
      16,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$AliSOL gassen voor eten en drinken, de 3 beschermingslagen (PRP, CP, CCP) in gewone taal, alle 7 Food Safety Culture Pills en omgaan met fouten (NC’s).$soltb$,
        category = $soltb$Kwaliteit & GMP$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-15.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 15,
        estimated_duration_minutes = 16,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$3 lagen bescherming + simpele risicomatrix (Kans × Gevolg)$soltb$, $soltb$/toolbox-images/diagrams/haccp-drie-lagen-en-pg.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waarom zo streng bij AliSOL? (Eten & Drinken)$soltb$, $soltb$<p>Onder de naam <strong>AliSOL</strong> maken we gassen die <strong>direct in eten en drinken</strong> komen: bubbels in frisdrank en bier (CO₂), invriezen (vloeibare stikstof) en vlees/groenten langer vers houden.</p>
<p>Wij staan geregistreerd bij de <strong>NVWA</strong> en zijn gecertificeerd volgens <strong>ISO / FSSC 22000 (HACCP)</strong>.</p>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Het hoofd stuurt de arm! (3 P’s &amp; 3 lenzen)</div>
  Werk niet op de automatische piloot. Denk aan de <strong>3 P’s: People (mensen) · Proces · Product</strong>.<br/>
  <strong>Mensen (PEOPLE)</strong> zijn het allerbelangrijkst! Kijk steeds door 3 lenzen:<br/>
  <strong>1. IK</strong> (let op wat ik doe) · <strong>2. WIJ</strong> (samenwerken &amp; eerlijk melden) · <strong>3. WAT</strong> (veilig product voor de klant!).
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>PRP (basis):</strong> Basisregels voor schoon werken en goed onderhoud. Staan altijd aan.</li>
    <li><strong>CP / oPRP:</strong> Extra controlepunt als basisregels alleen niet genoeg zijn (bijv. cilinders spoelen).</li>
    <li><strong>CCP (kritisch punt):</strong> Allerbelangrijkste meting vóór vrijgave: eindanalyse met vaste grenswaarde.</li>
    <li><strong>NC (Non-Conformiteit):</strong> Een fout of afwijking. Meteen blokkeren, oorzaak zoeken en van leren!</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$video$soltb$, $soltb$SOL Group — Food Safety Culture Pill 1 (introductie)$soltb$, $soltb$https://youtu.be/9RokEqJPDyE$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Alle 7 Food Safety Culture Pills (korte films)$soltb$, $soltb$<p>Handig om één filmpje per ploegoverleg te kijken (elk maar 1–2 minuten):</p>
<div class="sol-pill-links">
  <a class="sol-pill-link" href="https://youtu.be/9RokEqJPDyE" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">1</span><span><strong>Het hoofd stuurt de arm</strong><br/>De 3 P’s: People, Proces, Product.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/MuV03KLgyFw" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">2</span><span><strong>Betrokkenheid (3 lenzen)</strong><br/>Ik, Wij en Wat — samen voor de klant.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/E0dbmMnMAXw" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">3</span><span><strong>3 soorten maatregelen</strong><br/>PRP, CP en CCP uitgelegd.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/UqQPntXPLv8" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">4</span><span><strong>Onderhoud &amp; leveranciers</strong><br/>Installaties schoon &amp; goed onderhouden.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/zw0zMCAQceo" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">5</span><span><strong>Non-conformiteiten (NC’s)</strong><br/>Eerlijk melden &amp; leren van fouten.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/HEwf7uHgUEs" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">6</span><span><strong>Risicoanalyse (P × G)</strong><br/>Kans × Gevolg &amp; waarom we spoelen.</span></a>
  <a class="sol-pill-link" href="https://youtu.be/avZrdZoRWWg" target="_blank" rel="noopener noreferrer"><span class="sol-pill-num">7</span><span><strong>Belangrijkste basis = PEOPLE</strong><br/>Jouw aandacht maakt het verschil!</span></a>
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat doe je bij een fout of afwijking (NC)?$soltb$, $soltb$<ol>
  <li><strong>Direct ingrijpen:</strong> stoppen en apart zetten (probleem mag niet naar de klant!).</li>
  <li><strong>Oorzaak zoeken:</strong> hoe kon dit gebeuren?</li>
  <li><strong>Oplossen voor de toekomst:</strong> zorgen dat het niet nog een keer gebeurt (via Quality / HACCP).</li>
</ol>
<p><strong>Eerlijk melden mag altijd!</strong> Verstoppen is gevaarlijk — melden maakt ons samen sterker.</p>$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Mijn rol bij voedselveiligheid (AliSOL)$soltb$, $soltb$[{"text":"Ik spoel en analyseer AliSOL precies volgens QA.014.b en schrijf alles op de vulstaat"},{"text":"Na onderhoud let ik op dat er geen vuil op aansluitingen zit"},{"text":"Zie ik iets geks aan een AliSOL-cilinder? Ik meld het meteen als NC"},{"text":"Ik werk bewust: dit gas komt uiteindelijk in eten of drinken van mensen"}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Voedselveiligheidscultuur & HACCP$soltb$, $soltb$[{"question":"Onder welke naam verkoopt SOL voedingsgassen?","options":["Weldmix","AliSOL (onder HACCP / ISO-FSSC 22000)","Medidis","Alleen technisch gas"],"correct":1,"explanation":"AliSOL is ons merk voor voedingsgassen en valt onder streng toezicht van de NVWA."},{"question":"Hoe rekent het HACCP-team uit hoe groot een risico is?","options":["Op basis van de prijs","Kans dat het gebeurt (P) × Ernst van het gevolg (G)","Op het aantal pallets","Alleen na een klacht"],"correct":1,"explanation":"Hoe groter de kans én het gevolg, hoe zwaarder de maatregel (van PRP naar CP naar CCP)."},{"question":"Wat is volgens Pill 7 de allerbelangrijkste basisvoorwaarde (PRP)?","options":["Nieuwe verf","PEOPLE — oplettende en betrokken mensen","Meer papier","Snellere printers"],"correct":1,"explanation":"De beste machines en regels werken alleen als mensen bewust opletten."},{"question":"Wat doe jij als operator bij een CP of CCP (zoals spoelen en analyseren)?","options":["Alleen als er tijd is","Uitvoeren op het juiste moment, opschrijven én meteen melden als iets niet klopt","Wachten op het externe lab","Alleen bij nieuwe cilinders"],"correct":1,"explanation":"Meten, opschrijven en stoppen bij afwijking beschermt de consument."},{"question":"Er gaat iets mis met een AliSOL-batch. Wat is de eerste stap?","options":["Stil blijven en doorwerken","Direct blokkeren/apart zetten en eerlijk melden","De datum aanpassen"],"correct":1,"explanation":"Eerlijk melden voorkomt dat een onveilig product bij de consument terechtkomt."}]$soltb$, 7);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Kijk vandaag één korte Food Safety Pill (bijv. Pill 5 of Pill 7) samen met het team.</li>
    <li>Zou jij het gas uit onze AliSOL-cilinders zelf aan je eigen gezin willen geven?</li>
    <li>Welk moment tijdens een drukke shift maakt de kans op “automatische piloot” het grootst?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check één recente vulstaat van AliSOL: zijn alle spoelbeurten en analyses volledig en leesbaar ingevuld?</p>
</div>$soltb$, 8);

  -- 16. Gedragsgerichte Veiligheid — BBS (SF.016.a)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Gedragsgerichte Veiligheid — BBS (SF.016.a)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Gedragsgerichte Veiligheid — BBS (SF.016.a)$soltb$,
      $soltb$De veiligheidspiramide van Heinrich, waarom 76% van ongevallen gedrag is, de 3 voorwaarden (Ik kan / Ik weet / Ik wil) en respectvol aanspreken.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
      'published',
      now(),
      16,
      11,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$De veiligheidspiramide van Heinrich, waarom 76% van ongevallen gedrag is, de 3 voorwaarden (Ik kan / Ik weet / Ik wil) en respectvol aanspreken.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-16.jpg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 16,
        estimated_duration_minutes = 11,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Veiligheidspiramide (1 / 29 / 300) + cijfers van ongevallen$soltb$, $soltb$/toolbox-images/diagrams/bbs-piramide-en-feedback.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$De 3 dingen die nodig zijn voor veilig werken$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Check bij elke taak: Kan, Weet, Wil!</div>
  1. <strong>“Ik kan…”</strong> — veilige spullen en de juiste PBM’s.<br/>
  2. <strong>“Ik weet…”</strong> — goede uitleg en training.<br/>
  3. <strong>“Ik wil…”</strong> — veilig werken en elkaar durven helpen/aanspreken.
</div>
<p><strong>BBS</strong> (<em>Behavior Based Safety</em>) betekent: niet wachten op een ongeluk, maar <strong>elkaar elke dag scherp houden op veilig gedrag</strong>.</p>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Hoe geef je feedback? (Letterlijke voorbeeldzinnen!)$soltb$, $soltb$<p>Onderzoek laat zien: <strong>meteen op de vloer iets zeggen</strong> werkt <strong>4× tot 5× beter</strong> dan weken later in een overleg.</p>
<div class="sol-grid-2">
  <div class="sol-card sol-do">
    <h4>Compliment geven (positief!)</h4>
    <ol>
      <li><strong>Zeg wat je ziet:</strong> <em>“Fijn dat je je handschoenen en lange mouwen aan hebt.”</em></li>
      <li><strong>Zeg waarom dat slim is:</strong> <em>“Zo voorkom je brand- en snijwonden.”</em></li>
      <li><strong>Luister</strong> en sluit positief af.</li>
    </ol>
  </div>
  <div class="sol-card">
    <h4>Iemand aanspreken (respectvol!)</h4>
    <ol>
      <li><strong>Zeg rustig wat je ziet:</strong> <em>“Hé, de veiligheidskooi staat nog open.”</em></li>
      <li><strong>Zeg het risico:</strong> <em>“Als een slang klapt, komt die tegen je hoofd.”</em></li>
      <li><strong>Vraag waarom &amp; luister:</strong> <em>“Loopt er iets vast? Laten we het samen oplossen.”</em></li>
    </ol>
  </div>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig gedrag in mijn dienst$soltb$, $soltb$[{"text":"Ik check vóór mijn taak of ik de spullen (“Ik kan”) en uitleg (“Ik weet”) heb"},{"text":"Ik geef collega’s ook een compliment als ik veilig gedrag zie"},{"text":"Bij onveilig gedrag zeg ik het meteen, rustig en met respect"},{"text":"Ik meld bijna-ongelukken (near misses) en sta zelf open voor tips"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Behavior Based Safety (SF.016.a)$soltb$, $soltb$[{"question":"Welk deel van ongevallen komt volgens onderzoek door menselijk gedrag?","options":["4%","20%","76%","0%"],"correct":2,"explanation":"76% hangt samen met gewoonten en handelingen. Daarom helpt elkaar aanspreken enorm."},{"question":"Wanneer werkt veiligheidsfeedback het best?","options":["Eén keer per jaar","Meteen ter plekke op het moment zelf","Pas na een ongeluk","Via een briefje achteraf"],"correct":1,"explanation":"Direct feedback geven verlaagt onveilig gedrag met een factor 4× tot 5×."},{"question":"Wat is stap 3 als je iemand aanspreekt op onveilig gedrag?","options":["Boos weglopen","Vragen waarom het zo ging en luisteren (misschien hapert er iets)","Een boete geven","Negeren als hij ervaren is"],"correct":1,"explanation":"Vaak is er een praktische reden (bijv. een kapotte kooi of geen handschoenen)."},{"question":"Waarom melden we óók bijna-ongelukken (near misses)?","options":["Om iemand de schuld te geven","Omdat 300 bijna-ongelukken wijzen op het volgende échte ongeval — we kunnen het eerst oplossen!","Alleen voor de verzekering"],"correct":1,"explanation":"Wie de onderkant van de piramide aanpakt, voorkomt ernstig letsel aan de top."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoe reageer jij zelf als een nieuwe of jongere collega jou ergens op aanspreekt?</li>
    <li>Welk “bijna-ongeluk” (struikelen, vallende kap, lekkage) zagen we laatst en hebben we toen gemeld?</li>
    <li>Geven we vaak genoeg een compliment als iemand het goed doet?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Spreek af dat iedereen vandaag minstens één positief compliment geeft over veilig werken.</p>
</div>$soltb$, 6);

  -- 17. Good Housekeeping & Spill Kits (SF.009.b)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Good Housekeeping & Spill Kits (SF.009.b)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Good Housekeeping & Spill Kits (SF.009.b)$soltb$,
      $soltb$Orde, netheid en veilige vluchtwegen (SF.009.b), plus het levensbelangrijke verschil tussen gemorst ammoniumnitraat en olie/chemicaliën.$soltb$,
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
    SET description = $soltb$Orde, netheid en veilige vluchtwegen (SF.009.b), plus het levensbelangrijke verschil tussen gemorst ammoniumnitraat en olie/chemicaliën.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Gemorst? Kies altijd de juiste spill kit!$soltb$, $soltb$/toolbox-images/diagrams/spill-kit-nitraat-vs-olie.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Alles op zijn eigen plek (SF.009.b)$soltb$, $soltb$<p>Een schone, opgeruimde werkplek geeft rust en voorkomt ongelukken zoals struikelen of aanrijdingen:</p>
<ul>
  <li>Zet losse cilinders altijd vast. Etiketten moeten leesbaar zijn.</li>
  <li>Houd <strong>vluchtroutes, nooddeuren en brandblussers</strong> altijd 100% vrij!</li>
  <li>Ruim gereedschap en afval <strong>meteen</strong> op na je klus.</li>
  <li><strong>Niet eten, drinken of roken</strong> op de productievloer.</li>
  <li>Geknoeid? <strong>Meteen opruimen</strong> met de juiste spullen!</li>
</ul>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Let op! Nitraat vs. Olie & Chemicaliën$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">LEVENSGEVAAR — Gemorst Ammoniumnitraat!</div>
  Gebruik <strong>NOOIT gewone absorptiekorrels, zaagsel of poetsdoeken!</strong> Dat geeft <strong>explosiegevaar!</strong><br/>
  <strong>Gebruik de speciale nitraat-kit bij de tank:</strong><br/>
  1. Eerst laten <strong>stollen</strong> (hard worden).<br/>
  2. Opvegen met <strong>plastic veger en blik</strong>.<br/>
  3. In de <strong>IBC met water bij F1</strong> gooien.
</div>
<div class="sol-callout sol-callout-sky">
  <div class="sol-callout-title">Olie of andere chemicaliën gemorst?</div>
  Gebruik de interventie spill kit:<br/>
  • <strong>SOL Tilburg:</strong> in <strong>F1</strong><br/>
  • <strong>SOL Emmen:</strong> bij de <strong>rollerbank</strong><br/>
  <strong>Kit gebruikt?</strong> Meteen melden bij de veiligheidsmanager zodat hij weer gevuld wordt!
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Opgeruimde werkplek$soltb$, $soltb$[{"text":"Losse cilinders staan vast en vluchtwegen + blussers zijn helemaal vrij"},{"text":"Geen afval, losse slangen, eten of drinken op de werkvloer"},{"text":"Ik weet waar de spill kit staat (F1 Tilburg / rollerbank Emmen)"},{"text":"Bij nitraat gebruik ik NOOIT korrels, maar plastic veger & blik → IBC met water"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Good Housekeeping & Spills (SF.009.b)$soltb$, $soltb$[{"question":"Hoe ruim je gemorst ammoniumnitraat veilig op?","options":["Met absorptiekorrels of zaagsel","Laten stollen → plastic veger & blik → IBC met water bij F1","Met een oliedoek in de prullenbak","Laten liggen"],"correct":1,"explanation":"Nitraat met organisch spul (korrels/zaagsel/doeken) kan exploderen."},{"question":"Waarom mogen korrels of zaagsel NOOIT bij ammoniumnitraat?","options":["Geeft vlekken","Geeft explosiegevaar!","Is te duur","Lost op in water"],"correct":1,"explanation":"Organisch materiaal + ammoniumnitraat is een gevaarlijke brand-/explosiecombinatie."},{"question":"Wat doe je nadat je spullen uit de spill kit gebruikt hebt?","options":["Niets","Meteen melden zodat de kit aangevuld wordt","De ton wegzetten","Water bijvullen"],"correct":1,"explanation":"Een lege spill kit helpt niemand bij het volgende lek!"},{"question":"Mag een pallet 10 minuten voor de nooddeur staan als je “zo terug bent”?","options":["Ja, als je maar snel bent","Nee, vluchtroutes en brandblussers moeten altijd 100% vrij zijn"],"correct":1,"explanation":"Een noodgeval wacht niet 10 minuten."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Is onze spill kit vandaag nog verzegeld en vol?</li>
    <li>Welke hoek van de hal slibt het snelst vol met spullen of losse pallets?</li>
    <li>Weet iedereen het verschil tussen de gewone spill kit en de speciale nitraat-kit?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Loop 1 minuut langs de nooddeur, dichtstbijzijnde brandblusser en spill kit.</p>
</div>$soltb$, 6);

  -- 18. Ergonomie: Tillen en Rollen van Gascilinders
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Ergonomie: Tillen en Rollen van Gascilinders$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Ergonomie: Tillen en Rollen van Gascilinders$soltb$,
      $soltb$Gezond tillen, veilig rollen (nooit aan de afsluiter!), vallende cilinder nooit opvangen en de SOL Arbo-grens voor 50L cilinders per shift.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-18-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-18-v2.jpg$soltb$,
      'published',
      now(),
      18,
      12,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Gezond tillen, veilig rollen (nooit aan de afsluiter!), vallende cilinder nooit opvangen en de SOL Arbo-grens voor 50L cilinders per shift.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-18-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-18-v2.jpg$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Goed vs. Fout: rollen aan kap/body + SOL Arbo-norm 50L$soltb$, $soltb$/toolbox-images/diagrams/ergonomie-tillen-en-rollen.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Praktijkfoto: veilig rollen met 1 hand op de gesloten kap en 1 op de body$soltb$, $soltb$/toolbox-images/real/cilinder-rollen-veilig.png$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Beter tillen is NIET tillen!$soltb$, $soltb$<p>Pak eerst een hulpmiddel: <strong>trolley, elektrische pompwagen of heftruck</strong>. Toch met de hand tillen?</p>
<ul>
  <li>Til met <strong>twee handen</strong>, sta recht en dicht bij de last.</li>
  <li><strong>Knieën buigen, rug recht!</strong> Houd de last tussen knie- en schouderhoogte.</li>
  <li><strong>Draai met je voeten</strong> — draai nooit vanuit je rug! Vraag bij zware dingen een collega.</li>
</ul>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Veilig rollen, pallets & SOL Arbo-grenzen$soltb$, $soltb$<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">3 gouden regels bij gascilinders</div>
  • <strong>Vallende cilinder? NOOIT opvangen!</strong> Laat vallen en spring opzij. Jij bent niet van staal.<br/>
  • <strong>NOOIT aan de afsluiter tillen of rollen!</strong> Eén hand op de <strong>beschermkap</strong>, één hand op de <strong>body</strong>.<br/>
  • Rol <strong>1 cilinder tegelijk</strong> en rol hem <strong>nooit liggend</strong> over de vloer.
</div>
<ul>
  <li><strong>PBM’s:</strong> veiligheidsschoenen en <strong>anti-impact handschoenen</strong> (pas op voor vingers klem!).</li>
  <li><strong>Cilinderpallets:</strong> check altijd de <strong>borging van de dwarsbalk</strong> voordat je hem losmaakt. Zet pallets nooit schuin op een helling.</li>
  <li><strong>Gevallen cilinder oprapen:</strong> check eerst op lekkage/schade → pak met 2 handen de kap/schouder (nooit de kraan!) → til vanuit je knieën.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">SOL Arbo-norm voor 50-liter cilinders</div>
  • <strong>Vullen:</strong> max. <strong>16× 50L cilinders per persoon per shift</strong> handmatig rollen. Verdeel het werk!<br/>
  • <strong>Sorteren op platform:</strong> max. <strong>2 uur per dienst</strong>, en al <strong>na 1 uur afwisselen</strong>!
</div>$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Veilig rollen & tillen$soltb$, $soltb$[{"text":"Ik draag veiligheidsschoenen en anti-impact handschoenen"},{"text":"Ik rol 1 cilinder tegelijk met 1 hand op de kap en 1 op de body (nooit aan de kraan)"},{"text":"Ik check de pallet-dwarsbalk en vang een vallende cilinder NOOIT op"},{"text":"Ik houd me aan max. 16× 50L rollen per shift en wissel na 1 uur sorteren af"}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Tillen en Rollen$soltb$, $soltb$[{"question":"Een zware cilinder valt om. Wat doe je?","options":["Snel opvangen met 2 armen","Tegenhouden met je voet","NOOIT opvangen — laten vallen en meteen opzij stappen","Aan de kraan terugtrekken"],"correct":2,"explanation":"Een cilinder kan tegen een stootje — jouw rug, handen en voeten niet."},{"question":"Hoeveel 50L cilinders mag één operator per shift maximaal handmatig rollen bij het vullen?","options":["Max. 16 per persoon per shift","Max. 60","Onbeperkt","Max. 50"],"correct":0,"explanation":"Vraag op tijd hulp van een collega of wissel af om rugklachten te voorkomen."},{"question":"Hoe lang mag je achter elkaar 50L cilinders sorteren op het platform?","options":["De hele dag","Na 1 uur afwisselen (max. 2 uur per dienst)","4 uur achter elkaar"],"correct":1,"explanation":"Afwisselen voorkomt overbelasting van rug en schouders."},{"question":"Waarom mag je een cilinder nooit liggend rollen of aan de kraan pakken?","options":["De vloer wordt vies","De kraan kan afbreken/opengaan en de sticker gaat stuk","Is alleen voor lege cilinders verboden"],"correct":1,"explanation":"Een beschadigde kraan onder 200+ bar kan levensgevaarlijk worden."}]$soltb$, 6);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoe verdelen we vandaag de 50L cilinders zodat niemand boven de 16 per persoon uitkomt?</li>
    <li>Wisselen we bij het sorteren op het platform echt af na 1 uur?</li>
    <li>Waar liggen de anti-impact handschoenen als iemands paar stuk is?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Kijk even mee bij het inrollen: gebruikt iedereen de kap + body (en niemand de afsluiter)?</p>
</div>$soltb$, 7);

  -- 19. Veilig Werken met de Elektrische Pompwagen
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veilig Werken met de Elektrische Pompwagen$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Werken met de Elektrische Pompwagen$soltb$,
      $soltb$Snel controleren vóór gebruik, veilig naast de truck lopen en nooit draaien op de laadklep van een vrachtwagen.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/covers/tb-19-v2.jpg$soltb$,
      $soltb$/toolbox-images/covers/tb-19-v2.jpg$soltb$,
      'published',
      now(),
      19,
      8,
      false,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Snel controleren vóór gebruik, veilig naast de truck lopen en nooit draaien op de laadklep van een vrachtwagen.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/covers/tb-19-v2.jpg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/covers/tb-19-v2.jpg$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Bovenaanzicht: veilige loopzone & draaien in de vrachtwagen$soltb$, $soltb$/toolbox-images/diagrams/pompwagen-veilige-zones.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Waarschuwing: daarom loop je NOOIT voor of achter het wiel!$soltb$, $soltb$/toolbox-images/real/pompwagen-voet-gevaar.png$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Vóór, tijdens en na het rijden$soltb$, $soltb$<p>Een elektrische pompwagen is zwaar. De meeste ongelukken zijn <strong>beknelde enkels, voeten of valpartijen van de laadklep</strong>.</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>1. Controle vóór je start</h4>
    <ul>
      <li>Zit er genoeg <strong>batterij</strong> in?</li>
      <li>Geen schade, scheve vorken of kapotte wielen?</li>
      <li>Haal zelf plastic, folie en touwtjes uit de vorkwielen.</li>
      <li>Iets kapot? Meteen melden bij de <strong>shift leader</strong>!</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Tijdens &amp; na het rijden</h4>
    <ul>
      <li><strong>Loop NAAST de pompwagen</strong> — nooit ervoor of erachter!</li>
      <li>Pas op voor putten, kuilen en scherpe bochten.</li>
      <li>Parkeer op een veilige plek: <strong>houd looppaden en nooduitgangen vrij</strong>.</li>
    </ul>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Laadklep-regel!</div>
  Blijf weg van de rand. <strong>Draai NOOIT op de laadklep zelf</strong> — draai altijd veilig <strong>ín de vrachtwagen!</strong>
</div>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Elektrische Pompwagen$soltb$, $soltb$[{"text":"Batterij en wielen gecheckt; plastic/touw uit de vorkwielen gehaald"},{"text":"Ik loop tijdens het rijden naast de pompwagen"},{"text":"Ik draai nooit op de laadklep, alleen binnen in de vrachtwagen"},{"text":"Ik parkeer buiten looppaden en vluchtwegen"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Elektrische Pompwagen$soltb$, $soltb$[{"question":"Waar loop je als je met de elektrische pompwagen rijdt?","options":["Recht ervoor uit","Naast de pompwagen","Bovenop de vorken","Recht achter de lading"],"correct":1,"explanation":"Naast de truck bescherm je je voeten en enkels tegen beknelling en aanrijden."},{"question":"Waar mag je draaien bij het laden of lossen van een vrachtwagen?","options":["Snel op de laadklep","Alleen binnen in de vrachtwagen","Op de rand van de laadklep"],"correct":1,"explanation":"Op een laadklep is de ruimte klein — één misstap geeft kans op kantelen of vallen."},{"question":"Er zit dikke wikkelfolie om de vorkwielen gedraaid. Wat doe je?","options":["Doorrijden, slijt wel weg","Eerst stoppen en de folie weghalen vóór je verder rijdt"],"correct":1,"explanation":"Folie blokkeert wielen waardoor de truck scheef trekt of plots blokkeert."},{"question":"Waar mag je de pompwagen in je pauze NIET laten staan?","options":["In het laadparkeer-vak","Voor een nooduitgang of midden op het looppad"],"correct":1,"explanation":"Nooduitgangen en looppaden moeten altijd 100% vrij blijven."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Zijn er drempels, kuilen of krappe hoeken waar de pompwagen moeilijk overheen gaat?</li>
    <li>Zet iedereen de truck netjes aan de lader én buiten de looppaden?</li>
    <li>Is er al eens een bijna-botsing met de laadklep geweest?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Kijk even naar de wielen en vorken van de pompwagen die nu in de hal staat.</p>
</div>$soltb$, 6);

  -- 20. Veilig Gebruik van Warmtepistolen (SF.018.a)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veilig Gebruik van Warmtepistolen (SF.018.a)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Gebruik van Warmtepistolen (SF.018.a)$soltb$,
      $soltb$Veilig krimpen van sleeves en seals: max. 2000 W, verboden in ATEX, afkoelen in de vaste houder en het rode puntje (scheurstrip) BOVEN.$soltb$,
      $soltb$Arbeidsmiddelen & Arbo$soltb$,
      $soltb$/toolbox-images/diagrams/cover-tb-20.svg$soltb$,
      $soltb$/toolbox-images/diagrams/cover-tb-20.svg$soltb$,
      'published',
      now(),
      20,
      9,
      true,
      12
    ) RETURNING id INTO v_tb_id;
  ELSE
    UPDATE public.toolboxes
    SET description = $soltb$Veilig krimpen van sleeves en seals: max. 2000 W, verboden in ATEX, afkoelen in de vaste houder en het rode puntje (scheurstrip) BOVEN.$soltb$,
        category = $soltb$Arbeidsmiddelen & Arbo$soltb$,
        cover_image_url = $soltb$/toolbox-images/diagrams/cover-tb-20.svg$soltb$,
        thumbnail_url = $soltb$/toolbox-images/diagrams/cover-tb-20.svg$soltb$,
        status = 'published',
        published_at = COALESCE(published_at, now()),
        sort_order = 20,
        estimated_duration_minutes = 9,
        is_mandatory = true,
        validity_months = 12,
        updated_at = now()
    WHERE id = v_tb_id;
    DELETE FROM public.toolbox_sections WHERE toolbox_id = v_tb_id;
  END IF;
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Krimpfolie (rode strip BOVEN!) + ATEX-verbod & afkoelen$soltb$, $soltb$/toolbox-images/diagrams/warmtepistool-krimpfolie.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Gevaren & verboden (SF.018.a)$soltb$, $soltb$<p>Een warmtepistool (heteluchtföhn) wordt gloeiend heet. Gevaren: <strong>brandwonden, brand in papier/labels, stroomschok, struikelen en explosie!</strong></p>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">STRIKT VERBODEN</div>
  • <strong>VERBODEN in het ATEX-gebied (formeerhok)!</strong><br/>
  • Niet gebruiken met een kapotte knop, losse adapters of zelf gewisselde stekker.<br/>
  • Nooit richten op jezelf of een collega en nooit heet ergens tegenaan leggen.<br/>
  • Nooit dragen, ophangen of losrekken aan het snoer!
</div>
<ul>
  <li><strong>Na gebruik:</strong> zet hem in de <strong>vaste houder</strong> (of stevig met de <strong>kop omhoog</strong>). Berg hem pas op als hij <strong>helemaal koud</strong> is.</li>
  <li><strong>Keuring &amp; vermogen:</strong> max. <strong>2000 W</strong> en een geldige <strong>jaarlijkse keuring</strong>. Leg het snoer weg waar niemand struikelt, en haal losse papieren weg.</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Krimpfolie op de afsluiter</div>
  Zet het <strong>rode puntje (scheurstrip) BOVEN</strong>. <strong>Krimp NIET recht op de scheurstrip</strong>, anders krijgt de klant het seal niet open!
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Werken met het warmtepistool$soltb$, $soltb$[{"text":"Ik sta NIET in het ATEX-gebied (formeerhok) en er ligt geen los papier vlakbij"},{"text":"Knop, snoer, stekker en jaarlijkse sticker (max. 2000 W) zijn in orde"},{"text":"Het rode puntje (scheurstrip) zit BOVEN en ik krimp niet op de strip zelf"},{"text":"Na gebruik zet ik hem in de houder met kop omhoog en wacht ik tot hij koud is"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Warmtepistolen (SF.018.a)$soltb$, $soltb$[{"question":"Waar mag een warmtepistool NOOIT gebruikt worden?","options":["Bij medische zuurstof na het vullen","In het ATEX-gebied (formeerhok) of naast brandbaar spul","Op een werkbank met houder","In Tilburg"],"correct":1,"explanation":"Een heet warmtepistool is een directe ontstekingsbron en kan een explosie veroorzaken."},{"question":"Hoe plaats je de krimpfolie op een cilinderafsluiter?","options":["Rode strip naar beneden","Rode puntje (scheurstrip) BOVEN en niet recht op de strip krimpen","Met een gasbrander","Scheef eroverheen"],"correct":1,"explanation":"Zo kan de klant of verpleegkundige het seal snel en zonder mesje openen."},{"question":"Hoe zet je het pistool direct na gebruik neer?","options":["Warm in een gesloten la","Aan het snoer ophangen","In de houder / met kop omhoog; eerst laten afkoelen","Op een stapel bijsluiters"],"correct":2,"explanation":"Een warme kop op papier of hout veroorzaakt binnen seconden brand."},{"question":"Wat is het maximale toegestane vermogen van een warmtepistool bij SOL?","options":["Max. 500 W","Max. 2000 W (en jaarlijks gekeurd)","Maakt niet uit"],"correct":1,"explanation":"Hogere vermogens geven extra brand- en oververhittingsrisico (NR.016.DITP)."}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Staat het warmtepistool nu netjes in de vaste houder — of ligt het ergens los?</li>
    <li>Is de jaarlijkse keuringssticker van het pistool nog leesbaar en geldig?</li>
    <li>Zien we nog wel eens krimpseals waarbij de rode strip vastgesmolten zit?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check samen 1 warmtepistool (sticker + snoer + knop + houder) en 1 gekrompen seal.</p>
</div>$soltb$, 5);

  -- 21. Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Inspectie en Veilig Gebruik van Spanbanden (EN 12195-2)$soltb$,
      $soltb$Altijd het blauwe label checken vóór gebruik, wanneer je een spanband meteen afkeurt en vastzetten om de body (nooit over afsluiters).$soltb$,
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
    SET description = $soltb$Altijd het blauwe label checken vóór gebruik, wanneer je een spanband meteen afkeurt en vastzetten om de body (nooit over afsluiters).$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Blauw EN 12195-2 label + afkeurpunten & cilinders vastzetten$soltb$, $soltb$/toolbox-images/diagrams/spanband-blauw-label.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Labelcheck & wanneer direct afkeuren$soltb$, $soltb$<p>Een spanband heeft geen vaste einddatum. Hij mag blijven werken <strong>als hij EN 12195-2 heeft én jij hem vóór elk gebruik goedkeurt</strong>.</p>
<div class="sol-grid-2">
  <div class="sol-card">
    <h4>Het blauwe label (moet eraan zitten!)</h4>
    <ul>
      <li>Moet <strong>heel en goed leesbaar</strong> zijn.</li>
      <li>Vermeldt <strong>EN 12195-2</strong> en <strong>LC</strong> (sterkte).</li>
      <li><strong>Geen STF-waarde?</strong> Niet gebruiken om over een lading neer te sjorren!</li>
      <li><strong>“Niet voor hijsen”</strong> — gebruik hem NOOIT als hijsband!</li>
    </ul>
  </div>
  <div class="sol-card sol-dont">
    <h4>Meteen afkeuren bij:</h4>
    <ul>
      <li>Blauw label weg of onleesbaar.</li>
      <li>Snee, rafel, erge slijtage of losse stiksels.</li>
      <li>Kromme, verroeste of haperende ratel/haak.</li>
      <li>Schade door hitte, vuur of chemicaliën.</li>
    </ul>
  </div>
</div>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">Gascilinders vastzetten</div>
  De band loopt altijd strak om de <strong>cilinderbody</strong>. Hij mag <strong>de afsluiters of kranen NOOIT raken!</strong>
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>LC (Lashing Capacity):</strong> Hoeveel kracht de band veilig houdt bij rechtstreeks vastzetten.</li>
    <li><strong>STF:</strong> De spankracht die de ratel geeft om een lading stevig naar beneden te drukken (neersjorren).</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Spanband vóór gebruik$soltb$, $soltb$[{"text":"Het blauwe EN 12195-2 label zit eraan en is leesbaar"},{"text":"Geen snedes, rafels, losse stiksels of chemische schade"},{"text":"Ratel en haken zijn heel, recht en werken soepel"},{"text":"De band zit om de cilinderbody en raakt nergens een kraan of scherpe rand"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Spanbanden$soltb$, $soltb$[{"question":"Het blauwe label ontbreekt, maar de band ziet er nieuw uit. Mag hij gebruikt worden?","options":["Ja, zolang de ratel werkt","Nee, meteen afkeuren — zonder label weet je de sterkte niet","Alleen voor lege cilinders"],"correct":1,"explanation":"Volgens EN 12195-2 is een onleesbaar of ontbrekend label directe afkeur."},{"question":"Hoe zet je gascilinders vast met een spanband?","options":["Over de afsluiters heen","Strak om de cilinderbody, NOOIT over kranen/afsluiters","Met een knoop in de band"],"correct":1,"explanation":"Een band over kranen kan afsluiters openen of beschadigen tijdens transport."},{"question":"Mag je een spanband gebruiken om een zwaar rek mee op te hijsen?","options":["Ja, hij is heel sterk","Nee, NOOIT — daar staat “Niet voor hijsen / Not for lifting” op"],"correct":1,"explanation":"Voor hijsen mag je alleen gekeurde hijsbanden gebruiken."},{"question":"Wat doe je met een spanband die een diepe snee of rafels heeft?","options":["Aftapen en doorwerken","Meteen afkeuren / weggooien en een nieuwe pakken"],"correct":1,"explanation":"Een ingesneden spanband kan tijdens remmen in één keer doorscheuren."}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoeveel spanbanden gebruiken we op het platform zonder leesbaar blauw label?</li>
    <li>Waar gooi je een afgekeurde spanband weg zodat niemand hem weer pakt (doorknippen!)?</li>
    <li>Zijn er scherpe randen bij pallets waar banden kunnen doorsnijden?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check 2 spanbanden die nu op de werkvloer liggen: label leesbaar, geen snedes, ratel soepel?</p>
</div>$soltb$, 5);

  -- 22. Elektrisch Handgereedschap — NEN 3140 (20.006)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Elektrisch Handgereedschap — NEN 3140 (20.006)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Elektrisch Handgereedschap — NEN 3140 (20.006)$soltb$,
      $soltb$De 6 controles vóór gebruik: dubbele isolatie, 30 mA aardlek, jaarlijkse sticker, snoer max. 2 m, 230 V verbod in besloten ruimtes en dodemansknop.$soltb$,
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
    SET description = $soltb$De 6 controles vóór gebruik: dubbele isolatie, 30 mA aardlek, jaarlijkse sticker, snoer max. 2 m, 230 V verbod in besloten ruimtes en dodemansknop.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$6 snelle controles (NEN 3140) vóór je de stekker erin steekt$soltb$, $soltb$/toolbox-images/diagrams/elektrisch-gereedschap-check.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Eisen & controles vóór elk gebruik (NEN 3140)$soltb$, $soltb$<ul>
  <li>Alleen <strong>dubbel geïsoleerd</strong> gereedschap gebruiken (teken: dubbel vierkantje), met <strong>30 mA aardlekschakelaar</strong> en geldige <strong>jaarlijkse keuring</strong>.</li>
  <li><strong>Snoer (max. 2 meter volgens 20.006) &amp; stekker:</strong> heel en aangegoten! Kapot snoer? <strong>NOOIT met tape repareren</strong> — apart leggen voor herstel! <em>(Nieuw toestel met langer vast fabriekssnoer? Even navragen bij de TD.)</em></li>
  <li><strong>Schakelaar:</strong> werkt soepel en vonkt niet.</li>
  <li><strong>Slijpmachine:</strong> moet een <strong>dodemansknop</strong> hebben (stopt zodra je loslaat). Boven <strong>2000 W</strong> ook een inschakelbeveiliging.</li>
</ul>
<div class="sol-callout sol-callout-coral">
  <div class="sol-callout-title">NOOIT doen met elektrisch gereedschap!</div>
  • <strong>Geen 230 V (vroeger 220 V) in besloten ruimtes!</strong><br/>
  • In een <strong>ATEX-zone</strong> (formeerhok): alleen gecertificeerd EX-gereedschap.<br/>
  • Niet op een natte vloer; geen losse kleding of sieraden bij draaiende delen.<br/>
  • Boorkopsleutel eruit, werkstuk vastzetten, en <strong>altijd de stekker eruit</strong> bij wisselen van boor of slijpschijf!
</div>
<div class="sol-glossary">
  <div class="sol-glossary-title">Wat betekent dit? (Uitleg moeilijke woorden)</div>
  <ul>
    <li><strong>Dodemansknop:</strong> Een knop die meteen uitvalt als je hem loslaat — zodat een slijper niet doordraait op de grond.</li>
    <li><strong>Aardlekschakelaar 30 mA:</strong> Schakelt de stroom in milliseconden uit als er stroom via jou wegloopt.</li>
  </ul>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Elektrisch Handgereedschap$soltb$, $soltb$[{"text":"Jaarlijkse NEN 3140 sticker is geldig; snoer en stekker zijn heel"},{"text":"Geen sieraden/losse kleding en juiste PBM’s (bril + oorkappen) aan"},{"text":"Werkstuk zit klem en losse sleutels zijn eraf vóór aanzetten"},{"text":"Stekker gaat eruit bij wisselen van schijf/boor; ik draag hem niet aan het snoer"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Elektrisch Handgereedschap (20.006)$soltb$, $soltb$[{"question":"Het snoer van een boormachine is beschadigd. Wat doe je?","options":["Goed aftapen met isolatietape","Niet gebruiken, apart leggen en snoer laten vervangen","Alleen op droge vloer gebruiken"],"correct":1,"explanation":"Tape laat los en beschermt niet tegen vocht of een dodelijke stroomschok."},{"question":"Mag je een 230 V (vroeger 220 V) machine meenemen in een besloten ruimte?","options":["Ja, met handschoenen","Nee, NOOIT 230 V gereedschap in een besloten ruimte!"],"correct":1,"explanation":"In een krappe metalen ruimte is de kans op een dodelijke schok veel groter."},{"question":"Welke veiligheid moet op elke elektrische handslijpmachine zitten?","options":["Een vastzetknop","Een dodemansknop (en > 2000 W ook inschakelbeveiliging)","Geen beschermkap"],"correct":1,"explanation":"Als hij uit je hand schiet, moet de slijpschijf meteen stoppen."},{"question":"Wat doe je altijd éérst voordat je een slijpschijf of boor wisselt?","options":["Alleen de knop even loslaten","Altijd de stekker uit het stopcontact trekken!"],"correct":1,"explanation":"Zo kan de machine nooit per ongeluk aanspringen in je handen."}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Zijn er machines in de werkplaats waarvan het snoer langer is dan 2 meter of de keuring bijna verloopt?</li>
    <li>Waar leggen we een afgekeurde machine zodat niemand hem pakt?</li>
    <li>Worden boorkopsleutels na gebruik meteen teruggehangen?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check 1 elektrische machine in de werkplaats: keuringssticker, snoer, stekker en beschermkap.</p>
</div>$soltb$, 5);

  -- 23. Veilig Werken met Handgereedschap (20.007)
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Veilig Werken met Handgereedschap (20.007)$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Veilig Werken met Handgereedschap (20.007)$soltb$,
      $soltb$Voorkom uitschieten en wegschietende bramen bij sleutels, inbussleutels, hamers, beitels, schroevendraaiers, tangen en zagen.$soltb$,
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
    SET description = $soltb$Voorkom uitschieten en wegschietende bramen bij sleutels, inbussleutels, hamers, beitels, schroevendraaiers, tangen en zagen.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Goed vs. Fout: sleutels, zagen & bramen (= projectielen!)$soltb$, $soltb$/toolbox-images/diagrams/handgereedschap-goed-fout.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Eisen per soort handgereedschap (20.007)$soltb$, $soltb$<p>Oog- en handletsels ontstaan meestal door <strong>verkeerd gebruik</strong> (zoals een schroevendraaier als beitel), <strong>bramen</strong> of een <strong>pijp op een sleutel</strong>.</p>
<div class="sol-table-wrap">
  <table>
    <thead>
      <tr>
        <th>Gereedschap</th>
        <th>Veilige regels</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>Ring- &amp; moersleutels</strong></td><td>Kies liefst een <strong>ringsleutel</strong>. Exacte maat (geen vulplaatjes!), geen bramen, en <strong>NOOIT een pijp op de steel!</strong></td></tr>
      <tr><td><strong>Inbussleutels</strong></td><td>Exacte maat, max. 30° verdraaid/verbogen. <strong>Nooit verlengen, nooit met hamer op slaan.</strong></td></tr>
      <tr><td><strong>Hamers &amp; beitels</strong></td><td>Stevige, gladde steel. <strong>Geen bramen</strong> op kop of beitel (metaalsplinters!). Handbescherming op beitel + <strong>altijd veiligheidsbril!</strong></td></tr>
      <tr><td><strong>Schroevendraaiers &amp; vijlen</strong></td><td>Juiste maat, vast handvat (los = afkeuren!). Nooit als beitel of koevoet gebruiken.</td></tr>
      <tr><td><strong>Tangen &amp; zagen</strong></td><td>Schoon en zonder bramen. Zaagblad scherp en met de <strong>tanden naar voren</strong> ingespannen.</td></tr>
    </tbody>
  </table>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Handgereedschap$soltb$, $soltb$[{"text":"Ik gebruik gereedschap alleen waar het voor gemaakt is (juiste maat)"},{"text":"Hamers, beitels en sleutels hebben geen bramen en zitten stevig vast"},{"text":"Ik zet NOOIT een pijp op een sleutel of inbussleutel"},{"text":"Bij slaan/beitelen draag ik altijd een veiligheidsbril en handschoenen"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Handgereedschap (20.007)$soltb$, $soltb$[{"question":"Welke sleutel kies je het liefst, en wat mag je nooit doen?","options":["Steeksleutel met een pijp erop","Ringsleutel (exacte maat), en de steel NOOIT verlengen met een pijp","Waterpomptang op hoge druk","Inbussleutel losslaan met een hamer"],"correct":1,"explanation":"Een ringsleutel pakt rondom vast en schiet minder snel door; verlengen kan de sleutel laten breken."},{"question":"Waarom zijn bramen op een hamer of beitel gevaarlijk?","options":["Het wordt zwaarder","Bij een klap schieten metaalsplinters weg in oog of hand (draag altijd bril!)","Je krijgt extra grip"],"correct":1,"explanation":"Losse metaalsplinters vliegen net zo hard als een kogel weg."},{"question":"Hoe moeten de tanden van een handzaagblad wijzen?","options":["Naar je toe","Naar voren (van je af)","Maakt niet uit"],"correct":1,"explanation":"Met de tanden naar voren zaag je tijdens de duwslag en loopt het blad niet vast."},{"question":"Het handvat van een vijl of schroevendraaier zit los. Wat doe je?","options":["Even met tape vastmaken","Direct afkeuren (niet gebruiken) — kan losschieten in je hand"],"correct":1,"explanation":"Een los heft kan ineens doorschieten waardoor je je pols of hand openhaalt."}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Ligt er nog gereedschap met bramen of losse stelen in onze gereedschapskist?</li>
    <li>Wat doen we als een bout zó vast zit dat we een pijp zouden willen pakken?</li>
    <li>Gebruikt iedereen altijd een veiligheidsbril bij hamer of beitel?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Open één gereedschapskist op de vloer en check samen hamers, beitels en sleutels.</p>
</div>$soltb$, 5);

  -- 24. Legionellapreventie op de Werkvloer
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Legionellapreventie op de Werkvloer$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Legionellapreventie op de Werkvloer$soltb$,
      $soltb$Watertemperatuur (20–50 °C groeizone!), gevaar van waternevel in slangen en nooddouches, klachten herkennen en FFP3-masker bij besmetting.$soltb$,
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
    SET description = $soltb$Watertemperatuur (20–50 °C groeizone!), gevaar van waternevel in slangen en nooddouches, klachten herkennen en FFP3-masker bij besmetting.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Thermometer: wanneer groeit de legionellabacterie?$soltb$, $soltb$/toolbox-images/diagrams/legionella-thermometer.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Hoe werkt Legionella & hoe voorkom je het?$soltb$, $soltb$<p><strong>Legionella</strong> is een bacterie die groeit in stilstaand of lauw water tussen <strong>20 °C en 50 °C</strong> (snelst bij <strong>37 °C</strong>), bijvoorbeeld in een <strong>waterslang in de zon, nooddouche, oogdouche, boiler of hogedrukspuit</strong>.</p>
<ul>
  <li><strong>Hoe word je ziek?</strong> Alleen door heel fijne <strong>waternevel (druppeltjes) in te ademen</strong>. Drinken geeft géén risico en je besmet elkaar niet.</li>
  <li><strong>Klachten (na 2–19 dagen):</strong> plotselinge hoofdpijn, spierpijn, hoge koorts (&gt; 39 °C), hoesten en benauwdheid (<em>veteranenziekte</em> — ga meteen naar de huisarts!).</li>
</ul>
<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Wat doen we om veilig te blijven?</div>
  • <strong>Temperatuur:</strong> koud water <strong>&lt; 20 °C</strong>, warm water <strong>&gt; 70 °C</strong>.<br/>
  • <strong>Spoelen:</strong> slangen en (nood)douches regelmatig doorspoelen <strong>zonder veel spatten/nevel</strong>.<br/>
  • <strong>Besmetting gevonden?</strong> Werk je aan dat systeem, draag dan altijd een <strong>FFP3-mondmasker!</strong>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Legionellapreventie$soltb$, $soltb$[{"text":"Ik laat geen volle waterslangen stil liggen in de warmte of zon"},{"text":"Bij spoelen van slangen en douches voorkom ik spatten en nevel"},{"text":"Bij een gevonden besmetting draag ik een FFP3-masker"}]$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Legionella$soltb$, $soltb$[{"question":"Bij welke watertemperatuur groeit legionella en hoe raak je besmet?","options":["Onder 10 °C door drinken","Tussen 20 en 50 °C (piek 37 °C) door waternevel inademen","Boven 80 °C via de huid","Van mens op mens"],"correct":1,"explanation":"Inademen van besmette druppeltjes (nevel) diep in de longen is de enige besmettingsroute."},{"question":"Welke temperaturen en masker (bij besmetting) horen bij ons beheersplan?","options":["Koud < 20 °C, warm > 70 °C en FFP3-masker bij besmetting","Alles op 37 °C en een FFP1-stofkapje","Alleen in de winter spoelen"],"correct":0,"explanation":"Onder 20 °C groeit hij nauwelijks, boven 70 °C gaat hij dood. FFP3 houdt de fijne nevel tegen."},{"question":"Waar kan op onze vloer makkelijk stilstaand lauw water blijven staan?","options":["In een lege gascilinder","In een waterslang die vol in de zon hangt of een ongebruikte nooddouche","In een plastic bak met schroeven"],"correct":1,"explanation":"Laat tuinslangen na gebruik altijd leeglopen en spoel douches volgens schema."},{"question":"Word je ziek van een glas kraanwater drinken als daar legionella in zit?","options":["Ja, altijd","Nee, alleen van heel fijne druppeltjes (nevel) inademen"],"correct":1,"explanation":"In je maag kan de bacterie geen kwaad; alleen in de longen wordt het gevaarlijk."}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hangen er vandaag waterslangen vol in de zon op het terrein?</li>
    <li>Wanneer zijn onze nooddouche en oogdouche voor het laatst doorgespoeld?</li>
    <li>Waar liggen de FFP3-maskers als ze nodig zijn?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check 1 waterslang buiten en kijk of deze netjes leeg en opgerold hangt.</p>
</div>$soltb$, 5);

  -- 25. Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat
  SELECT id INTO v_tb_id
  FROM public.toolboxes
  WHERE lower(trim(title)) = lower(trim($soltb$Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat$soltb$))
  LIMIT 1;

  IF v_tb_id IS NULL THEN
    INSERT INTO public.toolboxes (
      title, description, category, cover_image_url, thumbnail_url, status, published_at, sort_order,
      estimated_duration_minutes, is_mandatory, validity_months
    ) VALUES (
      $soltb$Psychosociale Arbeidsbelasting (PSA) & Veilig Werkklimaat$soltb$,
      $soltb$Samen werken met respect: geen pesten of ongewenst gedrag, op tijd praten bij te hoge werkdruk, en directe contactgegevens van vertrouwenspersonen.$soltb$,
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
    SET description = $soltb$Samen werken met respect: geen pesten of ongewenst gedrag, op tijd praten bij te hoge werkdruk, en directe contactgegevens van vertrouwenspersonen.$soltb$,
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
  VALUES (v_tb_id, $soltb$image$soltb$, $soltb$Wie kun je vertrouwelijk spreken of bellen?$soltb$, $soltb$/toolbox-images/diagrams/psa-wie-bel-ik.svg$soltb$, 1);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Wat is PSA? (In gewone taal)$soltb$, $soltb$<p>Veilig werken gaat niet alleen over machines, maar ook over <strong>hoe we met elkaar omgaan</strong>. <strong>PSA</strong> (<em>Psychosociale Arbeidsbelasting</em>) gaat over twee dingen:</p>
<div class="sol-grid-2">
  <div class="sol-card sol-dont">
    <h4>1. Ongewenst gedrag (Nultolerantie!)</h4>
    <ul>
      <li><strong>Pesten:</strong> buitensluiten of uitlachen (ook “als grapje”).</li>
      <li><strong>Intimidatie:</strong> schelden, schreeuwen of dreigen.</li>
      <li><strong>Discriminatie:</strong> om afkomst, leeftijd, geslacht of wie je liefhebt.</li>
      <li><strong>Agressie:</strong> duwen, slaan of schoppen.</li>
      <li><strong>Seksuele intimidatie:</strong> vervelende opmerkingen of aanrakingen (ook strafbaar!).</li>
    </ul>
  </div>
  <div class="sol-card">
    <h4>2. Te hoge werkdruk</h4>
    <ul>
      <li>Zeg het <strong>op tijd</strong> tegen je leidinggevende of HR als het te veel is.</li>
      <li><strong>Druktepiek:</strong> we verdelen taken tijdelijk over meerdere collega’s.</li>
      <li><strong>Blijvend te druk:</strong> we kijken opnieuw naar de taakverdeling.</li>
      <li><strong>Ziekte:</strong> belangrijke taken hebben een back-up.</li>
    </ul>
  </div>
</div>$soltb$, 2);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Waar kun je veilig en geheim terecht?$soltb$, $soltb$<div class="sol-callout sol-callout-blue">
  <div class="sol-callout-title">Vertrouwenspersonen bij SOL Nederland</div>
  • <strong>Intern:</strong> de <strong>HR Manager</strong> van SOL Nederland.<br/>
  • <strong>Extern (onafhankelijk):</strong> arbodienst, <strong>Laura Möhlman — tel. 030-2572914</strong> (spreek altijd een bericht in, dan belt zij terug). <em>Check bij twijfel ook het actuele contactblad in de kantine / personeelshandboek hfdst. 4.</em><br/>
  • <strong>Werkdruk:</strong> bespreek dit direct met je leidinggevende en/of HR.
</div>
<p>Bij ongewenst gedrag treedt SOL streng op: van een officiële waarschuwing tot ontslag (wet: goed werkgeverschap, BW art. 7:611). <em>“Als we respectvol met elkaar omgaan, komen we er samen altijd uit.”</em></p>$soltb$, 3);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$checklist$soltb$, $soltb$Checklist: Respectvol & gezond samenwerken$soltb$, $soltb$[{"text":"Ik behandel collega’s met respect en doe niet mee aan pesten (“grapjes” ten koste van iemand)"},{"text":"Als het te druk wordt, geef ik dat op tijd aan bij mijn leidinggevende of HR"},{"text":"Ik weet dat ik geheim terecht kan bij HR én extern op 030-2572914"}]$soltb$, 4);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$quiz$soltb$, $soltb$Kennistoets: Psychosociale Arbeidsbelasting (PSA)$soltb$, $soltb$[{"question":"Welke twee onderwerpen vallen onder PSA?","options":["Alleen tilgewichten en lawaai","Ongewenst gedrag en te hoge werkdruk","Alleen vakantiedagen"],"correct":1,"explanation":"PSA gaat over sociale veiligheid op de werkvloer: hoe we met elkaar omgaan en of het werk te doen is."},{"question":"Wie kun je vertrouwelijk bellen over pesten of ongewenst gedrag?","options":["Alleen een klant","Intern: HR Manager · Extern: arbodienst Laura Möhlman (030-2572914)","Niemand"],"correct":1,"explanation":"Je kiest zelf of je eerst intern of liever onafhankelijk extern praat."},{"question":"Een collega maakt telkens “grapjes” waar iemand duidelijk last van heeft. Wat is dat?","options":["Gewoon gezellig","Pesten / grensoverschrijdend gedrag — bij SOL niet toegestaan"],"correct":1,"explanation":"De ontvanger bepaalt of een grap nog leuk is, niet degene die hem maakt."},{"question":"Wat doe je als je al weken het gevoel hebt dat de werkdruk te hoog is?","options":["Niets zeggen tot je uitvalt","Op tijd bespreken met je leidinggevende of HR zodat taken verdeeld worden"],"correct":1,"explanation":"Hoe eerder je het aangeeft, hoe sneller we samen taken kunnen schuiven."}]$soltb$, 5);
  INSERT INTO public.toolbox_sections (toolbox_id, section_type, title, content, sort_order)
  VALUES (v_tb_id, $soltb$text$soltb$, $soltb$Voor de supervisor (5 min nabespreking)$soltb$, $soltb$<div class="sol-supervisor">
  <span class="sol-supervisor-label">Voor de supervisor · 5 min nabespreking</span>
  <p><strong>Stel deze vragen aan het team:</strong></p>
  <ol>
    <li>Hoe merken we in ons team als het voor één collega net te druk wordt?</li>
    <li>Zijn de telefoonnummers van de vertrouwenspersonen makkelijk te vinden in de kantine?</li>
    <li>Wat spreken we af als iemand een “grapje” vervelend vindt?</li>
  </ol>
  <p style="margin-top:0.55rem;margin-bottom:0"><strong>Praktijkcheck op de vloer:</strong> Check of het actuele contactblad van de interne/externe vertrouwenspersoon zichtbaar in de kantine hangt.</p>
</div>$soltb$, 6);

END $outer$;

NOTIFY pgrst, 'reload schema';
