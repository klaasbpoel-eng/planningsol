import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Check, X, Clock, UserCheck, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Profile {
  id: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  is_approved: boolean;
  approved_at: string | null;
  created_at: string;
  department: string | null;
  job_title: string | null;
}

type ActionType = "approve" | "reject" | null;

interface UserApprovalManagementProps {
  onChanged?: () => void;
}

export function UserApprovalManagement({ onChanged }: UserApprovalManagementProps) {
  const queryClient = useQueryClient();
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [actionType, setActionType] = useState<ActionType>(null);
  const [selectedRole, setSelectedRole] = useState<string>("user");

  const { data: pendingUsers, isLoading } = useQuery({
    queryKey: ["pending-users"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, user_id, full_name, email, is_approved, approved_at, created_at, department, job_title")
        .eq("is_approved", false)
        .not("user_id", "is", null)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data as Profile[];
    },
  });

  const approveMutation = useMutation({
    mutationFn: async ({ profileId, role }: { profileId: string; role: string }) => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Niet ingelogd");

      const { data: adminProfile } = await supabase
        .from("profiles")
        .select("id")
        .eq("user_id", user.id)
        .single();

      const { data: profileData } = await supabase
        .from("profiles")
        .select("user_id")
        .eq("id", profileId)
        .single();

      if (!profileData?.user_id) throw new Error("Gebruikers-ID niet gevonden");

      const { error: approveError } = await supabase
        .from("profiles")
        .update({
          is_approved: true,
          approved_at: new Date().toISOString(),
          approved_by: adminProfile?.id,
        })
        .eq("id", profileId);

      if (approveError) throw approveError;

      if (role !== "user") {
        const { data: existingRole } = await supabase
          .from("user_roles")
          .select("id")
          .eq("user_id", profileData.user_id)
          .maybeSingle();

        if (existingRole) {
          const { error: roleError } = await supabase
            .from("user_roles")
            .update({ role: role as any })
            .eq("user_id", profileData.user_id);
          if (roleError) throw roleError;
        } else {
          const { error: roleError } = await supabase
            .from("user_roles")
            .insert({ user_id: profileData.user_id, role: role as any });
          if (roleError) throw roleError;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pending-users"] });
      queryClient.invalidateQueries({ queryKey: ["all-users"] });
      queryClient.invalidateQueries({ queryKey: ["user-roles"] });
      toast.success("Registratie goedgekeurd en toegang geactiveerd");
      closeDialogs();
      onChanged?.();
    },
    onError: (error) => {
      toast.error("Fout bij goedkeuren: " + error.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (profileId: string) => {
      const { error } = await (supabase as any).rpc("delete_employee_and_auth_user", {
        p_profile_id: profileId,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pending-users"] });
      queryClient.invalidateQueries({ queryKey: ["all-users"] });
      queryClient.invalidateQueries({ queryKey: ["user-roles"] });
      toast.success("Registratie afgewezen en account verwijderd");
      closeDialogs();
      onChanged?.();
    },
    onError: (error) => {
      toast.error("Fout bij afwijzen: " + error.message);
    },
  });

  const closeDialogs = () => {
    setSelectedProfile(null);
    setActionType(null);
    setSelectedRole("user");
  };

  const handleApprove = () => {
    if (!selectedProfile) return;
    approveMutation.mutate({ profileId: selectedProfile.id, role: selectedRole });
  };

  const handleReject = () => {
    if (!selectedProfile) return;
    deleteMutation.mutate(selectedProfile.id);
  };

  if (isLoading) {
    return null;
  }

  if (!pendingUsers || pendingUsers.length === 0) {
    return (
      <div className="rounded-xl border border-border/70 bg-card px-4 py-3 flex items-center gap-3 text-sm">
        <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
          <UserCheck className="h-4 w-4" />
        </div>
        <span className="text-muted-foreground">
          Geen wachtende zelf-registraties — alle nieuwe aanmeldingen zijn verwerkt.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border border-[#F26B43]/35 border-t-[3px] border-t-[#F26B43]">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-5 w-5 text-[#F26B43]" />
            Wachtende zelf-registraties ({pendingUsers.length})
          </CardTitle>
          <CardDescription>
            Nieuwe accountaanvragen die wachten op beoordeling en roltoewijzing door een beheerder
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Naam</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Geregistreerd op</TableHead>
                  <TableHead className="text-right">Acties</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-semibold">
                      {user.full_name || "Onbekend"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{user.email}</TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {format(new Date(user.created_at), "d MMM yyyy HH:mm", { locale: nl })}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white"
                          onClick={() => {
                            setSelectedProfile(user);
                            setActionType("approve");
                            setSelectedRole("user");
                          }}
                        >
                          <Check className="h-4 w-4 mr-1" />
                          Goedkeuren
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                          onClick={() => {
                            setSelectedProfile(user);
                            setActionType("reject");
                          }}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Afwijzen
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={actionType === "approve" && !!selectedProfile} onOpenChange={closeDialogs}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registratie goedkeuren</DialogTitle>
            <DialogDescription>
              Kies de standaardrol voor{" "}
              <strong>{selectedProfile?.full_name || selectedProfile?.email}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <Label htmlFor="approve-role">Rol toewijzen</Label>
            <Select value={selectedRole} onValueChange={setSelectedRole}>
              <SelectTrigger id="approve-role" className="mt-2">
                <SelectValue placeholder="Selecteer een rol" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="user">Gebruiker</SelectItem>
                <SelectItem value="operator">Operator</SelectItem>
                <SelectItem value="supervisor">Supervisor</SelectItem>
                <SelectItem value="admin">Beheerder (Admin)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialogs}>
              Annuleren
            </Button>
            <Button onClick={handleApprove} disabled={approveMutation.isPending}>
              {approveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Goedkeuren
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={actionType === "reject" && !!selectedProfile} onOpenChange={closeDialogs}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Registratie afwijzen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je{" "}
              <strong>{selectedProfile?.full_name || selectedProfile?.email}</strong> wilt afwijzen?
              Zowel het profiel als het inlogaccount worden volledig verwijderd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleReject}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Afwijzen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
