import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, Rocket, ExternalLink, Database } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { ConfirmAction } from "./ConfirmAction";

export function DeploymentControl() {
    const [isLoading, setIsLoading] = useState(false);
    const [selectedSource, setSelectedSource] = useState<string>("external_supabase");

    const handleDeploy = async () => {
        setIsLoading(true);
        try {
            const { error } = await supabase.functions.invoke('trigger-github-workflow', {
                body: {
                    primary_source: selectedSource
                }
            });

            if (error) {
                // Parse error body if possible
                let errorMessage = "Er is een fout opgetreden";
                try {
                    const body = JSON.parse(await error.context.json());
                    errorMessage = body.error || errorMessage;
                } catch (e) {
                    errorMessage = error.message;
                }
                throw new Error(errorMessage);
            }

            toast.success("Publiceren gestart. Volg de voortgang op GitHub.");
        } catch (error: any) {
                        toast.error(error.message || "Publiceren kon niet worden gestart. Probeer het opnieuw.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Rocket className="h-5 w-5" />
                    Publiceren
                </CardTitle>
                <CardDescription>
                    Bouw de app opnieuw en zet hem online. Dit duurt meestal 2 tot 3 minuten.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="border border-warning/40 bg-warning/10 text-foreground p-4 rounded-md text-sm">
                    <strong>Belangrijk:</strong> Dit triggert een nieuwe build van de <em>huidige code in GitHub</em>.
                    Zorg ervoor dat je alle lokale wijzigingen eerst hebt gesynchroniseerd ("Sync to GitHub").
                </div>

                <div className="space-y-2">
                    <Label>Database voor de nieuwe versie</Label>
                    <Select value={selectedSource} onValueChange={setSelectedSource}>
                        <SelectTrigger className="w-full md:w-[300px]">
                            <SelectValue placeholder="Kies database..." />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="cloud">
                                <span className="flex items-center gap-2">
                                    <Database className="h-4 w-4" />
                                    Lovable Cloud (Standaard)
                                </span>
                            </SelectItem>
                            <SelectItem value="external_supabase">
                                <span className="flex items-center gap-2">
                                    <Database className="h-4 w-4" />
                                    Externe database
                                </span>
                            </SelectItem>
                            <SelectItem value="mysql">
                                <span className="flex items-center gap-2">
                                    <Database className="h-4 w-4" />
                                    MySQL
                                </span>
                            </SelectItem>
                        </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                        De geselecteerde database wordt ingesteld als primaire databron voor de nieuwe deployment.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                    <ConfirmAction
                        title="Nieuwe versie publiceren?"
                        description="De app wordt opnieuw gebouwd en online gezet met de gekozen database. Dit duurt 2 tot 3 minuten; gebruikers kunnen kort een oude versie zien."
                        confirmLabel="Publiceren"
                        onConfirm={() => void handleDeploy()}
                    >
                    <Button disabled={isLoading}>
                        {isLoading ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                Bezig met starten...
                            </>
                        ) : (
                            "Publiceren starten"
                        )}
                    </Button>
                    </ConfirmAction>

                    <a
                        href="https://github.com/klaasbpoel-eng/planningsol/actions"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary hover:underline flex items-center gap-1"
                    >
                        Bekijk voortgang op GitHub <ExternalLink className="h-3 w-3" />
                    </a>
                </div>
            </CardContent>
        </Card>
    );
}
