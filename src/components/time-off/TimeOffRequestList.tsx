import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format, differenceInDays } from "date-fns";
import { Calendar, Clock, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { nl } from "date-fns/locale";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";
import { EmptyState } from "@/components/ui/empty-state";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type TimeOffRequest = Database["public"]["Tables"]["time_off_requests"]["Row"];

interface TimeOffRequestListProps {
  requests: TimeOffRequest[];
  onDelete: () => void;
}

export function TimeOffRequestList({ requests, onDelete }: TimeOffRequestListProps) {
  const [requestToDelete, setRequestToDelete] = useState<TimeOffRequest | null>(null);
  const [deleteScope, setDeleteScope] = useState<"single" | "series">("single");

  const handleDelete = async () => {
    if (!requestToDelete) return;
    try {
      const seriesId = (requestToDelete as any).series_id as string | null;
      if (deleteScope === "series" && seriesId) {
        const table = supabase.from("time_off_requests") as any;
        const { error } = await table.delete().eq("series_id", seriesId);
        if (error) throw error;
        toast.success("Hele reeks verwijderd");
      } else {
        await api.timeOffRequests.delete(requestToDelete.id);
        toast.success("Aanvraag verwijderd");
      }
      onDelete();
    } catch (error: any) {
      toast.error("Fout bij verwijderen: " + error.message);
    }
  };

  const getStatusStyles = (status: string) => {
    switch (status) {
      case "approved":
        return "bg-success/10 text-success border-success/20";
      case "rejected":
        return "bg-destructive/10 text-destructive border-destructive/20";
      default:
        return "bg-warning/10 text-warning border-warning/20";
    }
  };

  const getTypeStyles = (type: string) => {
    switch (type) {
      case "vacation":
        return "bg-primary/10 text-primary";
      case "sick":
        return "bg-destructive/10 text-destructive";
      case "personal":
        return "bg-sol-sky/15 text-primary";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case "vacation": return "Vakantie";
      case "sick": return "Ziekteverlof";
      case "personal": return "Persoonlijk";
      default: return "Overig";
    }
  };

  if (requests.length === 0) {
    return (
      <Card className="shadow-lg border-0">
        <CardContent className="pt-6 pb-6">
          <EmptyState
            variant="calendar"
            title="Nog geen verlofaanvragen"
            description="Gebruik het formulier hierboven om uw eerste aanvraag in te dienen."
            size="md"
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-lg border-0">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Clock className="h-5 w-5 text-primary" />
          Uw Aanvragen
        </CardTitle>
        <CardDescription>{requests.length} aanvra{requests.length !== 1 ? 'gen' : 'ag'} totaal</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {requests.map((request) => {
          const days = differenceInDays(new Date(request.end_date), new Date(request.start_date)) + 1;

          return (
            <div
              key={request.id}
              className="group relative p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={cn("font-medium", getTypeStyles(request.type))}>
                      {getTypeLabel(request.type)}
                    </Badge>
                    <Badge variant="outline" className={cn("capitalize", getStatusStyles(request.status))}>
                      {request.status}
                    </Badge>
                    {(request as any).series_id && (
                      <Badge variant="outline" className="bg-sol-sky/15 text-primary border-sol-sky/30">
                        Reeks
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-sm text-foreground">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">
                      {format(new Date(request.start_date), "MMM d")}
                      {request.start_date !== request.end_date &&
                        ` — ${format(new Date(request.end_date), "MMM d, yyyy")}`}
                      {request.start_date === request.end_date &&
                        `, ${format(new Date(request.start_date), "yyyy")}`}
                    </span>
                    <span className="text-muted-foreground">
                      ({days} dag{days !== 1 ? 'en' : ''})
                    </span>
                  </div>

                  {request.reason && (
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {request.reason}
                    </p>
                  )}
                </div>

                {request.status === "pending" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      setRequestToDelete(request);
                      setDeleteScope("single");
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>

      <AlertDialog open={!!requestToDelete} onOpenChange={(open) => !open && setRequestToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aanvraag verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet u zeker dat u deze verlofaanvraag wilt verwijderen? Dit kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(requestToDelete as any)?.series_id && (
            <div className="py-2">
              <Label className="text-sm font-medium">Wat wil je verwijderen?</Label>
              <RadioGroup
                value={deleteScope}
                onValueChange={(v) => setDeleteScope(v as "single" | "series")}
                className="mt-2 space-y-2"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="single" id="user-del-single" />
                  <Label htmlFor="user-del-single" className="font-normal cursor-pointer">
                    Alleen dit event
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="series" id="user-del-series" />
                  <Label htmlFor="user-del-series" className="font-normal cursor-pointer">
                    Hele reeks
                  </Label>
                </div>
              </RadioGroup>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                handleDelete();
                setRequestToDelete(null);
              }}
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
