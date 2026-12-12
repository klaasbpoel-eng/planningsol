import { Info } from "lucide-react";

export function ReportReadingGuide({ section }: { section: string }) {
  const context: Record<string, string> = {
    overzicht: "Overzicht: de gekozen periode en locatie gelden voor alle cijfers op deze pagina.",
    maandrapport: "Maandrapport: eigen maandkeuze; beide locaties staan naast elkaar.",
    jaarrapport: "Jaarrapport: eigen jaarkeuze; beide locaties staan naast elkaar.",
    jaarvergelijking: "Jaarvergelijking: eigen jaarkeuze. 'T/m vandaag' omvat de maanden t/m de huidige maand, niet exact t/m vandaag.",
    locaties: "Locaties: beide locaties, met een eigen jaarkeuze. 'T/m vandaag' vergelijkt in beide jaren t/m dezelfde kalenderdag.",
    producten: "Producten: elke grafiek heeft een eigen jaarkeuze; de productiekalender heeft een eigen maandkeuze.",
    klanten: "Klanten: de gekozen periode t.o.v. dezelfde kalenderperiode vorig jaar. Bij klantsegmentatie staat de vergelijkingsperiode in het overzicht.",
  };
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium flex items-start gap-2"><Info className="h-4 w-4 mt-0.5 shrink-0 text-primary" />{context[section]}</p>
      <div className="text-muted-foreground">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 leading-relaxed">
          <div><dt className="font-medium text-foreground">Cilinders en productieregels</dt><dd>Cilinders = som van Aantal in de productieregistratie. Een productieregel is geen unieke klantorder. Bundels blijven de geregistreerde aantallen, behalve waar omrekening expliciet vermeld is.</dd></div>
          <div><dt className="font-medium text-foreground">Verschil (%)</dt><dd>(Huidig − vorige periode) ÷ vorige periode × 100. Zonder vorige productie is procentuele groei niet te berekenen. Meer volume is niet automatisch meer efficiëntie of omzet.</dd></div>
          <div><dt className="font-medium text-foreground">Aandeel en procentpunt</dt><dd>Aandeel = deel van het volledige productietotaal. Procentpunt (pp) = verschil tussen twee aandelen, niet de procentuele volumegroei.</dd></div>
          <div><dt className="font-medium text-foreground">Droogijs en prognoses</dt><dd>Droogijs komt uit de orderplanning van Emmen; gepland volume is niet hetzelfde als geproduceerd volume. Een jaarprognose is een lineaire schatting, zonder seizoenseffecten.</dd></div>
        </dl>
      </div>
    </div>
  );
}