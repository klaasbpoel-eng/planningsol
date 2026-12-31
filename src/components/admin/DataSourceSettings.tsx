import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { Database, Save, Cloud, AlertTriangle } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmAction } from "./ConfirmAction";

export const STORAGE_KEY_DATA_SOURCE = "antigravity_data_source_config";

export type PrimarySource = "cloud" | "external_supabase" | "mysql";

export interface DataSourceConfig {
    primarySource: PrimarySource;
    useMySQL: boolean;
    mysqlHost: string;
    mysqlPort: string;
    mysqlUser: string;
    mysqlPassword: string;
    mysqlDatabase: string;
    useExternalSupabase: boolean;
    externalSupabaseUrl: string;
    externalSupabaseAnonKey: string;
}

const rawDefaultPrimary = (import.meta.env.VITE_DEFAULT_PRIMARY_SOURCE as PrimarySource) || "cloud";

const DEFAULT_CONFIG: DataSourceConfig = {
    primarySource: rawDefaultPrimary === "mysql" ? "cloud" : rawDefaultPrimary,
    useMySQL: false,
    mysqlHost: "",
    mysqlPort: "3306",
    mysqlUser: "",
    mysqlPassword: "",
    mysqlDatabase: "",
    useExternalSupabase: false,
    externalSupabaseUrl: "",
    externalSupabaseAnonKey: "",
};

function sanitizeDataSourceConfig(parsed: Partial<DataSourceConfig>): DataSourceConfig {
    const merged: DataSourceConfig = {
        ...DEFAULT_CONFIG,
        ...parsed,
        // Direct MySQL bridge has been decommissioned; never persist DB passwords in localStorage
        primarySource: parsed.primarySource === "external_supabase" ? "external_supabase" : "cloud",
        useMySQL: false,
        mysqlHost: "",
        mysqlPort: "3306",
        mysqlUser: "",
        mysqlPassword: "",
        mysqlDatabase: "",
    };
    return merged;
}

export function DataSourceSettings() {
    const [config, setConfig] = useState<DataSourceConfig>(DEFAULT_CONFIG);
    const [testingSupabase, setTestingSupabase] = useState(false);

    useEffect(() => {
        const saved = localStorage.getItem(STORAGE_KEY_DATA_SOURCE);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                const sanitized = sanitizeDataSourceConfig(parsed);
                setConfig(sanitized);
                if (parsed.mysqlPassword || parsed.useMySQL || parsed.primarySource === "mysql") {
                    localStorage.setItem(STORAGE_KEY_DATA_SOURCE, JSON.stringify(sanitized));
                }
            } catch (e) {
                console.error("Failed to parse data source config", e);
            }
        }
    }, []);

    const handleChange = (key: keyof DataSourceConfig, value: string | boolean) => {
        setConfig(prev => ({ ...prev, [key]: value }));
    };

    const handleSave = () => {
        const sanitized = sanitizeDataSourceConfig(config);
        localStorage.setItem(STORAGE_KEY_DATA_SOURCE, JSON.stringify(sanitized));
        toast.success("Instellingen opgeslagen");
        setTimeout(() => window.location.reload(), 1000);
    };

    const handleTestExternalSupabase = async () => {
        setTestingSupabase(true);
        try {
            if (!config.externalSupabaseUrl || !config.externalSupabaseAnonKey) {
                throw new Error("Vul URL en Anon Key in");
            }
            const extClient = createClient(config.externalSupabaseUrl, config.externalSupabaseAnonKey);
            const { error } = await extClient.from("customers").select("id").limit(1);
            if (error) throw error;
            toast.success("Externe Supabase verbinding succesvol!");
        } catch (err) {
            toast.error(`Verbinding mislukt: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            setTestingSupabase(false);
        }
    };

    const isExternalSupabaseConfigured = !!(config.externalSupabaseUrl && config.externalSupabaseAnonKey);
    const showPrimaryWarning =
        config.primarySource === "external_supabase" && !isExternalSupabaseConfigured;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Database className="h-5 w-5 text-primary" />
                    Databron
                </CardTitle>
                <CardDescription>
                    Kies uw primaire Supabase-databron (met Row Level Security) en configureer optionele synchronisatie.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                {/* Primary Source Selection */}
                <div className="space-y-3 border p-4 rounded-lg">
                    <Label className="text-base font-semibold">Primaire databron</Label>
                    <p className="text-xs text-muted-foreground">
                        Bepaalt welke Supabase-database wordt gebruikt voor alle lees-, schrijf- en verwijderoperaties.
                    </p>
                    <RadioGroup
                        value={config.primarySource}
                        onValueChange={(v) => handleChange("primarySource", v)}
                        className="grid gap-3 pt-1"
                    >
                        <div className="flex items-center space-x-3">
                            <RadioGroupItem value="cloud" id="primary-cloud" />
                            <Label htmlFor="primary-cloud" className="flex flex-col cursor-pointer">
                                <span className="font-medium">SOL Planning Cloud (standaard)</span>
                                <span className="text-xs text-muted-foreground">De primaire Supabase-database</span>
                            </Label>
                        </div>
                        <div className="flex items-center space-x-3">
                            <RadioGroupItem value="external_supabase" id="primary-ext-sb" />
                            <Label htmlFor="primary-ext-sb" className="flex flex-col cursor-pointer">
                                <span className="font-medium">Externe Supabase</span>
                                <span className="text-xs text-muted-foreground">Een extra geconfigureerde Supabase-instantie</span>
                            </Label>
                        </div>
                    </RadioGroup>

                    {showPrimaryWarning && (
                        <Alert variant="destructive" className="mt-3">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription>
                                Externe Supabase is geselecteerd als primaire bron, maar de URL en/of Publishable/Anon Key zijn niet ingevuld. Configureer deze hieronder.
                            </AlertDescription>
                        </Alert>
                    )}
                </div>

                {/* External Supabase Toggle */}
                <div className="flex items-center justify-between space-x-2 border p-4 rounded-lg">
                    <Label htmlFor="use-external-supabase" className="flex flex-col space-y-1">
                        <span>Externe Supabase Synchronisatie</span>
                        <span className="font-normal text-xs text-muted-foreground">
                            Synchroniseer data naar een externe Supabase instantie (naast de primaire bron).
                        </span>
                    </Label>
                    <Switch
                        id="use-external-supabase"
                        checked={config.useExternalSupabase}
                        onCheckedChange={(c) => handleChange("useExternalSupabase", c)}
                    />
                </div>

                {(config.useExternalSupabase || config.primarySource === "external_supabase") && (
                    <div className="space-y-4 border-t pt-4 animate-in fade-in slide-in-from-top-4">
                        <div className="space-y-2">
                            <Label>Supabase URL</Label>
                            <Input
                                value={config.externalSupabaseUrl}
                                onChange={e => handleChange("externalSupabaseUrl", e.target.value)}
                                placeholder="https://xxxxx.supabase.co"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Anon / Publishable Key</Label>
                            <Input
                                type="password"
                                value={config.externalSupabaseAnonKey}
                                onChange={e => handleChange("externalSupabaseAnonKey", e.target.value)}
                                placeholder="eyJhbGciOiJIUzI1NiIs..."
                            />
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <Button variant="outline" onClick={handleTestExternalSupabase} disabled={testingSupabase}>
                                <Cloud className={`mr-2 h-4 w-4 ${testingSupabase ? 'animate-spin' : ''}`} />
                                Test Verbinding
                            </Button>
                        </div>
                    </div>
                )}

                <div className="flex justify-end pt-4 border-t">
                    <ConfirmAction
                        title="Databron wijzigen?"
                        description="Alles in de app leest en schrijft daarna in de gekozen databron. Een verkeerde keuze laat schermen leeg of schrijft gegevens op de verkeerde plek. De pagina wordt opnieuw geladen."
                        confirmLabel="Opslaan en herladen"
                        onConfirm={handleSave}
                    >
                    <Button>
                        <Save className="mr-2 h-4 w-4" />
                        Opslaan en herladen
                    </Button>
                    </ConfirmAction>
                </div>
            </CardContent>
        </Card>
    );
}
