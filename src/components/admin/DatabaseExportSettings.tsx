import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Database, ShieldAlert } from "lucide-react";

interface DatabaseExportSettingsProps {
  selectedTables: string[];
}

export function DatabaseExportSettings({ selectedTables: _selectedTables }: DatabaseExportSettingsProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Database className="h-5 w-5 text-primary" />
          MySQL Export (Uitgeschakeld)
        </CardTitle>
        <CardDescription>
          De legacy MySQL-dump Edge Function is verwijderd om veiligheidsredenen.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Alert>
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription>
            Gebruik de beveiligde JSON/PostgreSQL back-upfunctie hierboven om tabellen te exporteren of te herstellen.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
}
