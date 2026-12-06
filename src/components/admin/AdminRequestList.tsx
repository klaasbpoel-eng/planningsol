import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format, differenceInDays, parseISO } from "date-fns";
import { nl } from "date-fns/locale";
import {
  Calendar,
  Check,
  X,
  Clock,
  User,
  Loader2,
  Plus,
  Edit,
  Trash2,
  MoreHorizontal,
  Search,
  Sun,
  Sunset,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useState, useEffect, useMemo } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { RequestFormDialog } from "./RequestFormDialog";
import { useCurrentPermissions } from "@/hooks/useUserPermissions";
import { getDayPartLabel } from "@/lib/calendar-utils";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import type { Database } from "@/integrations/supabase/types";

type TimeOffRequest = Database["public"]["Tables"]["time_off_requests"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type RequestStatus = Database["public"]["Enums"]["request_status"];
type TimeOffTypeRecord = Database["public"]["Tables"]["time_off_types"]["Row"];

interface RequestWithProfile extends TimeOffRequest {
  profiles?: Profile | null;
}

interface AdminRequestListProps {
  requests: RequestWithProfile[];
  onUpdate: () => void;
}

export function AdminRequestList({ requests, onUpdate }: AdminRequestListProps) {
  const { permissions, loading: permissionsLoading } = useCurrentPermissions();
  const canApprove = !permissionsLoading && permissions.canApproveRequests;
  const [updating, setUpdating] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<TimeOffTypeRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedRequest, setSelectedRequest] = useState<RequestWithProfile | null>(null);
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [requestToDelete, setRequestToDelete] = useState<RequestWithProfile | null>(null);
  const [deleteScope, setDeleteScope] = useState<"single" | "series">("single");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const fetchLookups = async () => {
      const [empRes, typesRes] = await Promise.all([
        supabase.from("profiles").select("*").order("full_name", { ascending: true }),
        supabase.from("time_off_types").select("*"),
      ]);
      setEmployees(empRes.data || []);
      setLeaveTypes(typesRes.data || []);
    };
    void fetchLookups();
  }, []);

  const leaveTypeById = useMemo(
    () => new Map(leaveTypes.map((lt) => [lt.id, lt])),
    [leaveTypes]
  );

  const handleStatusUpdate = async (id: string, status: RequestStatus) => {
    setUpdating(id);
    try {
      const { error } = await supabase
        .from("time_off_requests")
        .update({ status })
        .eq("id", id);

      if (error) throw error;
      toast.success(`Aanvraag ${status === "approved" ? "goedgekeurd" : "afgewezen"}`);
      onUpdate();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setUpdating(null);
    }
  };

  const handleCreateRequest = () => {
    setSelectedRequest(null);
    setFormMode("create");
    setFormDialogOpen(true);
  };

  const handleEditRequest = (request: RequestWithProfile) => {
    setSelectedRequest(request);
    setFormMode("edit");
    setFormDialogOpen(true);
  };

  const handleDeleteClick = (request: RequestWithProfile) => {
    setRequestToDelete(request);
    setDeleteScope("single");
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!requestToDelete) return;

    setDeleting(true);
    try {
      const seriesId = (requestToDelete as any).series_id as string | null;
      const table = supabase.from("time_off_requests") as any;
      const { error } =
        deleteScope === "series" && seriesId
          ? await table.delete().eq("series_id", seriesId)
          : await table.delete().eq("id", requestToDelete.id);
      if (error) throw error;
      toast.success(
        deleteScope === "series" && seriesId
          ? "Hele reeks verwijderd"
          : "Aanvraag verwijderd"
      );
      onUpdate();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
      setRequestToDelete(null);
    }
  };

  const getStatusStyles = (status: string) => {
    switch (status) {
      case "approved":
        return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";
      case "rejected":
        return "bg-destructive/10 text-destructive border-destructive/20";
      default:
        return "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "approved":
        return "Goedgekeurd";
      case "rejected":
        return "Afgewezen";
      default:
        return "In behandeling";
    }
  };

  const getFallbackTypeLabel = (type: string) => {
    switch (type) {
      case "vacation":
        return "Vakantie";
      case "sick":
        return "Ziekteverlof";
      case "personal":
        return "Persoonlijk";
      default:
        return "Overig";
    }
  };

  const resolveRequestType = (request: RequestWithProfile) => {
    const custom = request.type_id ? leaveTypeById.get(request.type_id) : undefined;
    if (custom) {
      return { label: custom.name, color: custom.color };
    }
    return { label: getFallbackTypeLabel(request.type), color: null };
  };

  const searchedRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter((r) => {
      const name = r.profiles?.full_name || "";
      const email = r.profiles?.email || "";
      const reason = r.reason || "";
      const typeName = resolveRequestType(r).label;
      return `${name} ${email} ${reason} ${typeName}`.toLowerCase().includes(q);
    });
  }, [requests, searchTerm, leaveTypeById]);

  const pendingRequests = searchedRequests.filter((r) => r.status === "pending");
  const processedRequests = searchedRequests.filter((r) => r.status !== "pending");

  const RequestActions = ({ request }: { request: RequestWithProfile }) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="bg-popover z-50">
        <DropdownMenuItem onClick={() => handleEditRequest(request)}>
          <Edit className="h-4 w-4 mr-2" />
          Bewerken
        </DropdownMenuItem>
        {canApprove && request.status !== "approved" && (
          <DropdownMenuItem onClick={() => handleStatusUpdate(request.id, "approved")}>
            <Check className="h-4 w-4 mr-2 text-emerald-600" />
            Als goedgekeurd markeren
          </DropdownMenuItem>
        )}
        {canApprove && request.status !== "rejected" && (
          <DropdownMenuItem onClick={() => handleStatusUpdate(request.id, "rejected")}>
            <X className="h-4 w-4 mr-2 text-destructive" />
            Als afgewezen markeren
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => handleDeleteClick(request)}
          className="text-destructive focus:text-destructive"
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Verwijderen
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderDateAndDuration = (request: RequestWithProfile) => {
    const start = parseISO(request.start_date);
    const end = parseISO(request.end_date);
    const rawDays = differenceInDays(end, start) + 1;
    const isHalfDay =
      request.day_part && request.day_part !== "full_day" && rawDays === 1;
    const daysLabel = isHalfDay
      ? "0,5 dag"
      : `${rawDays} dag${rawDays !== 1 ? "en" : ""}`;

    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
        <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
        <span className="font-medium">
          {format(start, "d MMM", { locale: nl })}
          {request.start_date !== request.end_date
            ? ` — ${format(end, "d MMM yyyy", { locale: nl })}`
            : ` ${format(start, "yyyy")}`}
        </span>
        <span className="text-muted-foreground">({daysLabel})</span>
        {request.day_part && request.day_part !== "full_day" && (
          <Badge variant="outline" className="text-xs font-normal gap-1">
            {request.day_part === "morning" ? (
              <Sun className="h-3 w-3 text-amber-500" />
            ) : (
              <Sunset className="h-3 w-3 text-orange-500" />
            )}
            {getDayPartLabel(request.day_part)}
          </Badge>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Search + Create Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Zoek op medewerker, type of toelichting..."
            className="pl-9"
          />
        </div>
        <Button onClick={handleCreateRequest} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          Aanvraag aanmaken
        </Button>
      </div>

      {/* Pending Requests */}
      <Card className="border border-border/80 border-t-[3px] border-t-[#F26B43]">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Clock className="h-5 w-5 text-[#F26B43]" />
            Wachtend op beoordeling
          </CardTitle>
          <CardDescription>
            {pendingRequests.length} aanvra{pendingRequests.length !== 1 ? "gen" : "ag"} in behandeling
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {pendingRequests.length === 0 ? (
            <p className="text-center text-muted-foreground py-8 text-sm">
              Geen openstaande verlofaanvragen om te beoordelen.
            </p>
          ) : (
            pendingRequests.map((request) => {
              const isUpdating = updating === request.id;
              const typeMeta = resolveRequestType(request);

              return (
                <div
                  key={request.id}
                  className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <User className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="font-semibold text-foreground">
                          {request.profiles?.full_name ||
                            request.profiles?.email ||
                            "Onbekende medewerker"}
                        </span>
                        <Badge variant="outline" className="font-medium gap-1.5 bg-background">
                          {typeMeta.color && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: typeMeta.color }}
                            />
                          )}
                          {typeMeta.label}
                        </Badge>
                      </div>

                      {renderDateAndDuration(request)}

                      {request.reason && (
                        <p className="text-sm text-muted-foreground bg-background/60 rounded-md px-3 py-1.5 border border-border/50">
                          {request.reason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {canApprove && (
                        <>
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => handleStatusUpdate(request.id, "approved")}
                            disabled={isUpdating}
                          >
                            {isUpdating ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <Check className="h-4 w-4 mr-1" />
                                Goedkeuren
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                            onClick={() => handleStatusUpdate(request.id, "rejected")}
                            disabled={isUpdating}
                          >
                            {isUpdating ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <X className="h-4 w-4 mr-1" />
                                Afwijzen
                              </>
                            )}
                          </Button>
                        </>
                      )}
                      <RequestActions request={request} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Processed Requests */}
      <Card className="border border-border/80 border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Calendar className="h-5 w-5 text-primary" />
            Verwerkte aanvragen
          </CardTitle>
          <CardDescription>
            {processedRequests.length} eerder beoordeelde aanvra{processedRequests.length !== 1 ? "gen" : "ag"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {processedRequests.length === 0 ? (
            <p className="text-center text-muted-foreground py-8 text-sm">
              Geen verwerkte aanvragen gevonden.
            </p>
          ) : (
            processedRequests.map((request) => {
              const typeMeta = resolveRequestType(request);

              return (
                <div
                  key={request.id}
                  className="p-3.5 rounded-xl bg-muted/35 border border-border/60 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <User className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="font-semibold text-sm text-foreground">
                          {request.profiles?.full_name ||
                            request.profiles?.email ||
                            "Onbekende medewerker"}
                        </span>
                        <Badge variant="outline" className="font-medium gap-1.5 bg-background text-xs">
                          {typeMeta.color && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: typeMeta.color }}
                            />
                          )}
                          {typeMeta.label}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn("font-medium text-xs", getStatusStyles(request.status))}
                        >
                          {getStatusLabel(request.status)}
                        </Badge>
                      </div>

                      {renderDateAndDuration(request)}

                      {request.reason && (
                        <p className="text-xs text-muted-foreground">{request.reason}</p>
                      )}
                    </div>

                    <RequestActions request={request} />
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Request Form Dialog */}
      <RequestFormDialog
        request={selectedRequest}
        employees={employees}
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}
        onUpdate={onUpdate}
        mode={formMode}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Verlofaanvraag verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je deze verlofaanvraag wilt verwijderen? Deze actie kan niet
              ongedaan worden gemaakt.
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
                  <RadioGroupItem value="single" id="del-single" />
                  <Label htmlFor="del-single" className="font-normal cursor-pointer">
                    Alleen deze dag / dit event
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="series" id="del-series" />
                  <Label htmlFor="del-series" className="font-normal cursor-pointer">
                    Gehele reeks verwijderen
                  </Label>
                </div>
              </RadioGroup>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
