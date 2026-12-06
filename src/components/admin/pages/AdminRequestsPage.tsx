import { Card, CardContent } from "@/components/ui/card";
import { Users, Clock, CalendarCheck, XCircle } from "lucide-react";
import { AdminFilters, FilterState } from "@/components/admin/AdminFilters";
import { AdminRequestList } from "@/components/admin/AdminRequestList";
import type { Database } from "@/integrations/supabase/types";

type TimeOffRequest = Database["public"]["Tables"]["time_off_requests"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];

interface RequestWithProfile extends TimeOffRequest {
    profiles?: Profile | null;
}

interface AdminRequestsPageProps {
    requests: RequestWithProfile[];
    filters: FilterState;
    onFiltersChange: (filters: FilterState) => void;
    employees: Profile[];
    onUpdate: () => void;
}

export function AdminRequestsPage({
    requests,
    filters,
    onFiltersChange,
    employees,
    onUpdate
}: AdminRequestsPageProps) {

    const stats = {
        pending: requests.filter((r) => r.status === "pending").length,
        approved: requests.filter((r) => r.status === "approved").length,
        rejected: requests.filter((r) => r.status === "rejected").length,
        total: requests.length,
    };

    return (
        <div className="space-y-6 animate-fade-in">
            <div className="flex flex-col gap-1 pb-3 border-b border-primary/15 relative">
                <h2 className="text-2xl font-bold tracking-tight">Verlofaanvragen</h2>
                <p className="text-sm text-muted-foreground">
                    Beheer en beoordeel verlofaanvragen van medewerkers.
                </p>
                <div
                    className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]"
                    aria-hidden="true"
                />
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="bg-card border border-border/80 border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5] hover-lift">
                    <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between gap-3">
                        <div>
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Totaal</p>
                            <p className="text-2xl sm:text-3xl font-extrabold font-display tabular-nums tracking-tight mt-1">{stats.total}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#004B86]/10 dark:bg-[#62B5E5]/15">
                            <Users className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-card border border-border/80 border-t-[3px] border-t-[#F26B43] hover-lift">
                    <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between gap-3">
                        <div>
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">In behandeling</p>
                            <p className="text-2xl sm:text-3xl font-extrabold font-display tabular-nums tracking-tight mt-1">{stats.pending}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#F26B43]/10">
                            <Clock className="h-5 w-5 text-[#F26B43]" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-card border border-border/80 border-t-[3px] border-t-[#62B5E5] hover-lift">
                    <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between gap-3">
                        <div>
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Goedgekeurd</p>
                            <p className="text-2xl sm:text-3xl font-extrabold font-display tabular-nums tracking-tight mt-1">{stats.approved}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#62B5E5]/15">
                            <CalendarCheck className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-card border border-border/80 border-t-[3px] border-t-[#F26B43]/70 hover-lift">
                    <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between gap-3">
                        <div>
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Afgewezen</p>
                            <p className="text-2xl sm:text-3xl font-extrabold font-display tabular-nums tracking-tight mt-1">{stats.rejected}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#F26B43]/10">
                            <XCircle className="h-5 w-5 text-[#F26B43]" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Filters */}
            <AdminFilters
                employees={employees}
                filters={filters}
                onFiltersChange={onFiltersChange}
            />

            {/* Request List */}
            <AdminRequestList
                requests={requests}
                onUpdate={onUpdate}
            />
        </div>
    );
}
