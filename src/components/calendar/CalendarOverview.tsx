import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, ContextMenuSeparator, ContextMenuLabel } from "@/components/ui/context-menu";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronDown, Calendar as CalendarIcon, List, Grid3X3, LayoutGrid, Users, ClipboardList, Palmtree, GripVertical, Plus, Undo2, Snowflake, Cylinder, Ambulance, AlertTriangle, RefreshCw, Circle, PlayCircle, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, eachDayOfInterval, eachMonthOfInterval, addDays, addWeeks, addMonths, addYears, subDays, subWeeks, subMonths, subYears, isToday, isSameMonth, isSameDay, parseISO, isWithinInterval, getWeek, isWeekend, getDay, differenceInDays, isBefore, isAfter } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { CalendarItemDialog } from "./CalendarItemDialog";
import { DryIceOrderDialog } from "./DryIceOrderDialog";
import { GasCylinderOrderDialog } from "@/components/production/GasCylinderOrderDialog";
import { CreateGasCylinderOrderDialog } from "@/components/production/CreateGasCylinderOrderDialog";
import { CreateTaskDialog } from "./CreateTaskDialog";
import { CreateLeaveRequestDialog } from "./CreateLeaveRequestDialog";
import { CreateDryIceOrderCalendarDialog } from "./CreateDryIceOrderCalendarDialog";
import { CalendarItemPreview } from "./CalendarItemPreview";
import { CreateAmbulanceTripDialog } from "./CreateAmbulanceTripDialog";
import { AmbulanceTripDialog, type AmbulanceTripWithCustomers } from "./AmbulanceTripDialog";
import { DryIceOrderPreview } from "./DryIceOrderPreview";
import { useUserRole } from "@/hooks/useUserRole";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatTimeRange, getDayPartLabel, getDayPartIcon, hasTimeInfo } from "@/lib/calendar-utils";
import { Clock, Sun, Sunset } from "lucide-react";
import { CalendarSkeleton } from "@/components/ui/skeletons";
import { FadeIn } from "@/components/ui/fade-in";
type TimeOffRequest = Database["public"]["Tables"]["time_off_requests"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type TaskType = Database["public"]["Tables"]["task_types"]["Row"];
type TimeOffType = Database["public"]["Tables"]["time_off_types"]["Row"];
type DryIceOrder = Database["public"]["Tables"]["dry_ice_orders"]["Row"];
type DryIceProductType = Database["public"]["Tables"]["dry_ice_product_types"]["Row"];
type DryIcePackaging = Database["public"]["Tables"]["dry_ice_packaging"]["Row"];
type GasCylinderOrder = Database["public"]["Tables"]["gas_cylinder_orders"]["Row"];
type GasType = Database["public"]["Tables"]["gas_types"]["Row"];
type RequestWithProfile = TimeOffRequest & {
  profile?: Profile | null;
  leave_type?: TimeOffType | null;
};
type TaskWithProfile = Task & {
  profile?: Profile | null;
  task_type?: TaskType | null;
};
type DryIceOrderWithDetails = DryIceOrder & {
  product_type_info?: DryIceProductType | null;
  packaging_info?: DryIcePackaging | null;
};
type GasCylinderOrderWithDetails = GasCylinderOrder & {
  gas_type_info?: GasType | null;
};
type ViewType = "list" | "day" | "week" | "month" | "year";
type CalendarItem = {
  type: "timeoff";
  data: RequestWithProfile;
} | {
  type: "task";
  data: TaskWithProfile;
} | {
  type: "dryice";
  data: DryIceOrderWithDetails;
} | {
  type: "gascylinder";
  data: GasCylinderOrderWithDetails;
} | {
  type: "ambulance";
  data: AmbulanceTripWithCustomers;
};
import type { User } from "@supabase/supabase-js";

interface CalendarOverviewProps {
  currentUser?: User | null;
}

export function CalendarOverview({ currentUser }: CalendarOverviewProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewType, setViewType] = useState<ViewType>(() => {
    // Check for mobile on initial render to set correct default view
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return "day";
    }
    return "week";
  });
  const [requests, setRequests] = useState<RequestWithProfile[]>([]);
  const [tasks, setTasks] = useState<TaskWithProfile[]>([]);
  const [dryIceOrders, setDryIceOrders] = useState<DryIceOrderWithDetails[]>([]);
  const [gasCylinderOrders, setGasCylinderOrders] = useState<GasCylinderOrderWithDetails[]>([]);
  const [ambulanceTrips, setAmbulanceTrips] = useState<AmbulanceTripWithCustomers[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const isFetching = useRef(false);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedTaskCategory, setSelectedTaskCategory] = useState<string>("all");
  const [showTimeOff, setShowTimeOff] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showDryIce, setShowDryIce] = useState(true);
  const [showGasCylinders, setShowGasCylinders] = useState(true);
  const [showAmbulance, setShowAmbulance] = useState(true);
  const [draggedTask, setDraggedTask] = useState<TaskWithProfile | null>(null);
  const [dragOverDate, setDragOverDate] = useState<Date | null>(null);
  const [selectedItem, setSelectedItem] = useState<CalendarItem | null>(null);
  const [selectedDryIceOrder, setSelectedDryIceOrder] = useState<DryIceOrderWithDetails | null>(null);
  const [selectedGasCylinderOrder, setSelectedGasCylinderOrder] = useState<GasCylinderOrderWithDetails | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dryIceDialogOpen, setDryIceDialogOpen] = useState(false);
  const [gasCylinderDialogOpen, setGasCylinderDialogOpen] = useState(false);
  const [createTaskDialogOpen, setCreateTaskDialogOpen] = useState(false);
  const [createLeaveDialogOpen, setCreateLeaveDialogOpen] = useState(false);
  const [createDryIceDialogOpen, setCreateDryIceDialogOpen] = useState(false);
  const [createGasCylinderDialogOpen, setCreateGasCylinderDialogOpen] = useState(false);
  const [createAmbulanceDialogOpen, setCreateAmbulanceDialogOpen] = useState(false);
  const [selectedAmbulanceTrip, setSelectedAmbulanceTrip] = useState<AmbulanceTripWithCustomers | null>(null);
  const [ambulanceTripDialogOpen, setAmbulanceTripDialogOpen] = useState(false);
  const [createDate, setCreateDate] = useState<Date | undefined>();
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | undefined>();
  const [currentProfileId, setCurrentProfileId] = useState<string | undefined>();
  const [taskTypes, setTaskTypes] = useState<TaskType[]>([]);
  const [timeOffTypes, setTimeOffTypes] = useState<TimeOffType[]>([]);
  const [dryIceProductTypes, setDryIceProductTypes] = useState<DryIceProductType[]>([]);
  const [dryIcePackaging, setDryIcePackaging] = useState<DryIcePackaging[]>([]);
  const [gasTypes, setGasTypes] = useState<GasType[]>([]);
  const [lastAction, setLastAction] = useState<{
    type: "task_move";
    taskId: string;
    taskName: string;
    previousDate: string;
    newDate: string;
  } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  // Drag and drop state for dry ice
  const [draggedDryIceOrder, setDraggedDryIceOrder] = useState<DryIceOrderWithDetails | null>(null);
  const [moveSeriesDialogOpen, setMoveSeriesDialogOpen] = useState(false);
  const [moveSeriesTargetDate, setMoveSeriesTargetDate] = useState<Date | null>(null);
  const [draggedSeriesOrder, setDraggedSeriesOrder] = useState<DryIceOrderWithDetails | null>(null);

  const {
    isAdmin
  } = useUserRole(currentUserId);
  const isMobile = useIsMobile();

  // Force valid view on mobile
  useEffect(() => {
    if (isMobile && viewType !== "list" && viewType !== "day") {
      setViewType("day");
    }
  }, [isMobile, viewType]);
  const leaveTypes = [{
    value: "vacation",
    label: "Vakantie",
    color: "bg-primary"
  }, {
    value: "sick",
    label: "Ziekteverlof",
    color: "bg-destructive"
  }, {
    value: "personal",
    label: "Persoonlijk",
    color: "bg-accent"
  }, {
    value: "other",
    label: "Overig",
    color: "bg-muted"
  }];
  const statusTypes = [{
    value: "approved",
    label: "Goedgekeurd",
    color: "bg-success"
  }, {
    value: "pending",
    label: "In behandeling",
    color: "bg-warning"
  }];
  const taskStatusTypes = [{
    value: "pending",
    label: "Te doen",
    color: "bg-warning"
  }, {
    value: "in_progress",
    label: "Bezig",
    color: "bg-blue-500"
  }, {
    value: "completed",
    label: "Voltooid",
    color: "bg-success"
  }];
  const loadedYearRef = useRef<number | null>(null);

  useEffect(() => {
    const getUser = async () => {
      if (currentUser) {
        setCurrentUserId(currentUser.id);
      } else {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setCurrentUserId(session.user.id);
        }
      }
    };
    getUser();
  }, [currentUser]);

  useEffect(() => {
    const targetYear = currentDate.getFullYear();
    if (loadedYearRef.current !== targetYear) {
      loadedYearRef.current = targetYear;
      fetchData(false, targetYear);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, currentDate]);

  const fetchData = async (silent = false, targetYear = currentDate.getFullYear()) => {
    if (isFetching.current) return;
    isFetching.current = true;
    if (!silent) setLoading(true);
    try {
      setFetchError(null);
      let user = currentUser;
      if (!user) {
        const { data: { session } } = await supabase.auth.getSession();
        user = session?.user ?? null;
      }
      if (!user) return;
      const windowStart = `${targetYear - 1}-11-01`;
      const windowEnd = `${targetYear + 1}-02-28`;

      console.log("Fetching data for user:", user.id);

      // Helper for independent fetches
      const safeFetch = async <T,>(promise: Promise<T>, name: string): Promise<T | null> => {
        try {
          return await promise;
        } catch (error: any) {
          console.error(`Error fetching ${name}:`, error);
          setFetchError(prev => `${prev ? prev + '; ' : ''}${name}: ${error.message || "Unknown error"}`);
          return null;
        }
      };

      // Auto-repair check (optional, but let's make it manual first)
      const repairDB = async () => {
        try {
          if (confirm("Dit probeert de database tabellen te repareren (profiles, requests, etc). Doorgaan?")) {
            // @ts-ignore
            await api.admin.repairDatabase();
            alert("Database reparatie voltooid! Pagina wordt herladen.");
            window.location.reload();
          }
        } catch (e: any) {
          alert("Fout bij repareren: " + e.message);
        }
      };

      if (fetchError) {
        // If error text contains "Table" or generic 400, show repair suggestion
        console.warn("Fetch error detected, offering repair...");
      }

      // Parallel fetching
      const [
        profilesData,
        requestsData,
        tasksData,
        taskTypesData,
        dryIceOrdersData,
        dryIceProductTypesData,
        dryIcePackagingData,
        gasCylinderOrdersData,
        gasTypesData,
        timeOffTypesData,
        ambulanceTripsData
      ] = await Promise.all([
        // Use supabase directly (not api which may use external/MySQL source)
        safeFetch<Profile[]>(
          Promise.resolve(supabase.from("profiles").select("*").order("full_name"))
            .then(({ data, error }) => { if (error) throw error; return data ?? []; }),
          "profiles"
        ),
        safeFetch<TimeOffRequest[]>(
          Promise.resolve(
            supabase
              .from("time_off_requests")
              .select("*")
              .lte("start_date", windowEnd)
              .gte("end_date", windowStart)
              .order("start_date", { ascending: false }),
          ).then(({ data, error }) => {
            if (error) throw error;
            return data ?? [];
          }),
          "requests",
        ),
        safeFetch<Task[]>(
          Promise.resolve(
            supabase
              .from("tasks")
              .select("*")
              .gte("due_date", windowStart)
              .lte("due_date", windowEnd)
              .order("due_date", { ascending: true }),
          ).then(({ data, error }) => {
            if (error) throw error;
            return data ?? [];
          }),
          "tasks",
        ),
        safeFetch<TaskType[]>(api.taskTypes.getAll(), "taskTypes"),
        safeFetch<DryIceOrder[]>(api.dryIceOrders.getPending(windowStart), "dryIce"),
        safeFetch<DryIceProductType[]>(api.dryIceProductTypes.getAll(), "dryIceTypes"),
        safeFetch<DryIcePackaging[]>(api.dryIcePackaging.getAll(), "dryIcePkg"),
        safeFetch<GasCylinderOrder[]>(api.gasCylinderOrders.getAll(windowStart, windowEnd), "gasCylinders"),
        safeFetch<GasType[]>(api.gasTypes.getAll(), "gasTypes"),
        safeFetch<TimeOffType[]>(api.timeOffTypes.getAll().then(data => data as unknown as TimeOffType[]), "timeOffTypes"),
        safeFetch<any[]>(
          (async () => {
            const { data, error } = await supabase.from("ambulance_trips" as any).select("*, ambulance_trip_customers(*)").gte("scheduled_date", windowStart).lte("scheduled_date", windowEnd).order("scheduled_date");
            if (error) throw error;
            return data;
          })(),
          "ambulanceTrips"
        )
      ]);

      // Build O(1) lookup maps to avoid O(N*M) .find() joins across calendar data
      const profileById = new Map<string, Profile>();
      const profileByUserId = new Map<string, Profile>();
      for (const p of profilesData || []) {
        profileById.set(p.id, p);
        if (p.user_id) profileByUserId.set(p.user_id, p);
      }
      const timeOffTypeById = new Map<string, TimeOffType>(
        (timeOffTypesData || []).map((t) => [t.id, t]),
      );
      const taskTypeById = new Map<string, TaskType>(
        (taskTypesData || []).map((t) => [t.id, t]),
      );
      const dryIceProductTypeById = new Map<string, DryIceProductType>(
        (dryIceProductTypesData || []).map((t) => [t.id, t]),
      );
      const dryIcePackagingById = new Map<string, DryIcePackaging>(
        (dryIcePackagingData || []).map((p) => [p.id, p]),
      );
      const gasTypeById = new Map<string, GasType>(
        (gasTypesData || []).map((g) => [g.id, g]),
      );

      // Map profiles and leave types to requests
      const requestsWithProfiles: RequestWithProfile[] = (requestsData || []).map((request: any) => {
        const profile = request.profile_id
          ? profileById.get(request.profile_id) || null
          : (request.user_id ? profileByUserId.get(request.user_id) || null : null);
        const leave_type = request.type_id ? timeOffTypeById.get(request.type_id) || null : null;
        return { ...request, profile, leave_type };
      });

      // Find current user's profile
      const currentProfile = user?.id ? profileByUserId.get(user.id) : undefined;
      if (currentProfile) {
        setCurrentProfileId(currentProfile.id);
      }

      // Map profiles and task types to tasks
      const tasksWithProfiles: TaskWithProfile[] = (tasksData || []).map((task: any) => {
        const profile = task.assigned_to
          ? profileById.get(task.assigned_to) || profileByUserId.get(task.assigned_to) || null
          : null;
        const task_type = task.type_id ? taskTypeById.get(task.type_id) || null : null;
        return { ...task, profile, task_type };
      });

      // Map product types and packaging to dry ice orders
      const dryIceOrdersWithDetails: DryIceOrderWithDetails[] = (dryIceOrdersData || []).map((order: any) => {
        const product_type_info = order.product_type_id ? dryIceProductTypeById.get(order.product_type_id) || null : null;
        const packaging_info = order.packaging_id ? dryIcePackagingById.get(order.packaging_id) || null : null;
        return { ...order, product_type_info, packaging_info };
      });

      // Map gas types to gas cylinder orders
      const gasCylinderOrdersWithDetails: GasCylinderOrderWithDetails[] = (gasCylinderOrdersData || []).map((order: any) => {
        const gas_type_info = order.gas_type_id ? gasTypeById.get(order.gas_type_id) || null : null;
        return { ...order, gas_type_info };
      });

      // Ambulance trip customers are already embedded via PostgREST select("*, ambulance_trip_customers(*)") — zero second round-trip!
      const tripsRaw = ambulanceTripsData || [];
      const ambulanceTripsWithCustomers: AmbulanceTripWithCustomers[] = tripsRaw.map((t: any) => ({
        ...t,
        customers: t.ambulance_trip_customers || [],
      }));

      setRequests(requestsWithProfiles);
      setTasks(tasksWithProfiles);
      setDryIceOrders(dryIceOrdersWithDetails);
      setGasCylinderOrders(gasCylinderOrdersWithDetails);
      setAmbulanceTrips(ambulanceTripsWithCustomers);
      setProfiles(profilesData || []);
      setTaskTypes(taskTypesData || []);
      setTimeOffTypes(timeOffTypesData || []);
      setDryIceProductTypes(dryIceProductTypesData || []);
      setDryIcePackaging(dryIcePackagingData || []);
      setGasTypes(gasTypesData || []);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      if (!silent) setLoading(false);
      isFetching.current = false;
    }
  };
  const handleItemClick = (item: CalendarItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.type === "dryice") {
      setSelectedDryIceOrder(item.data);
      setDryIceDialogOpen(true);
    } else if (item.type === "gascylinder") {
      setSelectedGasCylinderOrder(item.data);
      setGasCylinderDialogOpen(true);
    } else if (item.type === "ambulance") {
      setSelectedAmbulanceTrip(item.data);
      setAmbulanceTripDialogOpen(true);
    } else {
      setSelectedItem(item);
      setDialogOpen(true);
    }
  };

  const handleCalendarDialogOpenChange = (nextOpen: boolean) => {
    setDialogOpen(nextOpen);
    if (!nextOpen) {
      setSelectedItem(null);
    }
  };

  const handleDryIceOrderClick = (order: DryIceOrderWithDetails, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDryIceOrder(order);
    setDryIceDialogOpen(true);
  };
  const handleGasCylinderOrderClick = (order: GasCylinderOrderWithDetails, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedGasCylinderOrder(order);
    setGasCylinderDialogOpen(true);
  };
  const handleAmbulanceTripClick = (trip: AmbulanceTripWithCustomers, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedAmbulanceTrip(trip);
    setAmbulanceTripDialogOpen(true);
  };
  const handleDialogUpdate = (
    deletedId?: string,
    deletedType?: "task" | "timeoff" | "dryice" | "gascylinder" | "ambulance",
    updatedItem?: any
  ) => {
    if (deletedId && deletedType) {
      if (deletedType === "task") setTasks(prev => prev.filter(t => t.id !== deletedId));
      else if (deletedType === "timeoff") setRequests(prev => prev.filter(r => r.id !== deletedId));
      else if (deletedType === "dryice") setDryIceOrders(prev => prev.filter(o => o.id !== deletedId));
      else if (deletedType === "gascylinder") setGasCylinderOrders(prev => prev.filter(o => o.id !== deletedId));
      else if (deletedType === "ambulance") setAmbulanceTrips(prev => prev.filter(t => t.id !== deletedId));
    } else if (updatedItem && deletedType) {
      if (deletedType === "task") {
        const enriched = {
          ...updatedItem,
          profile: updatedItem.assigned_to
            ? profiles.find(p => p.id === updatedItem.assigned_to || (p.user_id && p.user_id === updatedItem.assigned_to)) || null
            : null,
          task_type: taskTypes.find(t => t.id === updatedItem.type_id) || null
        };
        setTasks(prev => prev.map(t => t.id === updatedItem.id ? enriched : t));
      }
      else if (deletedType === "timeoff") {
        const enriched = {
          ...updatedItem,
          profile: updatedItem.profile_id ? profiles.find(p => p.id === updatedItem.profile_id) : profiles.find(p => p.user_id === updatedItem.user_id) || null,
          leave_type: updatedItem.type_id ? timeOffTypes.find(t => t.id === updatedItem.type_id) || null : null
        };
        setRequests(prev => prev.map(r => r.id === updatedItem.id ? enriched : r));
      }
      else if (deletedType === "dryice") {
        const enriched = {
          ...updatedItem,
          product_type_info: dryIceProductTypes.find(t => t.id === updatedItem.product_type_id) || null,
          packaging_info: dryIcePackaging.find(p => p.id === updatedItem.packaging_id) || null
        };
        setDryIceOrders(prev => prev.map(o => o.id === updatedItem.id ? enriched : o));
      }
      else if (deletedType === "gascylinder") {
        const enriched = {
          ...updatedItem,
          gas_type_info: gasTypes.find(t => t.id === updatedItem.gas_type_id) || null
        };
        setGasCylinderOrders(prev => prev.map(o => o.id === updatedItem.id ? enriched : o));
      }
      else if (deletedType === "ambulance") {
        const enriched = {
          ...updatedItem,
          customers: updatedItem.customers || []
        };
        setAmbulanceTrips(prev => prev.map(t => t.id === updatedItem.id ? enriched : t));
      }
    } else {
      fetchData(true); // Silent fallback for series updates — no skeleton
    }
  };

  const handleTaskCreated = (createdTasks?: any[]) => {
    if (createdTasks && createdTasks.length > 0) {
      const enrichedTasks = createdTasks.map(task => ({
        ...task,
        profile: task.assigned_to
          ? profiles.find(p => p.id === task.assigned_to || (p.user_id && p.user_id === task.assigned_to)) || null
          : null,
        task_type: taskTypes.find(t => t.id === task.type_id) || null
      }));
      setTasks(prev => [...prev, ...enrichedTasks]);
    } else {
      fetchData(true);
    }
  };

  const handleLeaveRequestCreated = (createdRequests?: any[]) => {
    if (createdRequests && createdRequests.length > 0) {
      const enrichedRequests = createdRequests.map(request => ({
        ...request,
        profile: request.profile_id ? profiles.find(p => p.id === request.profile_id) : profiles.find(p => p.user_id === request.user_id) || null,
        leave_type: request.type_id ? timeOffTypes.find(t => t.id === request.type_id) || null : null
      }));
      setRequests(prev => [...prev, ...enrichedRequests]);
    } else {
      fetchData(true);
    }
  };

  const handleDryIceOrderCreated = (createdOrders?: any[]) => {
    if (createdOrders && createdOrders.length > 0) {
      const enrichedOrders = createdOrders.map(order => ({
        ...order,
        product_type_info: dryIceProductTypes.find(t => t.id === order.product_type_id) || null,
        packaging_info: dryIcePackaging.find(p => p.id === order.packaging_id) || null
      }));
      setDryIceOrders(prev => [...prev, ...enrichedOrders]);
    } else {
      fetchData(true);
    }
  };

  const handleGasCylinderOrderCreated = (createdOrders?: any[]) => {
    if (createdOrders && createdOrders.length > 0) {
      const enrichedOrders = createdOrders.map(order => ({
        ...order,
        gas_type_info: gasTypes.find(t => t.id === order.gas_type_id) || null
      }));
      setGasCylinderOrders(prev => [...prev, ...enrichedOrders]);
    } else {
      fetchData(true);
    }
  };

  const handleAmbulanceTripCreated = (createdTrips?: any[]) => {
    if (createdTrips && createdTrips.length > 0) {
      const enrichedTrips = createdTrips.map(trip => ({
        ...trip,
        customers: trip.customers || []
      }));
      setAmbulanceTrips(prev => [...prev, ...enrichedTrips]);
    } else {
      fetchData(true);
    }
  };
  const handleDayClick = (day: Date, e: React.MouseEvent) => {
    // Only open create menu if admin and clicking on empty area (not on an item)
    if (isAdmin) {
      setCreateDate(day);
      setShowCreateMenu(true);
    }
  };
  const handleCreateTask = () => {
    setShowCreateMenu(false);
    setCreateTaskDialogOpen(true);
  };
  const handleCreateLeave = () => {
    setShowCreateMenu(false);
    setCreateLeaveDialogOpen(true);
  };
  const handleCreateDryIce = () => {
    setShowCreateMenu(false);
    setCreateDryIceDialogOpen(true);
  };
  const handleCreateAmbulance = () => {
    setShowCreateMenu(false);
    setCreateAmbulanceDialogOpen(true);
  };
  const handleCreateGasCylinder = () => {
    setShowCreateMenu(false);
    setCreateGasCylinderDialogOpen(true);
  };

  const handleUndoAction = async (action: typeof lastAction) => {
    if (!action) return;
    if (action.type === "task_move") {
      // Optimistically revert the UI
      setTasks(prev => prev.map(t => t.id === action.taskId ? {
        ...t,
        due_date: action.previousDate
      } : t));
      try {
        await api.tasks.update(action.taskId, {
          due_date: action.previousDate
        });
        setLastAction(null);
        toast.success("Actie ongedaan gemaakt", {
          description: `"${action.taskName}" teruggezet naar ${format(parseISO(action.previousDate), "d MMMM yyyy", {
            locale: nl
          })}`
        });
      } catch (error) {
        console.error("Error undoing action:", error);
        // Revert back to the new date on error
        setTasks(prev => prev.map(t => t.id === action.taskId ? {
          ...t,
          due_date: action.newDate
        } : t));
        toast.error("Fout bij ongedaan maken", {
          description: "Probeer het opnieuw"
        });
      }
    }
  };
  const handleDragStart = (e: React.DragEvent, task: TaskWithProfile) => {
    setDraggedTask(task);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", task.id);
    // Add a slight delay to allow the drag image to be created
    setTimeout(() => {
      (e.target as HTMLElement).style.opacity = "0.5";
    }, 0);
  };

  const handleDryIceDragStart = (e: React.DragEvent, order: DryIceOrderWithDetails) => {
    // Only allow drag if permission permits (checking canEditOrders would be ideal, but isAdmin/permissions check happens elsewhere)
    // For now, let's assume if they can see it and drag it, we validate on drop or rely on UI to hide drag handle
    setDraggedDryIceOrder(order);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", order.id);
    setTimeout(() => {
      (e.target as HTMLElement).style.opacity = "0.5";
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    (e.target as HTMLElement).style.opacity = "1";
    setDraggedTask(null);
    setDraggedDryIceOrder(null);
    setDragOverDate(null);
  };

  const handleDragOver = (e: React.DragEvent, date: Date) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!dragOverDate || !isSameDay(dragOverDate, date)) {
      setDragOverDate(date);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    // Only clear if we're leaving the drop zone entirely
    const relatedTarget = e.relatedTarget as HTMLElement;
    if (!relatedTarget || !e.currentTarget.contains(relatedTarget)) {
      setDragOverDate(null);
    }
  };

  const handleMoveSeries = async (scope: 'single' | 'series') => {
    if (!draggedSeriesOrder || !moveSeriesTargetDate) return;

    setMoveSeriesDialogOpen(false);

    // Calculate difference
    const oldDate = parseISO(draggedSeriesOrder.scheduled_date);
    const dayDifference = differenceInDays(moveSeriesTargetDate, oldDate);
    const newDateStr = format(moveSeriesTargetDate, "yyyy-MM-dd");

    if (scope === 'single') {
      // Just move this one order
      await updateDryIceOrderDate(draggedSeriesOrder.id, newDateStr, draggedSeriesOrder.order_number, draggedSeriesOrder.customer_name);
    } else {
      // Move entire series
      const seriesId = draggedSeriesOrder.parent_order_id || draggedSeriesOrder.id;

      try {
        await api.dryIceOrders.updateSeries(seriesId, dayDifference);

        toast.success("Reeks verplaatst", {
          description: `Orders verplaatst`
        });
        fetchData(true);

      } catch (error) {
        console.error("Error moving series:", error);
        toast.error("Fout bij verplaatsen reeks");
      }
    }

    // Cleanup
    setDraggedSeriesOrder(null);
    setMoveSeriesTargetDate(null);
  };

  const updateDryIceOrderDate = async (id: string, newDate: string, orderNumber: string, customerName: string) => {
    // Optimistically update the UI
    setDryIceOrders(prev => prev.map(o => o.id === id ? {
      ...o,
      scheduled_date: newDate
    } : o));

    try {
      await api.dryIceOrders.update(id, { scheduled_date: newDate });

      toast.success("Order verplaatst", {
        description: `${orderNumber} (${customerName}) verplaatst naar ${format(parseISO(newDate), "d MMM yyyy", { locale: nl })}`
      });
    } catch (error) {
      console.error("Error move dry ice order:", error);
      fetchData(true); // Silent revert
      toast.error("Fout bij verplaatsen order");
    }
  };

  const handleDrop = async (e: React.DragEvent, targetDate: Date) => {
    e.preventDefault();
    setDragOverDate(null);

    // Handle Task Drop
    if (draggedTask) {
      const previousDate = draggedTask.due_date;
      const newDueDate = format(targetDate, "yyyy-MM-dd");

      // Don't do anything if dropped on the same date
      if (previousDate === newDueDate) {
        setDraggedTask(null);
        return;
      }

      // Optimistically update the UI
      setTasks(prev => prev.map(t => t.id === draggedTask.id ? {
        ...t,
        due_date: newDueDate
      } : t));
      try {
        await api.tasks.update(draggedTask.id, {
          due_date: newDueDate
        });

        // Store the action for undo
        const taskName = draggedTask.task_type?.name || "Taak";
        const actionData = {
          type: "task_move" as const,
          taskId: draggedTask.id,
          taskName,
          previousDate,
          newDate: newDueDate
        };
        setLastAction(actionData);
        toast.success("Taak deadline bijgewerkt", {
          description: `"${taskName}" verplaatst naar ${format(targetDate, "d MMMM yyyy", {
            locale: nl
          })}`,
          action: {
            label: "Ongedaan maken",
            onClick: () => handleUndoAction(actionData)
          },
          duration: 8000
        });
      } catch (error) {
        console.error("Error updating task:", error);
        // Revert on error
        setTasks(prev => prev.map(t => t.id === draggedTask.id ? {
          ...t,
          due_date: draggedTask.due_date
        } : t));
        toast.error("Fout bij verplaatsen taak", {
          description: "Probeer het opnieuw"
        });
      }
      setDraggedTask(null);
      return;
    }

    // Handle Dry Ice Drop
    if (draggedDryIceOrder) {
      const previousDate = draggedDryIceOrder.scheduled_date;
      const newScheduledDate = format(targetDate, "yyyy-MM-dd");

      if (previousDate === newScheduledDate) {
        setDraggedDryIceOrder(null);
        return;
      }

      // Check if recurring
      if (draggedDryIceOrder.is_recurring || draggedDryIceOrder.parent_order_id) {
        setDraggedSeriesOrder(draggedDryIceOrder);
        setMoveSeriesTargetDate(targetDate);
        setMoveSeriesDialogOpen(true);
      } else {
        // Just move single
        await updateDryIceOrderDate(draggedDryIceOrder.id, newScheduledDate, draggedDryIceOrder.order_number, draggedDryIceOrder.customer_name);
      }

      setDraggedDryIceOrder(null);
      return;
    }
  };

  // Filter requests based on selected employee, type, and status
  const filteredRequests = useMemo(() => {
    let filtered = requests;
    if (selectedEmployee !== "all") {
      filtered = filtered.filter(
        r => r.profile?.id === selectedEmployee || r.profile_id === selectedEmployee || r.user_id === selectedEmployee
      );
    }
    if (selectedType !== "all") {
      filtered = filtered.filter(r => r.type === selectedType);
    }
    if (selectedStatus !== "all") {
      filtered = filtered.filter(r => r.status === selectedStatus);
    }
    return filtered;
  }, [requests, selectedEmployee, selectedType, selectedStatus]);

  // Filter tasks based on selected employee and category
  const filteredTasks = useMemo(() => {
    let filtered = tasks;
    if (selectedEmployee !== "all") {
      filtered = filtered.filter(
        t => t.profile?.id === selectedEmployee || t.assigned_to === selectedEmployee
      );
    }
    if (selectedTaskCategory !== "all") {
      // Check if the selected category is a parent category
      const isParent = taskTypes.some(t => t.parent_id === selectedTaskCategory);
      if (isParent) {
        // Filter by parent category (include all tasks with types that have this parent)
        const childTypeIds = taskTypes.filter(t => t.parent_id === selectedTaskCategory).map(t => t.id);
        filtered = filtered.filter(t => t.type_id === selectedTaskCategory || childTypeIds.includes(t.type_id || ""));
      } else {
        // Filter by specific category
        filtered = filtered.filter(t => t.type_id === selectedTaskCategory);
      }
    }
    return filtered;
  }, [tasks, selectedEmployee, selectedTaskCategory, taskTypes]);

  // Filter dry ice orders
  const filteredDryIceOrders = useMemo(() => {
    return dryIceOrders;
  }, [dryIceOrders]);

  // Filter gas cylinder orders - hide completed
  const filteredGasCylinderOrders = useMemo(() => {
    return gasCylinderOrders.filter(o => o.status !== "completed");
  }, [gasCylinderOrders]);

  // === EXPIRING SERIES DETECTION ===
  type ExpiringSeries = {
    type: "task" | "dryice" | "gascylinder" | "ambulance";
    seriesId: string;
    label: string;
    lastDate: string;
    itemCount: number;
    interval: number; // weeks between items
  };

  const expiringSeries = useMemo(() => {
    if (!isAdmin) return [];
    const now = new Date();
    const threshold = addDays(now, 30);
    const series: ExpiringSeries[] = [];

    // Helper: detect interval from sorted dates
    const detectInterval = (dates: string[]): number => {
      if (dates.length < 2) return 1;
      const sorted = [...dates].sort();
      const d1 = parseISO(sorted[0]);
      const d2 = parseISO(sorted[1]);
      const diff = differenceInDays(d2, d1);
      return diff >= 10 ? 2 : 1; // ~14 days = 2 weeks, ~7 days = 1 week
    };

    // Tasks with series_id
    const taskSeriesMap = new Map<string, TaskWithProfile[]>();
    tasks.forEach(t => {
      if (t.series_id) {
        if (!taskSeriesMap.has(t.series_id)) taskSeriesMap.set(t.series_id, []);
        taskSeriesMap.get(t.series_id)!.push(t);
      }
    });
    taskSeriesMap.forEach((items, sid) => {
      if (items.length < 2) return;
      const dates = items.map(i => i.due_date);
      const lastDate = dates.sort().pop()!;
      const lastDateParsed = parseISO(lastDate);
      if (isBefore(lastDateParsed, threshold) && isAfter(lastDateParsed, subDays(now, 7))) {
        series.push({
          type: "task",
          seriesId: sid,
          label: items[0].title || "Taak",
          lastDate,
          itemCount: items.length,
          interval: detectInterval(dates),
        });
      }
    });

    // Dry ice with parent_order_id
    const dryIceSeriesMap = new Map<string, DryIceOrderWithDetails[]>();
    const parentOrderIds = new Set<string>();
    
    // Pre-calculate parent IDs to upgrade O(N^2) check to O(N)
    for (const order of dryIceOrders) {
      if (order.parent_order_id) {
        parentOrderIds.add(order.parent_order_id);
      }
    }

    dryIceOrders.forEach(o => {
      const sid = o.parent_order_id || (parentOrderIds.has(o.id) ? o.id : null);
      if (sid) {
        if (!dryIceSeriesMap.has(sid)) dryIceSeriesMap.set(sid, []);
        dryIceSeriesMap.get(sid)!.push(o);
      }
    });
    dryIceSeriesMap.forEach((items, sid) => {
      if (items.length < 2) return;
      const dates = items.map(i => i.scheduled_date);
      const lastDate = dates.sort().pop()!;
      const lastDateParsed = parseISO(lastDate);
      if (isBefore(lastDateParsed, threshold) && isAfter(lastDateParsed, subDays(now, 7))) {
        series.push({
          type: "dryice",
          seriesId: sid,
          label: `${items[0].customer_name} - Droogijs`,
          lastDate,
          itemCount: items.length,
          interval: detectInterval(dates),
        });
      }
    });

    // Gas cylinders with series_id
    const gasSeriesMap = new Map<string, GasCylinderOrderWithDetails[]>();
    gasCylinderOrders.forEach(o => {
      if (o.series_id) {
        if (!gasSeriesMap.has(o.series_id)) gasSeriesMap.set(o.series_id, []);
        gasSeriesMap.get(o.series_id)!.push(o);
      }
    });
    gasSeriesMap.forEach((items, sid) => {
      if (items.length < 2) return;
      const dates = items.map(i => i.scheduled_date);
      const lastDate = dates.sort().pop()!;
      const lastDateParsed = parseISO(lastDate);
      if (isBefore(lastDateParsed, threshold) && isAfter(lastDateParsed, subDays(now, 7))) {
        series.push({
          type: "gascylinder",
          seriesId: sid,
          label: `${items[0].customer_name} - ${items[0].gas_type_info?.name || "Gas"}`,
          lastDate,
          itemCount: items.length,
          interval: detectInterval(dates),
        });
      }
    });

    // Ambulance trips with series_id
    const ambulanceSeriesMap = new Map<string, AmbulanceTripWithCustomers[]>();
    ambulanceTrips.forEach(t => {
      if (t.series_id) {
        if (!ambulanceSeriesMap.has(t.series_id)) ambulanceSeriesMap.set(t.series_id, []);
        ambulanceSeriesMap.get(t.series_id)!.push(t);
      }
    });
    ambulanceSeriesMap.forEach((items, sid) => {
      if (items.length < 2) return;
      const dates = items.map(i => i.scheduled_date);
      const lastDate = dates.sort().pop()!;
      const lastDateParsed = parseISO(lastDate);
      if (isBefore(lastDateParsed, threshold) && isAfter(lastDateParsed, subDays(now, 7))) {
        series.push({
          type: "ambulance",
          seriesId: sid,
          label: "Ambulance rit",
          lastDate,
          itemCount: items.length,
          interval: detectInterval(dates),
        });
      }
    });

    return series;
  }, [tasks, dryIceOrders, gasCylinderOrders, ambulanceTrips, isAdmin]);

  const [extendingSeriesId, setExtendingSeriesId] = useState<string | null>(null);

  const handleExtendSeries = async (series: ExpiringSeries) => {
    setExtendingSeriesId(series.seriesId);
    try {
      const lastDate = parseISO(series.lastDate);
      const endDate = addYears(lastDate, 1);
      const intervalWeeks = series.interval;

      if (series.type === "task") {
        // Get a template task from the series
        const templateTask = tasks.find(t => t.series_id === series.seriesId);
        if (!templateTask) throw new Error("Template taak niet gevonden");

        const newDates: Date[] = [];
        let next = addWeeks(lastDate, intervalWeeks);
        while (isBefore(next, endDate) || isSameDay(next, endDate)) {
          newDates.push(next);
          next = addWeeks(next, intervalWeeks);
        }

        for (const date of newDates) {
          await api.tasks.create({
            title: templateTask.title,
            status: "pending",
            priority: templateTask.priority,
            due_date: format(date, "yyyy-MM-dd"),
            assigned_to: templateTask.assigned_to,
            created_by: templateTask.created_by,
            series_id: series.seriesId,
            start_time: templateTask.start_time,
            end_time: templateTask.end_time,
          });
        }
        toast.success(`${newDates.length} taken toegevoegd aan de reeks`);
      } else if (series.type === "dryice") {
        // Get a template from the series
        const templateOrder = dryIceOrders.find(o => o.parent_order_id === series.seriesId || o.id === series.seriesId);
        if (!templateOrder) throw new Error("Template order niet gevonden");

        const newDates: Date[] = [];
        let next = addWeeks(lastDate, intervalWeeks);
        while (isBefore(next, endDate) || isSameDay(next, endDate)) {
          newDates.push(next);
          next = addWeeks(next, intervalWeeks);
        }

        const baseNumber = templateOrder.order_number.split("-").slice(0, 3).join("-");
        for (let i = 0; i < newDates.length; i++) {
          await api.dryIceOrders.create({
            order_number: `${baseNumber}-ext-${i + 1}`,
            customer_name: templateOrder.customer_name,
            customer_id: templateOrder.customer_id,
            quantity_kg: templateOrder.quantity_kg,
            product_type: templateOrder.product_type,
            product_type_id: templateOrder.product_type_id,
            packaging_id: templateOrder.packaging_id,
            box_count: templateOrder.box_count,
            container_has_wheels: templateOrder.container_has_wheels,
            notes: templateOrder.notes,
            created_by: templateOrder.created_by,
            is_recurring: true,
            parent_order_id: series.seriesId,
            scheduled_date: format(newDates[i], "yyyy-MM-dd"),
            location: templateOrder.location,
            status: "pending",
          });
        }
        toast.success(`${newDates.length} droogijs orders toegevoegd aan de reeks`);
      } else if (series.type === "gascylinder") {
        const templateOrder = gasCylinderOrders.find(o => o.series_id === series.seriesId);
        if (!templateOrder) throw new Error("Template order niet gevonden");

        const newDates: Date[] = [];
        let next = addWeeks(lastDate, intervalWeeks);
        while (isBefore(next, endDate) || isSameDay(next, endDate)) {
          newDates.push(next);
          next = addWeeks(next, intervalWeeks);
        }

        const baseNumber = templateOrder.order_number.split("-").slice(0, 3).join("-");
        for (let i = 0; i < newDates.length; i++) {
          await api.gasCylinderOrders.create({
            order_number: `${baseNumber}-ext-${i + 1}`,
            customer_name: templateOrder.customer_name,
            customer_id: templateOrder.customer_id,
            gas_type: templateOrder.gas_type,
            gas_type_id: templateOrder.gas_type_id,
            gas_grade: templateOrder.gas_grade,
            cylinder_count: templateOrder.cylinder_count,
            cylinder_size: templateOrder.cylinder_size,
            pressure: templateOrder.pressure,
            notes: templateOrder.notes,
            created_by: templateOrder.created_by,
            series_id: series.seriesId,
            scheduled_date: format(newDates[i], "yyyy-MM-dd"),
            location: templateOrder.location,
            status: "pending",
          });
        }
        toast.success(`${newDates.length} cilinder orders toegevoegd aan de reeks`);
      } else if (series.type === "ambulance") {
        const templateTrip = ambulanceTrips.find(t => t.series_id === series.seriesId);
        if (!templateTrip) throw new Error("Template rit niet gevonden");

        const newDates: Date[] = [];
        let next = addWeeks(lastDate, intervalWeeks);
        while (isBefore(next, endDate) || isSameDay(next, endDate)) {
          newDates.push(next);
          next = addWeeks(next, intervalWeeks);
        }

        if (newDates.length > 0) {
          const createdBy = currentProfileId || (templateTrip as any).created_by || null;
          const tripPayloads = newDates.map((date) => ({
            scheduled_date: format(date, "yyyy-MM-dd"),
            cylinders_2l_300_o2: templateTrip.cylinders_2l_300_o2,
            cylinders_2l_200_o2: templateTrip.cylinders_2l_200_o2,
            cylinders_1l_pindex_o2: templateTrip.cylinders_1l_pindex_o2,
            cylinders_5l_o2_integrated: templateTrip.cylinders_5l_o2_integrated,
            model_5l: templateTrip.model_5l,
            cylinders_10l_o2_integrated: templateTrip.cylinders_10l_o2_integrated,
            cylinders_5l_air_integrated: templateTrip.cylinders_5l_air_integrated,
            cylinders_2l_air_integrated: templateTrip.cylinders_2l_air_integrated,
            created_by: createdBy,
            notes: templateTrip.notes,
            series_id: series.seriesId,
          }));

          const { data: insertedTrips, error: tripError } = await supabase
            .from("ambulance_trips" as any)
            .insert(tripPayloads)
            .select("id");

          if (tripError) throw tripError;

          // Bulk-insert customers for all newly added trips in 1 query
          if (templateTrip.customers && templateTrip.customers.length > 0 && insertedTrips && insertedTrips.length > 0) {
            const customerPayloads = (insertedTrips as unknown as Array<{ id: string }>).flatMap((trip) =>
              templateTrip.customers.map((c: any) => ({
                trip_id: trip.id,
                customer_number: c.customer_number,
                customer_name: c.customer_name,
              })),
            );
            const { error: custError } = await supabase
              .from("ambulance_trip_customers" as any)
              .insert(customerPayloads);
            if (custError) throw custError;
          }
        }
        toast.success(`${newDates.length} ambulance ritten toegevoegd aan de reeks`);
      }

      fetchData(true);
    } catch (error: any) {
      console.error("Error extending series:", error);
      toast.error("Fout bij verlengen reeks: " + (error.message || "Onbekende fout"));
    } finally {
      setExtendingSeriesId(null);
    }
  };
  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskWithProfile[]>();
    filteredTasks.forEach(t => {
      if (!t.due_date) return;
      const dateStr = t.due_date.split('T')[0]; 
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr)!.push(t);
    });
    return map;
  }, [filteredTasks]);

  const dryIceByDate = useMemo(() => {
    const map = new Map<string, DryIceOrderWithDetails[]>();
    filteredDryIceOrders.forEach(o => {
      if (!o.scheduled_date) return;
      const dateStr = o.scheduled_date.split('T')[0];
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr)!.push(o);
    });
    return map;
  }, [filteredDryIceOrders]);

  const gasCylinderByDate = useMemo(() => {
    const map = new Map<string, GasCylinderOrderWithDetails[]>();
    filteredGasCylinderOrders.forEach(o => {
      if (!o.scheduled_date) return;
      const dateStr = o.scheduled_date.split('T')[0];
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr)!.push(o);
    });
    return map;
  }, [filteredGasCylinderOrders]);

  const ambulanceByDate = useMemo(() => {
    const map = new Map<string, AmbulanceTripWithCustomers[]>();
    ambulanceTrips.forEach(t => {
      if (!t.scheduled_date) return;
      const dateStr = t.scheduled_date.split('T')[0];
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr)!.push(t);
    });
    return map;
  }, [ambulanceTrips]);

  const requestsByDate = useMemo(() => {
    const map = new Map<string, RequestWithProfile[]>();
    filteredRequests.forEach(request => {
      if (selectedStatus === "all" && request.status === "rejected") return;
      if (!request.start_date || !request.end_date) return;
      
      try {
        const start = parseISO(request.start_date);
        const end = parseISO(request.end_date);
        const days = eachDayOfInterval({ start, end });
        
        days.forEach(day => {
          const dateStr = format(day, "yyyy-MM-dd");
          if (!map.has(dateStr)) map.set(dateStr, []);
          map.get(dateStr)!.push(request);
        });
      } catch (e) {
        // Ignore invalid dates
      }
    });
    return map;
  }, [filteredRequests, selectedStatus]);

  const getItemsForDay = (day: Date): CalendarItem[] => {
    const items: CalendarItem[] = [];
    const dateStr = format(day, "yyyy-MM-dd");

    if (showTimeOff) {
      const dayRequests = requestsByDate.get(dateStr) || [];
      dayRequests.forEach(request => items.push({ type: "timeoff", data: request }));
    }

    if (showTasks) {
      const dayTasks = tasksByDate.get(dateStr) || [];
      dayTasks.forEach(task => items.push({ type: "task", data: task }));
    }

    if (showDryIce) {
      const dayDryIce = dryIceByDate.get(dateStr) || [];
      dayDryIce.forEach(order => items.push({ type: "dryice", data: order }));
    }

    if (showGasCylinders) {
      const dayGas = gasCylinderByDate.get(dateStr) || [];
      dayGas.forEach(order => items.push({ type: "gascylinder", data: order }));
    }

    if (showAmbulance) {
      const dayAmbulance = ambulanceByDate.get(dateStr) || [];
      dayAmbulance.forEach(trip => items.push({ type: "ambulance", data: trip }));
    }

    return items;
  };

  const getRequestsForDay = (day: Date): RequestWithProfile[] => {
    if (!showTimeOff) return [];
    const dateStr = format(day, "yyyy-MM-dd");
    return requestsByDate.get(dateStr) || [];
  };

  const getTasksForDay = (day: Date): TaskWithProfile[] => {
    if (!showTasks) return [];
    const dateStr = format(day, "yyyy-MM-dd");
    return tasksByDate.get(dateStr) || [];
  };

  const getDryIceOrdersForDay = (day: Date): DryIceOrderWithDetails[] => {
    if (!showDryIce) return [];
    const dateStr = format(day, "yyyy-MM-dd");
    return dryIceByDate.get(dateStr) || [];
  };

  const getGasCylinderOrdersForDay = (day: Date): GasCylinderOrderWithDetails[] => {
    if (!showGasCylinders) return [];
    const dateStr = format(day, "yyyy-MM-dd");
    return gasCylinderByDate.get(dateStr) || [];
  };
  const getDryIceStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
      case "in_progress":
        return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200";
      case "pending":
        return "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-200";
      case "cancelled":
        return "bg-muted text-muted-foreground";
      default:
        return "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-200";
    }
  };
  const getGasCylinderStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
      case "in_progress":
        return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200";
      case "pending":
        return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
      case "cancelled":
        return "bg-muted text-muted-foreground";
      default:
        return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
    }
  };
  const getGasCylinderStatusLabel = (status: string) => {
    switch (status) {
      case "completed":
        return "Voltooid";
      case "in_progress":
        return "Bezig";
      case "pending":
        return "Gepland";
      case "cancelled":
        return "Geannuleerd";
      default:
        return "Gepland";
    }
  };
  const getDryIceStatusLabel = (status: string) => {
    switch (status) {
      case "completed":
        return "Voltooid";
      case "in_progress":
        return "Bezig";
      case "pending":
        return "Gepland";
      case "cancelled":
        return "Geannuleerd";
      default:
        return "Gepland";
    }
  };
  const getEmployeeName = (item: RequestWithProfile | TaskWithProfile) => {
    if (!item.profile) {
      // Check if this is a task without assignment
      if ('assigned_to' in item && !item.assigned_to) {
        return "Algemeen";
      }
      return "Onbekend";
    }
    return item.profile.full_name || item.profile.email?.split("@")[0] || "Onbekend";
  };
  const getTaskPriorityColor = (priority: string) => {
    switch (priority) {
      case "high":
        return "bg-destructive text-destructive-foreground";
      case "medium":
        return "bg-warning text-warning-foreground";
      case "low":
        return "bg-muted text-muted-foreground";
      default:
        return "bg-muted text-muted-foreground";
    }
  };
  const getTaskStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
      case "in_progress":
        return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200";
      case "pending":
        return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  // Get unique employees for legend
  const uniqueEmployees = useMemo(() => {
    const employeeMap = new Map<string, {
      name: string;
      color: string;
    }>();
    const colors = ["bg-blue-500", "bg-green-500", "bg-purple-500", "bg-orange-500", "bg-pink-500", "bg-cyan-500", "bg-indigo-500", "bg-teal-500"];
    let colorIndex = 0;

    // Add employees from requests
    requests.forEach(request => {
      const empKey = request.profile?.id || request.profile_id || request.user_id;
      if (empKey && !employeeMap.has(empKey)) {
        const name = getEmployeeName(request);
        employeeMap.set(empKey, {
          name,
          color: colors[colorIndex % colors.length]
        });
        colorIndex++;
      }
    });

    // Add employees from tasks
    tasks.forEach(task => {
      const empKey = task.profile?.id || task.assigned_to;
      if (empKey && !employeeMap.has(empKey)) {
        const name = getEmployeeName(task);
        employeeMap.set(empKey, {
          name,
          color: colors[colorIndex % colors.length]
        });
        colorIndex++;
      }
    });
    return Array.from(employeeMap.entries()).map(([userId, data]) => ({
      userId,
      ...data
    }));
  }, [requests, tasks]);
  const employeeColorMap = useMemo(
    () => new Map(uniqueEmployees.map((e) => [e.userId, e.color])),
    [uniqueEmployees],
  );
  const getEmployeeColor = (userId: string | null) => {
    if (!userId) return "bg-muted";
    return employeeColorMap.get(userId) || "bg-muted";
  };
  const getTypeColor = (type: string, status: string) => {
    if (status === "pending") return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
    switch (type) {
      case "vacation":
        return "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200";
      case "sick":
        return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200";
      case "personal":
        return "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200";
      default:
        return "bg-muted text-muted-foreground";
    }
  };
  const getTypeLabel = (type: string) => {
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

  // Quick status change handlers
  const productionStatuses = [
    { value: "pending", label: "Gepland", icon: Circle, color: "text-amber-500" },
    { value: "in_progress", label: "Bezig", icon: PlayCircle, color: "text-blue-500" },
    { value: "completed", label: "Voltooid", icon: CheckCircle2, color: "text-emerald-500" },
    { value: "cancelled", label: "Geannuleerd", icon: XCircle, color: "text-muted-foreground" },
  ];

  const taskStatuses = [
    { value: "pending", label: "Te doen", icon: Circle, color: "text-amber-500" },
    { value: "in_progress", label: "Bezig", icon: PlayCircle, color: "text-blue-500" },
    { value: "completed", label: "Voltooid", icon: CheckCircle2, color: "text-emerald-500" },
  ];

  const handleQuickTaskStatus = async (task: TaskWithProfile, newStatus: string) => {
    if (task.status === newStatus) return;
    const oldStatus = task.status;
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: newStatus } : t));
    try {
      await api.tasks.update(task.id, { status: newStatus });
      toast.success("Status bijgewerkt", {
        description: `${task.title || task.task_type?.name || "Taak"}: ${taskStatuses.find(s => s.value === newStatus)?.label}`,
      });
    } catch (error) {
      console.error("Error updating task status:", error);
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: oldStatus } : t));
      toast.error("Fout bij statuswijziging");
    }
  };

  const handleQuickDryIceStatus = async (order: DryIceOrderWithDetails, newStatus: string) => {
    if (order.status === newStatus) return;
    const oldStatus = order.status;
    setDryIceOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: newStatus as any } : o));
    try {
      await api.dryIceOrders.update(order.id, { status: newStatus });
      toast.success("Status bijgewerkt", {
        description: `${order.order_number}: ${productionStatuses.find(s => s.value === newStatus)?.label}`,
      });
    } catch (error) {
      console.error("Error updating dry ice status:", error);
      setDryIceOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: oldStatus as any } : o));
      toast.error("Fout bij statuswijziging");
    }
  };

  const handleQuickGasCylinderStatus = async (order: GasCylinderOrderWithDetails, newStatus: string) => {
    if (order.status === newStatus) return;
    const oldStatus = order.status;
    setGasCylinderOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: newStatus as any } : o));
    try {
      await api.gasCylinderOrders.update(order.id, { status: newStatus });
      toast.success("Status bijgewerkt", {
        description: `${order.order_number}: ${productionStatuses.find(s => s.value === newStatus)?.label}`,
      });
    } catch (error) {
      console.error("Error updating gas cylinder status:", error);
      setGasCylinderOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: oldStatus as any } : o));
      toast.error("Fout bij statuswijziging");
    }
  };

  const handleQuickAmbulanceStatus = async (trip: AmbulanceTripWithCustomers, newStatus: string) => {
    if (trip.status === newStatus) return;
    const oldStatus = trip.status;
    setAmbulanceTrips(prev => prev.map(t => t.id === trip.id ? { ...t, status: newStatus } : t));
    try {
      const { error } = await supabase.from("ambulance_trips").update({ status: newStatus }).eq("id", trip.id);
      if (error) throw error;
      toast.success("Status bijgewerkt", {
        description: `Ambulance rit: ${productionStatuses.find(s => s.value === newStatus)?.label}`,
      });
    } catch (error) {
      console.error("Error updating ambulance status:", error);
      setAmbulanceTrips(prev => prev.map(t => t.id === trip.id ? { ...t, status: oldStatus } : t));
      toast.error("Fout bij statuswijziging");
    }
  };

  const renderStatusContextMenuItems = (
    currentStatus: string, 
    statuses: typeof productionStatuses, 
    onSelect: (status: string) => void
  ) => (
    <>
      <ContextMenuLabel className="text-xs font-semibold">Status wijzigen</ContextMenuLabel>
      <ContextMenuSeparator />
      {statuses.map(s => {
        const Icon = s.icon;
        const isActive = currentStatus === s.value;
        return (
          <ContextMenuItem
            key={s.value}
            disabled={isActive}
            onClick={(e) => { e.stopPropagation(); onSelect(s.value); }}
            className={cn("gap-2", isActive && "opacity-50")}
          >
            <Icon className={cn("w-4 h-4", s.color)} />
            <span>{s.label}</span>
            {isActive && <span className="ml-auto text-xs text-muted-foreground">✓</span>}
          </ContextMenuItem>
        );
      })}
    </>
  );
  // Get leave type label from custom type or fall back to enum type
  const getLeaveTypeLabel = (request: RequestWithProfile) => {
    if (request.leave_type?.name) {
      return request.leave_type.name;
    }
    return getTypeLabel(request.type);
  };
  const navigate = (direction: "prev" | "next") => {
    const modifier = direction === "prev" ? -1 : 1;
    switch (viewType) {
      case "day":
        setCurrentDate(direction === "prev" ? subDays(currentDate, 1) : addDays(currentDate, 1));
        break;
      case "week":
        setCurrentDate(direction === "prev" ? subWeeks(currentDate, 1) : addWeeks(currentDate, 1));
        break;
      case "month":
        setCurrentDate(direction === "prev" ? subMonths(currentDate, 1) : addMonths(currentDate, 1));
        break;
      case "year":
        setCurrentDate(direction === "prev" ? subYears(currentDate, 1) : addYears(currentDate, 1));
        break;
    }
  };
  const getDateRangeLabel = () => {
    switch (viewType) {
      case "day":
        return format(currentDate, "EEEE d MMMM", {
          locale: nl
        });
      case "week":
        const weekStart = startOfWeek(currentDate, {
          weekStartsOn: 1
        });
        const weekEnd = endOfWeek(currentDate, {
          weekStartsOn: 1
        });
        return `Week ${getWeek(currentDate, {
          weekStartsOn: 1
        })} - ${format(weekStart, "d MMM", {
          locale: nl
        })} tot ${format(weekEnd, "d MMM yyyy", {
          locale: nl
        })}`;
      case "month":
        return format(currentDate, "MMMM yyyy", {
          locale: nl
        });
      case "year":
        return format(currentDate, "yyyy", {
          locale: nl
        });
    }
  };
  const weekDays = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];

  // List View - Shows all items in a chronological list
  const renderListView = () => {
    // Combine items from the fast grouped maps to avoid repeated parseISO
    const groupedItems: Record<string, {
      date: Date;
      items: CalendarItem[];
    }> = {};

    const addItemsFromMap = (map: Map<string, any[]>, type: "timeoff" | "task" | "dryice" | "gascylinder" | "ambulance") => {
      map.forEach((items, dateStr) => {
        if (!groupedItems[dateStr]) {
          groupedItems[dateStr] = {
            date: parseISO(dateStr),
            items: []
          };
        }
        items.forEach(item => {
          groupedItems[dateStr].items.push({ type, data: item } as CalendarItem);
        });
      });
    };

    if (showTimeOff) addItemsFromMap(requestsByDate, "timeoff");
    if (showTasks) addItemsFromMap(tasksByDate, "task");
    if (showDryIce) addItemsFromMap(dryIceByDate, "dryice");
    if (showGasCylinders) addItemsFromMap(gasCylinderByDate, "gascylinder");
    if (showAmbulance) addItemsFromMap(ambulanceByDate, "ambulance");

    const sortedGroups = Object.values(groupedItems).sort((a, b) => a.date.getTime() - b.date.getTime());
    if (sortedGroups.length === 0) {
      return <div className="text-center text-muted-foreground py-16 bg-muted/30 rounded-xl animate-fade-in">
        <List className="h-12 w-12 mx-auto mb-3 opacity-30" />
        <p className="font-medium">Geen items gevonden</p>
        <p className="text-sm opacity-70">Pas de filters aan om items te zien</p>
      </div>;
    }
    return <div className="space-y-4">
      {sortedGroups.map(({
        date,
        items
      }, groupIndex) => <motion.div key={format(date, "yyyy-MM-dd")} className="rounded-xl border border-border/50 overflow-hidden" initial={{
        opacity: 0,
        y: 20
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        duration: 0.3,
        delay: groupIndex * 0.05
      }}>
          {/* Date Header */}
          <div className={cn("px-4 py-3 flex items-center gap-3 font-medium", isToday(date) ? "bg-primary/10 text-primary" : "bg-muted/30 text-foreground")}>
            <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center text-lg font-bold", isToday(date) ? "bg-primary text-primary-foreground" : "bg-background border")}>
              {format(date, "d")}
            </div>
            <div>
              <div className="capitalize">{format(date, "EEEE", {
                locale: nl
              })}</div>
              <div className="text-xs text-muted-foreground">{format(date, "d MMMM yyyy", {
                locale: nl
              })}</div>
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold uppercase tracking-wider ml-2">
              Wk {getWeek(date, { weekStartsOn: 1 })}
            </Badge>
            {isToday(date) && <Badge variant="secondary" className="ml-auto text-xs">Vandaag</Badge>}
          </div>

          {/* Items for this date */}
          <div className="divide-y divide-border/50">
            {items.map((calendarItem, index) => {
              if (calendarItem.type === "timeoff") {
                const request = calendarItem.data;
                return <CalendarItemPreview key={`timeoff-${request.id}`} item={request} type="timeoff" side="right">
                  <motion.div initial={{
                    opacity: 0,
                    x: -20
                  }} animate={{
                    opacity: 1,
                    x: 0
                  }} transition={{
                    duration: 0.25,
                    delay: groupIndex * 0.05 + index * 0.03
                  }} onClick={e => handleItemClick(calendarItem, e)} className="p-4 hover:bg-muted/30 cursor-pointer transition-colors flex items-center gap-4">
                    <div className={cn("w-1 h-12 rounded-full", getTypeColor(request.type, request.status).split(" ")[0])} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Palmtree className="h-4 w-4 text-primary flex-shrink-0" />
                        <span className="font-medium truncate">{getEmployeeName(request)}</span>
                        <Badge variant="outline" className={cn("text-xs flex-shrink-0", getTypeColor(request.type, request.status))}>
                          {getLeaveTypeLabel(request)}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground flex items-center gap-2">
                        <span>{format(parseISO(request.start_date), "d MMM", {
                          locale: nl
                        })} — {format(parseISO(request.end_date), "d MMM", {
                          locale: nl
                        })}</span>
                        {request.day_part && request.day_part !== "full_day" && <span className="flex items-center gap-1 text-xs">
                          {request.day_part === "morning" ? <Sun className="h-3 w-3" /> : <Sunset className="h-3 w-3" />}
                          {getDayPartLabel(request.day_part)}
                        </span>}
                      </div>
                      {request.reason && <div className="text-xs text-muted-foreground/70 mt-1 truncate italic">{request.reason}</div>}
                    </div>
                    <div className={cn("w-2 h-2 rounded-full flex-shrink-0", getEmployeeColor(request.profile?.id || request.profile_id || request.user_id))} />
                  </motion.div>
                </CalendarItemPreview>;
              } else if (calendarItem.type === "task") {
                const task = calendarItem.data;
                return <ContextMenu key={`task-${task.id}`}>
                  <ContextMenuTrigger asChild>
                    <div>
                      <CalendarItemPreview item={task} type="task" side="right">
                        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: groupIndex * 0.05 + index * 0.03 }} onClick={e => handleItemClick(calendarItem, e)} className="p-4 hover:bg-muted/30 cursor-pointer transition-colors flex items-center gap-4">
                          <div className="w-1 h-12 rounded-full" style={{ backgroundColor: task.task_type?.color || "#888" }} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <ClipboardList className="h-4 w-4 text-blue-500 flex-shrink-0" />
                              <span className="font-medium truncate">{task.title || task.task_type?.name || "Taak"}</span>
                              <Badge variant="outline" className={cn("text-xs flex-shrink-0", getTaskStatusColor(task.status))}>
                                {task.status === "pending" ? "Te doen" : task.status === "in_progress" ? "Bezig" : "Voltooid"}
                              </Badge>
                              <Badge variant="outline" className={cn("text-xs flex-shrink-0", getTaskPriorityColor(task.priority))}>
                                {task.priority === "high" ? "Hoog" : task.priority === "medium" ? "Gemiddeld" : "Laag"}
                              </Badge>
                            </div>
                            <div className="text-sm text-muted-foreground flex items-center gap-2">
                              <span>{getEmployeeName(task)}</span>
                              {hasTimeInfo(task.start_time, task.end_time) && <span className="flex items-center gap-1 text-xs">
                                <Clock className="h-3 w-3" />
                                {formatTimeRange(task.start_time, task.end_time)}
                              </span>}
                            </div>
                          </div>
                          <div className={cn("w-2 h-2 rounded-full flex-shrink-0", getEmployeeColor(task.profile?.id || task.assigned_to))} />
                        </motion.div>
                      </CalendarItemPreview>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    {renderStatusContextMenuItems(task.status, taskStatuses, (s) => handleQuickTaskStatus(task, s))}
                  </ContextMenuContent>
                </ContextMenu>;
              } else if (calendarItem.type === "dryice") {
                const order = calendarItem.data;
                return <ContextMenu key={`dryice-${order.id}`}>
                  <ContextMenuTrigger asChild>
                    <div>
                      <DryIceOrderPreview order={order} side="right">
                        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: groupIndex * 0.05 + index * 0.03 }} draggable onDragStartCapture={(e: any) => handleDryIceDragStart(e, order)} onDragEndCapture={handleDragEnd} onClick={e => handleDryIceOrderClick(order, e)} className={cn("p-4 hover:bg-muted/30 cursor-pointer transition-colors flex items-center gap-4", draggedDryIceOrder?.id === order.id && "opacity-50 border-2 border-dashed border-cyan-500/50 bg-cyan-50/50")}>
                          <div className="w-1 h-12 rounded-full bg-cyan-500" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <Snowflake className="h-4 w-4 text-cyan-500 flex-shrink-0" />
                              <span className="font-medium truncate">{order.customer_name}</span>
                              <Badge variant="outline" className={cn("text-xs flex-shrink-0", getDryIceStatusColor(order.status))}>
                                {getDryIceStatusLabel(order.status)}
                              </Badge>
                            </div>
                            <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
                              <span>{order.quantity_kg} kg {order.product_type_info?.name || ""}</span>
                              {order.packaging_info && <span className="text-xs">• {order.packaging_info.name}</span>}
                              {order.packaging_info?.name?.toLowerCase().includes("container") && <span className="text-xs">• {order.container_has_wheels ? "Met wielen" : "Zonder wielen"}</span>}
                            </div>
                            {order.notes && <div className="text-xs text-muted-foreground/70 mt-1 truncate italic">{order.notes}</div>}
                          </div>
                          <div className="w-2 h-2 rounded-full flex-shrink-0 bg-cyan-500" />
                        </motion.div>
                      </DryIceOrderPreview>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickDryIceStatus(order, s))}
                  </ContextMenuContent>
                </ContextMenu>;
              } else if (calendarItem.type === "gascylinder") {
                const order = calendarItem.data;
                return <ContextMenu key={`gascylinder-${order.id}`}>
                  <ContextMenuTrigger asChild>
                    <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: groupIndex * 0.05 + index * 0.03 }} onClick={e => handleGasCylinderOrderClick(order, e)} className="p-4 hover:bg-muted/30 cursor-pointer transition-colors flex items-center gap-4">
                      <div className="w-1 h-12 rounded-full bg-orange-500" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <Cylinder className="h-4 w-4 text-orange-500 flex-shrink-0" />
                          <span className="font-medium truncate">{order.customer_name}</span>
                          {(order as any).series_id && (
                            <span className="text-cyan-500 flex-shrink-0" title="Herhalende order">
                              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
                            </span>
                          )}
                          <Badge variant="outline" className={cn("text-xs flex-shrink-0", getGasCylinderStatusColor(order.status))}>
                            {getGasCylinderStatusLabel(order.status)}
                          </Badge>
                        </div>
                        <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
                          <span>{order.cylinder_count}x {order.gas_type_info?.name || order.gas_type}</span>
                          <span className="text-xs">• {order.cylinder_size}</span>
                          <span className="text-xs">• {order.pressure} bar</span>
                        </div>
                        {order.notes && <div className="text-xs text-muted-foreground/70 mt-1 truncate italic">{order.notes}</div>}
                      </div>
                      <div className="w-2 h-2 rounded-full flex-shrink-0 bg-orange-500" />
                    </motion.div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickGasCylinderStatus(order, s))}
                  </ContextMenuContent>
                </ContextMenu>;
              } else if (calendarItem.type === "ambulance") {
                const trip = calendarItem.data;
                return <ContextMenu key={`ambulance-${trip.id}`}>
                  <ContextMenuTrigger asChild>
                    <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: groupIndex * 0.05 + index * 0.03 }} onClick={e => handleAmbulanceTripClick(trip, e)} className="p-4 hover:bg-muted/30 cursor-pointer transition-colors flex items-center gap-4">
                      <div className="w-1 h-12 rounded-full bg-red-500" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <Ambulance className="h-4 w-4 text-red-500 flex-shrink-0" />
                          <span className="font-medium truncate">Ambulance rit</span>
                          <Badge variant="outline" className={cn("text-xs flex-shrink-0", trip.status === "completed" ? "bg-success/80 text-success-foreground" : trip.status === "cancelled" ? "bg-muted text-muted-foreground" : "bg-red-500/80 text-white")}>
                            {trip.status === "completed" ? "Voltooid" : trip.status === "cancelled" ? "Geannuleerd" : "Gepland"}
                          </Badge>
                        </div>
                        <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
                          {(() => {
                            const parts: string[] = [];
                            if (trip.cylinders_2l_300_o2 > 0) parts.push(`${trip.cylinders_2l_300_o2}x 2L 300 O2`);
                            if (trip.cylinders_2l_200_o2 > 0) parts.push(`${trip.cylinders_2l_200_o2}x 2L 200 O2`);
                            if (trip.cylinders_1l_pindex_o2 > 0) parts.push(`${trip.cylinders_1l_pindex_o2}x 1L Pindex`);
                            if (trip.cylinders_5l_o2_integrated > 0) parts.push(`${trip.cylinders_5l_o2_integrated}x 5L O2`);
                            if (trip.cylinders_10l_o2_integrated > 0) parts.push(`${trip.cylinders_10l_o2_integrated}x 10L O2`);
                            if (trip.cylinders_5l_air_integrated > 0) parts.push(`${trip.cylinders_5l_air_integrated}x 5L Lucht`);
                            if (trip.cylinders_2l_air_integrated > 0) parts.push(`${trip.cylinders_2l_air_integrated}x 2L Lucht`);
                            return <span>{parts.join(" · ") || "Geen cilinders"}</span>;
                          })()}
                        </div>
                        {trip.customers.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            Klanten: {trip.customers.map(c => c.customer_name).join(", ")}
                          </div>
                        )}
                      </div>
                      <div className="w-2 h-2 rounded-full flex-shrink-0 bg-red-500" />
                    </motion.div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    {renderStatusContextMenuItems(trip.status, productionStatuses, (s) => handleQuickAmbulanceStatus(trip, s))}
                  </ContextMenuContent>
                </ContextMenu>;
              }
              return null;
            })}
          </div>
        </motion.div>)}
    </div>;
  };

  // Day View
  const renderDayView = () => {
    const dayRequests = getRequestsForDay(currentDate);
    const dayTasks = getTasksForDay(currentDate);
    const dayDryIceOrders = getDryIceOrdersForDay(currentDate);
    const dayGasCylinderOrders = getGasCylinderOrdersForDay(currentDate);
    const hasItems = dayRequests.length > 0 || dayTasks.length > 0 || dayDryIceOrders.length > 0 || dayGasCylinderOrders.length > 0;
    return <div className="space-y-4 animate-fade-in">
      <div className={cn("p-4 md:p-8 rounded-2xl border backdrop-blur-sm transition-all duration-300", isToday(currentDate) ? "ring-2 ring-primary/50 bg-gradient-to-br from-primary/5 to-primary/10 shadow-lg shadow-primary/10" : "bg-card/80 hover:bg-card")}>
        <div className="text-center mb-6">
          <div className="text-4xl md:text-6xl font-bold bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-transparent">
            {format(currentDate, "d")}
          </div>
          <div className="text-lg text-muted-foreground mt-1 capitalize">
            {format(currentDate, "EEEE", {
              locale: nl
            })}
          </div>
          <div className="text-xs text-muted-foreground/70 mt-1 uppercase tracking-wider">
            Week {getWeek(currentDate, { weekStartsOn: 1 })}
          </div>
        </div>

        {!hasItems ? <div className="text-center text-muted-foreground py-12 bg-muted/30 rounded-xl">
          <CalendarDays className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">Geen items gepland</p>
          <p className="text-sm opacity-70">voor deze dag</p>
        </div> : <div className="space-y-4">
          {/* Time Off Requests */}
          {dayRequests.length > 0 && <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Palmtree className="h-4 w-4" />
              <span>Verlof</span>
            </div>
            {dayRequests.map((request, index) => <CalendarItemPreview key={request.id} item={request} type="timeoff" side="right">
              <motion.div initial={{
                opacity: 0,
                y: 10
              }} animate={{
                opacity: 1,
                y: 0
              }} transition={{
                duration: 0.25,
                delay: index * 0.05
              }} onClick={e => handleItemClick({
                type: "timeoff",
                data: request
              }, e)} className={cn("p-4 rounded-xl text-sm transition-all duration-300 hover:scale-[1.02] hover:shadow-md cursor-pointer", getTypeColor(request.type, request.status))}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={cn("w-3 h-3 rounded-full ring-2 ring-white/30", getEmployeeColor(request.user_id))} />
                    <span className="font-semibold">{getEmployeeName(request)}</span>
                  </div>
                  {request.day_part && request.day_part !== "full_day" && <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/20 text-xs font-medium">
                    {request.day_part === "morning" ? <Sun className="h-3 w-3" /> : <Sunset className="h-3 w-3" />}
                    <span>{getDayPartLabel(request.day_part)}</span>
                  </div>}
                </div>
                <div className="font-medium mt-2 opacity-90">{getLeaveTypeLabel(request)}</div>
                <div className="text-xs opacity-75 mt-1">
                  {format(parseISO(request.start_date), "d MMM", {
                    locale: nl
                  })} — {format(parseISO(request.end_date), "d MMM", {
                    locale: nl
                  })}
                </div>
                {request.reason && <div className="text-xs opacity-60 mt-2 italic">{request.reason}</div>}
              </motion.div>
            </CalendarItemPreview>)}
          </div>}

          {/* Tasks */}
          {dayTasks.length > 0 && <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <ClipboardList className="h-4 w-4" />
              <span>Taken</span>
            </div>
            {dayTasks.map((task, index) => <ContextMenu key={task.id}>
              <ContextMenuTrigger asChild>
                <div>
                  <CalendarItemPreview item={task} type="task" side="right">
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: (dayRequests.length + index) * 0.05 }} onClick={e => handleItemClick({ type: "task", data: task }, e)} className={cn("p-4 rounded-xl text-sm transition-all duration-300 hover:scale-[1.02] hover:shadow-md border-l-4 cursor-pointer", getTaskStatusColor(task.status))}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className={cn("w-3 h-3 rounded-full ring-2 ring-white/30", getEmployeeColor(task.profile?.id || task.assigned_to))} />
                          <span className="font-semibold">{getEmployeeName(task)}</span>
                        </div>
                        {hasTimeInfo(task.start_time, task.end_time) && <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/20 text-xs font-medium">
                          <Clock className="h-3 w-3" />
                          <span>{formatTimeRange(task.start_time, task.end_time)}</span>
                        </div>}
                      </div>
                      <div className="font-medium mt-2">{task.title || task.task_type?.name || "Taak"}</div>
                      <div className="flex items-center gap-2 mt-2">
                        <Badge variant="outline" className={cn("text-xs", getTaskPriorityColor(task.priority))}>
                          {task.priority === "high" ? "Hoog" : task.priority === "medium" ? "Gemiddeld" : "Laag"}
                        </Badge>
                      </div>
                    </motion.div>
                  </CalendarItemPreview>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                {renderStatusContextMenuItems(task.status, taskStatuses, (s) => handleQuickTaskStatus(task, s))}
              </ContextMenuContent>
            </ContextMenu>)}
          </div>}

          {/* Dry Ice Orders */}
          {dayDryIceOrders.length > 0 && <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Snowflake className="h-4 w-4 text-cyan-500" />
              <span>Droogijs productie</span>
            </div>
            {dayDryIceOrders.map((order, index) => <ContextMenu key={order.id}>
              <ContextMenuTrigger asChild>
                <div>
                  <DryIceOrderPreview order={order} side="right">
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: (dayRequests.length + dayTasks.length + index) * 0.05 }} draggable onDragStartCapture={(e: any) => handleDryIceDragStart(e, order)} onDragEndCapture={handleDragEnd} onClick={e => handleDryIceOrderClick(order, e)} className={cn("p-4 rounded-xl text-sm transition-all duration-300 hover:scale-[1.02] hover:shadow-md cursor-pointer", getDryIceStatusColor(order.status), draggedDryIceOrder?.id === order.id && "opacity-50 border-2 border-dashed border-cyan-500/50")}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Snowflake className="w-4 h-4" />
                          <span className="font-semibold">{order.customer_name}</span>
                        </div>
                        <Badge variant="outline" className="text-xs bg-white/20">
                          {order.order_number}
                        </Badge>
                      </div>
                      <div className="font-medium mt-2">
                        {order.quantity_kg} kg {order.product_type_info?.name || ""}
                      </div>
                      {order.packaging_info && <div className="text-xs opacity-75 mt-1">
                        {order.packaging_info.name}
                        {order.packaging_info.name?.toLowerCase().includes("container") && <span> • {order.container_has_wheels ? "Met wielen" : "Zonder wielen"}</span>}
                      </div>}
                      {order.notes && <div className="text-xs opacity-60 mt-2 italic">{order.notes}</div>}
                    </motion.div>
                  </DryIceOrderPreview>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickDryIceStatus(order, s))}
              </ContextMenuContent>
            </ContextMenu>)}
          </div>}

          {/* Gas Cylinder Orders */}
          {dayGasCylinderOrders.length > 0 && <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Cylinder className="h-4 w-4 text-orange-500" />
              <span>Gascilinders</span>
            </div>
            {dayGasCylinderOrders.map((order, index) => <ContextMenu key={order.id}>
              <ContextMenuTrigger asChild>
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: (dayRequests.length + dayTasks.length + dayDryIceOrders.length + index) * 0.05 }} onClick={e => handleGasCylinderOrderClick(order, e)} className={cn("p-4 rounded-xl text-sm transition-all duration-300 hover:scale-[1.02] hover:shadow-md cursor-pointer", getGasCylinderStatusColor(order.status))}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Cylinder className="w-4 h-4" />
                      <span className="font-semibold">{order.customer_name}</span>
                    </div>
                    <Badge variant="outline" className="text-xs bg-white/20">
                      {order.order_number}
                    </Badge>
                  </div>
                  <div className="font-medium mt-2">
                    {order.cylinder_count}x {order.gas_type_info?.name || order.gas_type}
                  </div>
                  <div className="text-xs opacity-75 mt-1">
                    {order.pressure} bar • {order.cylinder_size}
                  </div>
                  {order.notes && <div className="text-xs opacity-60 mt-2 italic">{order.notes}</div>}
                </motion.div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickGasCylinderStatus(order, s))}
              </ContextMenuContent>
            </ContextMenu>)}
          </div>}
        </div>}
      </div>
    </div>;
  };

  // Week View
  const renderWeekView = () => {
    const weekStart = startOfWeek(currentDate, {
      weekStartsOn: 1
    });
    const weekEnd = endOfWeek(currentDate, {
      weekStartsOn: 1
    });
    const days = eachDayOfInterval({
      start: weekStart,
      end: weekEnd
    });
    const weekNumber = getWeek(weekStart, { weekStartsOn: 1 });
    return <div className="flex flex-col gap-2 animate-fade-in flex-1 min-h-0">
      <div className="grid grid-cols-[2.25rem_repeat(7,1fr)] gap-2 flex-shrink-0">
        <div className="text-center text-[10px] font-semibold py-2 uppercase tracking-wider text-muted-foreground/60">Wk</div>
        {days.map((day, index) => {
          const isWeekendDay = index >= 5;
          const isCurrentDay = isToday(day);
          return <div key={day.toISOString()} className={cn("text-center py-2 rounded-lg", isWeekendDay ? "bg-primary/5" : "")}>
            <div className={cn("text-[10px] font-semibold uppercase tracking-wider", isWeekendDay ? "text-primary/70" : "text-muted-foreground")}>
              {weekDays[index]}
            </div>
            <div className={cn("text-sm font-bold mt-0.5", isCurrentDay ? "text-primary" : "text-foreground")}>
              {format(day, "d MMM", { locale: nl })}
            </div>
          </div>;
        })}
      </div>
      <div className="grid grid-cols-[2.25rem_repeat(7,1fr)] gap-2 flex-1 min-h-0">
        <div className="flex items-start justify-center pt-2 text-xs font-bold text-muted-foreground/60">
          {weekNumber}
        </div>
        {days.map((day, index) => {
          const dayRequests = getRequestsForDay(day);
          const dayTasks = getTasksForDay(day);
          const dayDryIceOrders = getDryIceOrdersForDay(day);
          const dayGasCylinderOrders = getGasCylinderOrdersForDay(day);
          const dateStr = format(day, "yyyy-MM-dd");
          const dayAmbulanceTrips = showAmbulance ? (ambulanceByDate.get(dateStr) || []) : [];
          const allItems = [...dayRequests.map(r => ({
            type: 'timeoff' as const,
            item: r
          })), ...dayTasks.map(t => ({
            type: 'task' as const,
            item: t
          })), ...dayDryIceOrders.map(o => ({
            type: 'dryice' as const,
            item: o
          })), ...dayGasCylinderOrders.map(o => ({
            type: 'gascylinder' as const,
            item: o
          })), ...dayAmbulanceTrips.map(t => ({
            type: 'ambulance' as const,
            item: t
          }))];
          const isCurrentDay = isToday(day);
          const isDragOver = dragOverDate && isSameDay(dragOverDate, day);
          const isWeekendDay = isWeekend(day);
          return <div key={day.toISOString()} onClick={e => handleDayClick(day, e)} className={cn("p-3 rounded-xl border transition-all duration-300 hover:shadow-md flex flex-col flex-1 min-w-0 overflow-hidden", isWeekendDay ? "bg-primary/5 backdrop-blur-sm border-primary/20 hover:bg-primary/10" : "bg-card/80 backdrop-blur-sm border-border/50", isCurrentDay && "ring-2 ring-primary/50 bg-gradient-to-br from-primary/10 to-transparent shadow-lg shadow-primary/5", isDragOver && "ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30 scale-[1.02]", isAdmin && "cursor-pointer")} style={{
            animationDelay: `${index * 30}ms`
          }} onDragOver={e => handleDragOver(e, day)} onDragLeave={handleDragLeave} onDrop={e => handleDrop(e, day)}>
             <div className={cn("text-sm font-bold mb-1 flex items-center justify-center w-7 h-7 rounded-full", isCurrentDay ? "bg-primary text-primary-foreground" : "text-foreground")}>
              {format(day, "d")}
            </div>
            {/* Category summary badges */}
            {allItems.length > 0 && (
              <div className="flex flex-wrap gap-0.5 mb-1.5">
                {dayRequests.length > 0 && <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold bg-lime-100 text-lime-700 dark:bg-lime-900/40 dark:text-lime-300"><Palmtree className="w-2.5 h-2.5" />{dayRequests.length}</span>}
                {dayTasks.length > 0 && <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"><ClipboardList className="w-2.5 h-2.5" />{dayTasks.length}</span>}
                {dayDryIceOrders.length > 0 && <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300"><Snowflake className="w-2.5 h-2.5" />{dayDryIceOrders.length}</span>}
                {dayGasCylinderOrders.length > 0 && <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"><Cylinder className="w-2.5 h-2.5" />{dayGasCylinderOrders.length}</span>}
                {dayAmbulanceTrips.length > 0 && <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"><Ambulance className="w-2.5 h-2.5" />{dayAmbulanceTrips.length}</span>}
              </div>
            )}
            {/* Capacity indicator bar */}
            {allItems.length > 0 && (
              <div className="w-full h-1 rounded-full bg-muted/50 mb-1.5 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    allItems.length <= 2 ? "bg-emerald-500" : allItems.length <= 4 ? "bg-amber-500" : "bg-destructive"
                  )}
                  style={{ width: `${Math.min(allItems.length / 8 * 100, 100)}%` }}
                />
              </div>
            )}
            <div className="space-y-1.5 flex-1 overflow-y-auto">
              {allItems.map(entry => {
                if (entry.type === 'timeoff') {
                  const request = entry.item as RequestWithProfile;
                  return <CalendarItemPreview key={request.id} item={request} type="timeoff" side="bottom" align="start">
                    <div onClick={e => handleItemClick({
                      type: "timeoff",
                      data: request
                    }, e)} className={cn("text-xs px-2 py-1.5 rounded-lg truncate flex items-center gap-1.5 transition-transform hover:scale-105 cursor-pointer", getTypeColor(request.type, request.status))} title={`${getEmployeeName(request)} - ${getLeaveTypeLabel(request)}${request.day_part && request.day_part !== "full_day" ? ` (${getDayPartLabel(request.day_part)})` : ""}`}>
                      {request.day_part === "morning" ? <Sun className="w-3 h-3 shrink-0 text-amber-300" /> : request.day_part === "afternoon" ? <Sunset className="w-3 h-3 shrink-0" /> : <Palmtree className="w-3 h-3 shrink-0" />}
                      <span className="truncate font-medium">{getEmployeeName(request)} • {getLeaveTypeLabel(request)}</span>
                    </div>
                  </CalendarItemPreview>;
                } else if (entry.type === 'task') {
                  const task = entry.item as TaskWithProfile;
                  return <ContextMenu key={task.id}>
                    <ContextMenuTrigger asChild>
                      <div>
                        <CalendarItemPreview item={task} type="task" side="bottom" align="start">
                          <div draggable onDragStart={e => handleDragStart(e, task)} onDragEnd={handleDragEnd} onClick={e => handleItemClick({
                            type: "task",
                            data: task
                          }, e)} className={cn("text-xs px-2 py-1.5 rounded-lg truncate flex items-center gap-1.5 transition-all hover:scale-105 cursor-pointer group", getTaskStatusColor(task.status), draggedTask?.id === task.id && "opacity-50")} title={`${task.task_type?.name || "Taak"}${hasTimeInfo(task.start_time, task.end_time) ? ` (${formatTimeRange(task.start_time, task.end_time)})` : ""}`}>
                            {hasTimeInfo(task.start_time, task.end_time) ? <Clock className="w-3 h-3 shrink-0 opacity-70" /> : <GripVertical className="w-3 h-3 shrink-0 opacity-50 group-hover:opacity-100 cursor-grab" />}
                            <ClipboardList className="w-3 h-3 shrink-0" />
                            <span className="truncate font-medium">
                              {hasTimeInfo(task.start_time, task.end_time) && <span className="opacity-80 mr-1">{formatTimeRange(task.start_time, task.end_time)}</span>}
                              {task.title || task.task_type?.name || "Taak"}
                            </span>
                          </div>
                        </CalendarItemPreview>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      {renderStatusContextMenuItems(task.status, taskStatuses, (s) => handleQuickTaskStatus(task, s))}
                    </ContextMenuContent>
                  </ContextMenu>;
                } else if (entry.type === 'dryice') {
                  const order = entry.item as DryIceOrderWithDetails;
                  return <ContextMenu key={order.id}>
                    <ContextMenuTrigger asChild>
                      <div>
                        <DryIceOrderPreview order={order} side="bottom" align="start">
                          <div draggable onDragStart={(e: any) => handleDryIceDragStart(e, order)} onDragEnd={handleDragEnd} onClick={e => handleDryIceOrderClick(order, e)} className={cn("text-xs px-2 py-1.5 rounded-lg truncate flex items-center gap-1.5 transition-transform hover:scale-105 cursor-pointer bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 border border-cyan-500/30", draggedDryIceOrder?.id === order.id && "opacity-50")}>
                            <Snowflake className="w-3 h-3 shrink-0" />
                            <span className="truncate font-medium">{order.customer_name} • {order.quantity_kg}kg</span>
                          </div>
                        </DryIceOrderPreview>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickDryIceStatus(order, s))}
                    </ContextMenuContent>
                  </ContextMenu>;
                } else if (entry.type === 'gascylinder') {
                  const order = entry.item as GasCylinderOrderWithDetails;
                  return <ContextMenu key={order.id}>
                    <ContextMenuTrigger asChild>
                      <div onClick={e => handleGasCylinderOrderClick(order, e)} className={cn("text-xs px-2 py-1.5 rounded-lg truncate flex items-center gap-1.5 transition-transform hover:scale-105 cursor-pointer bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/30")}>
                        <Cylinder className="w-3 h-3 shrink-0" />
                        <span className="truncate font-medium">{order.customer_name} • {order.cylinder_count}x {order.cylinder_size} {order.gas_type_info?.name || order.gas_type}</span>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      {renderStatusContextMenuItems(order.status, productionStatuses, (s) => handleQuickGasCylinderStatus(order, s))}
                    </ContextMenuContent>
                  </ContextMenu>;
                } else if (entry.type === 'ambulance') {
                  const trip = entry.item as AmbulanceTripWithCustomers;
                  const tripParts: string[] = [];
                  if (trip.cylinders_2l_300_o2 > 0) tripParts.push(`${trip.cylinders_2l_300_o2}x 2L 300`);
                  if (trip.cylinders_2l_200_o2 > 0) tripParts.push(`${trip.cylinders_2l_200_o2}x 2L 200`);
                  if (trip.cylinders_1l_pindex_o2 > 0) tripParts.push(`${trip.cylinders_1l_pindex_o2}x 1L`);
                  if (trip.cylinders_5l_o2_integrated > 0) tripParts.push(`${trip.cylinders_5l_o2_integrated}x 5L`);
                  if (trip.cylinders_10l_o2_integrated > 0) tripParts.push(`${trip.cylinders_10l_o2_integrated}x 10L`);
                  if (trip.cylinders_5l_air_integrated > 0) tripParts.push(`${trip.cylinders_5l_air_integrated}x 5L L`);
                  if (trip.cylinders_2l_air_integrated > 0) tripParts.push(`${trip.cylinders_2l_air_integrated}x 2L L`);
                  const tripCustomerNames = trip.customers.map(c => c.customer_name).join(", ");
                  return <ContextMenu key={trip.id}>
                    <ContextMenuTrigger asChild>
                      <div onClick={e => handleAmbulanceTripClick(trip, e)} className={cn("text-xs px-2 py-1.5 rounded-lg flex flex-col gap-0.5 transition-transform hover:scale-105 cursor-pointer bg-red-500/20 text-red-700 dark:text-red-300 border border-red-500/30")}>
                        <div className="flex items-center gap-1.5">
                          <Ambulance className="w-3 h-3 shrink-0" />
                          <span className="truncate font-medium">{tripParts.join(" · ")}</span>
                        </div>
                        {tripCustomerNames && <span className="truncate text-red-600/70 dark:text-red-400/70 pl-[18px]">{tripCustomerNames}</span>}
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      {renderStatusContextMenuItems(trip.status, productionStatuses, (s) => handleQuickAmbulanceStatus(trip, s))}
                    </ContextMenuContent>
                  </ContextMenu>;
                }
                return null;
              })}
            </div>
          </div>;
        })}
      </div>
    </div>;
  };

  // Month View
  const renderMonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const calendarStart = startOfWeek(monthStart, {
      weekStartsOn: 1
    });
    const calendarEnd = endOfWeek(monthEnd, {
      weekStartsOn: 1
    });
    const days = eachDayOfInterval({
      start: calendarStart,
      end: calendarEnd
    });
    return <div className="space-y-3 animate-fade-in">
      <div className="grid grid-cols-[2rem_repeat(7,1fr)] gap-1">
        <div className="text-center text-[10px] font-semibold py-2 uppercase tracking-wider text-muted-foreground/50">Wk</div>
        {weekDays.map((day, index) => {
          const isWeekendDay = index >= 5;
          return <div key={day} className={cn("text-center text-xs font-semibold py-2 uppercase tracking-wider", isWeekendDay ? "text-primary/70 bg-primary/5 rounded-lg" : "text-muted-foreground")}>
            {day}
          </div>;
        })}
      </div>
      <div className="grid grid-cols-[2rem_repeat(7,1fr)] gap-1.5">
        {days.map((day, index) => {
          const dayOfWeek = getDay(day);
          // Monday = 1, so first col of each row
          const isMonday = dayOfWeek === 1;
          const weekNumber = isMonday ? getWeek(day, { weekStartsOn: 1 }) : null;
          const dayRequests = getRequestsForDay(day);
          const dayTasks = getTasksForDay(day);
          const dayDryIceOrders = getDryIceOrdersForDay(day);
          const allItems = [...dayRequests.map(r => ({
            type: 'timeoff' as const,
            item: r
          })), ...dayTasks.map(t => ({
            type: 'task' as const,
            item: t
          })), ...dayDryIceOrders.map(o => ({
            type: 'dryice' as const,
            item: o
          }))];
          const isCurrentMonth = isSameMonth(day, currentDate);
          const isCurrentDay = isToday(day);
          const isDragOver = dragOverDate && isSameDay(dragOverDate, day);
          const isWeekendDay = isWeekend(day);
          return <React.Fragment key={day.toISOString()}>
            {/* Week number cell at the start of each row */}
            {weekNumber !== null && (
              <div className="flex items-start justify-center pt-2 text-[10px] font-bold text-muted-foreground/50">
                {weekNumber}
              </div>
            )}
            <div onClick={e => isCurrentMonth && handleDayClick(day, e)} className={cn("min-h-[90px] p-2 rounded-xl border transition-all duration-200", isCurrentMonth ? isWeekendDay ? "bg-primary/5 backdrop-blur-sm border-primary/20 hover:bg-primary/10 hover:shadow-sm" : "bg-card/80 backdrop-blur-sm border-border/50 hover:bg-card hover:shadow-sm" : "bg-muted/20 border-transparent opacity-50", isCurrentDay && "ring-2 ring-primary/50 bg-gradient-to-br from-primary/10 to-transparent", isDragOver && "ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30 scale-[1.02]", isCurrentMonth && isAdmin && "cursor-pointer")} onDragOver={e => handleDragOver(e, day)} onDragLeave={handleDragLeave} onDrop={e => handleDrop(e, day)}>
              <div className={cn("text-xs font-bold mb-1 flex items-center justify-center w-6 h-6 rounded-full transition-colors", isCurrentDay ? "bg-primary text-primary-foreground" : isCurrentMonth ? "text-foreground" : "text-muted-foreground/50")}>
                {format(day, "d")}
              </div>
              {/* Capacity bar */}
              {allItems.length > 0 && isCurrentMonth && (
                <div className="w-full h-0.5 rounded-full bg-muted/50 mb-1 overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      allItems.length <= 2 ? "bg-emerald-500" : allItems.length <= 4 ? "bg-amber-500" : "bg-destructive"
                    )}
                    style={{ width: `${Math.min(allItems.length / 6 * 100, 100)}%` }}
                  />
                </div>
              )}
              <div className="space-y-1 max-h-[120px] overflow-y-auto">
                {allItems.map(entry => {
                  if (entry.type === 'timeoff') {
                    const request = entry.item as RequestWithProfile;
                    return <CalendarItemPreview key={request.id} item={request} type="timeoff" side="right" align="start">
                      <div onClick={e => handleItemClick({
                        type: "timeoff",
                        data: request
                      }, e)} className={cn("text-[10px] px-1.5 py-1 rounded-md truncate flex items-center gap-1 transition-transform hover:scale-105 cursor-pointer", getTypeColor(request.type, request.status))}>
                        {request.day_part === "morning" ? <Sun className="w-2.5 h-2.5 shrink-0" /> : request.day_part === "afternoon" ? <Sunset className="w-2.5 h-2.5 shrink-0" /> : <Palmtree className="w-2.5 h-2.5 shrink-0" />}
                        <span className="truncate font-medium">{getEmployeeName(request)} • {getLeaveTypeLabel(request)}</span>
                      </div>
                    </CalendarItemPreview>;
                  } else if (entry.type === 'task') {
                    const task = entry.item as TaskWithProfile;
                    return <CalendarItemPreview key={task.id} item={task} type="task" side="right" align="start">
                      <div draggable onDragStart={e => handleDragStart(e, task)} onDragEnd={handleDragEnd} onClick={e => handleItemClick({
                        type: "task",
                        data: task
                      }, e)} className={cn("text-[10px] px-1.5 py-1 rounded-md truncate flex items-center gap-1 transition-all hover:scale-105 cursor-pointer group", getTaskStatusColor(task.status), draggedTask?.id === task.id && "opacity-50")}>
                        {hasTimeInfo(task.start_time, task.end_time) ? <Clock className="w-2.5 h-2.5 shrink-0 opacity-70" /> : <GripVertical className="w-2.5 h-2.5 shrink-0 opacity-50 group-hover:opacity-100 cursor-grab" />}
                        <ClipboardList className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate font-medium">
                          {hasTimeInfo(task.start_time, task.end_time) && <span className="opacity-80 mr-0.5">{formatTimeRange(task.start_time, task.end_time)}</span>}
                          {task.task_type?.name || "Taak"}
                        </span>
                      </div>
                    </CalendarItemPreview>;
                  } else if (entry.type === 'dryice') {
                    const order = entry.item as DryIceOrderWithDetails;
                    return <DryIceOrderPreview key={order.id} order={order} side="bottom" align="start">
                      <div draggable onDragStart={(e: any) => handleDryIceDragStart(e, order)} onDragEnd={handleDragEnd} onClick={e => handleDryIceOrderClick(order, e)} className={cn("text-[10px] px-1.5 py-1 rounded-md truncate flex items-center gap-1 transition-transform hover:scale-105 cursor-pointer bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30", draggedDryIceOrder?.id === order.id && "opacity-50")}>
                        <Snowflake className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate font-medium">{order.customer_name} • {order.quantity_kg}kg</span>
                      </div>
                    </DryIceOrderPreview>;
                  }
                  return null;
                })}
              </div>
            </div>
          </React.Fragment>;
        })}
      </div>
    </div>;
  };

  // Year View
  const renderYearView = () => {
    const yearStart = startOfYear(currentDate);
    const yearEnd = endOfYear(currentDate);
    const months = eachMonthOfInterval({
      start: yearStart,
      end: yearEnd
    });
    return <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 animate-fade-in">
      {months.map((month, index) => {
        const monthStart = startOfMonth(month);
        const monthEnd = endOfMonth(month);
        const monthDays = eachDayOfInterval({
          start: monthStart,
          end: monthEnd
        });
        
        const monthRequests = showTimeOff ? monthDays.flatMap(day => getRequestsForDay(day)).filter((r, i, arr) => arr.findIndex(x => x.id === r.id) === i) : [];
        const monthTasks = showTasks ? monthDays.flatMap(day => getTasksForDay(day)).filter((t, i, arr) => arr.findIndex(x => x.id === t.id) === i) : [];
        const monthDryIceOrders = showDryIce ? monthDays.flatMap(day => getDryIceOrdersForDay(day)).filter((o, i, arr) => arr.findIndex(x => x.id === o.id) === i) : [];
        
        const totalItems = monthRequests.length + monthTasks.length + monthDryIceOrders.length;
        const isCurrentMonth = isSameMonth(month, new Date());
        return <Card key={month.toISOString()} className={cn("cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl border-border/50 bg-card/80 backdrop-blur-sm overflow-hidden group", isCurrentMonth && "ring-2 ring-primary/50 shadow-lg shadow-primary/10")} onClick={() => {
          setCurrentDate(month);
          setViewType("month");
        }} style={{
          animationDelay: `${index * 40}ms`
        }}>
          <div className={cn("h-1 w-full transition-all duration-300", isCurrentMonth ? "gradient-primary" : "bg-border group-hover:bg-primary/50")} />
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-base font-semibold capitalize">
              {format(month, "MMMM", {
                locale: nl
              })}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {totalItems === 0 ? <div className="text-xs text-muted-foreground italic">Geen items gepland</div> : <div className="space-y-1.5">
              {monthRequests.slice(0, 1).map(request => <Badge key={request.id} variant="secondary" className={cn("text-[10px] px-2 py-0.5 font-medium flex items-center gap-1 w-fit", getTypeColor(request.type, request.status))}>
                <Palmtree className="w-2.5 h-2.5" />
                {getLeaveTypeLabel(request)}
              </Badge>)}
              {monthTasks.slice(0, 1).map(task => <Badge key={task.id} variant="secondary" className={cn("text-[10px] px-2 py-0.5 font-medium flex items-center gap-1 w-fit", getTaskStatusColor(task.status))}>
                <ClipboardList className="w-2.5 h-2.5" />
                {(task.task_type?.name || "Taak").substring(0, 15)}{(task.task_type?.name || "Taak").length > 15 ? '...' : ''}
              </Badge>)}
              {monthDryIceOrders.slice(0, 1).map(order => <Badge key={order.id} variant="secondary" className="text-[10px] px-2 py-0.5 font-medium flex items-center gap-1 w-fit bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30">
                <Snowflake className="w-2.5 h-2.5" />
                {order.customer_name.substring(0, 12)}{order.customer_name.length > 12 ? '...' : ''}
              </Badge>)}
              {totalItems > 3 && <div className="text-xs text-primary font-semibold">
                +{totalItems - 3} meer
              </div>}
            </div>}
          </CardContent>
        </Card>;
      })}
    </div>;
  };
  return <div className="flex-1 flex flex-col bg-card/90 backdrop-blur-xl overflow-hidden">
    {/* Sticky Header */}
    <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-xl">
      {/* Decorative gradient bar */}
      <div className="h-1 w-full gradient-primary" />

      <div className="px-4 py-4 border-b border-border/50">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-3 text-xl font-bold">
                <div className="p-2 rounded-xl bg-primary/10">
                  <CalendarDays className="h-5 w-5 text-primary" />
                </div>
                Kalenderoverzicht
              </CardTitle>
              <CardDescription className="mt-1.5 text-muted-foreground">
                Bekijk alle verlofaanvragen en taken van het team
              </CardDescription>
            </div>

            {/* Show/Hide Toggle - Desktop */}
            <div className="hidden md:flex items-center gap-4 p-2 rounded-lg bg-muted/30 border border-border/50">
              <div className="flex items-center gap-2">
                <Checkbox id="showTimeOff" checked={showTimeOff} onCheckedChange={checked => setShowTimeOff(checked as boolean)} />
                <label htmlFor="showTimeOff" className="text-sm font-medium cursor-pointer flex items-center gap-1.5">
                  <Palmtree className="h-3.5 w-3.5 text-lime-800" />
                  Verlof
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="showTasks" checked={showTasks} onCheckedChange={checked => setShowTasks(checked as boolean)} />
                <label htmlFor="showTasks" className="text-sm font-medium cursor-pointer flex items-center gap-1.5">
                  <ClipboardList className="h-3.5 w-3.5 text-blue-500" />
                  Taken
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="showDryIce" checked={showDryIce} onCheckedChange={checked => setShowDryIce(checked as boolean)} />
                <label htmlFor="showDryIce" className="text-sm font-medium cursor-pointer flex items-center gap-1.5">
                  <Snowflake className="h-3.5 w-3.5 text-cyan-500" />
                  Droogijs
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="showGasCylinders" checked={showGasCylinders} onCheckedChange={checked => setShowGasCylinders(checked as boolean)} />
                <label htmlFor="showGasCylinders" className="text-sm font-medium cursor-pointer flex items-center gap-1.5">
                  <Cylinder className="h-3.5 w-3.5 text-orange-500" />
                  Gascilinders
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="showAmbulance" checked={showAmbulance} onCheckedChange={checked => setShowAmbulance(checked as boolean)} />
                <label htmlFor="showAmbulance" className="text-sm font-medium cursor-pointer flex items-center gap-1.5">
                  <Ambulance className="h-3.5 w-3.5 text-red-500" />
                  Ambulance
                </label>
              </div>
            </div>

            {/* Show/Hide Toggle - Mobile: compact chips */}
            <div className="flex md:hidden flex-wrap gap-1.5">
              {[
                { id: "showTimeOff-m", checked: showTimeOff, onChange: setShowTimeOff, icon: <Palmtree className="h-3 w-3" />, label: "Verlof", activeClass: "bg-lime-100 border-lime-400 text-lime-800 dark:bg-lime-900/40 dark:border-lime-600 dark:text-lime-300" },
                { id: "showTasks-m", checked: showTasks, onChange: setShowTasks, icon: <ClipboardList className="h-3 w-3" />, label: "Taken", activeClass: "bg-blue-100 border-blue-400 text-blue-800 dark:bg-blue-900/40 dark:border-blue-600 dark:text-blue-300" },
                { id: "showDryIce-m", checked: showDryIce, onChange: setShowDryIce, icon: <Snowflake className="h-3 w-3" />, label: "Droogijs", activeClass: "bg-cyan-100 border-cyan-400 text-cyan-800 dark:bg-cyan-900/40 dark:border-cyan-600 dark:text-cyan-300" },
                { id: "showGasCylinders-m", checked: showGasCylinders, onChange: setShowGasCylinders, icon: <Cylinder className="h-3 w-3" />, label: "Gas", activeClass: "bg-orange-100 border-orange-400 text-orange-800 dark:bg-orange-900/40 dark:border-orange-600 dark:text-orange-300" },
                { id: "showAmbulance-m", checked: showAmbulance, onChange: setShowAmbulance, icon: <Ambulance className="h-3 w-3" />, label: "Ambu", activeClass: "bg-red-100 border-red-400 text-red-800 dark:bg-red-900/40 dark:border-red-600 dark:text-red-300" },
              ].map(filter => (
                <button
                  key={filter.id}
                  onClick={() => filter.onChange(!filter.checked)}
                  className={cn(
                    "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all duration-200",
                    filter.checked
                      ? filter.activeClass
                      : "bg-muted/30 border-border/50 text-muted-foreground opacity-60"
                  )}
                >
                  {filter.icon}
                  {filter.label}
                </button>
              ))}
            </div>

            {/* Mobile View Toggle */}
            <div className="md:hidden">
              <ToggleGroup type="single" value={viewType} onValueChange={value => value && setViewType(value as ViewType)} className="bg-muted/50 p-1 rounded-xl border border-border/50">
                <ToggleGroupItem value="day" aria-label="Dagweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <CalendarDays className="h-4 w-4 mr-1.5" />
                  Dag
                </ToggleGroupItem>
                <ToggleGroupItem value="list" aria-label="Lijstweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <List className="h-4 w-4 mr-1.5" />
                  Lijst
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="hidden md:block">
              <ToggleGroup type="single" value={viewType} onValueChange={value => value && setViewType(value as ViewType)} className="bg-muted/50 p-1 rounded-xl border border-border/50">
                <ToggleGroupItem value="list" aria-label="Lijstweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <List className="h-4 w-4 mr-1.5" />
                  Lijst
                </ToggleGroupItem>
                <ToggleGroupItem value="day" aria-label="Dagweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <CalendarDays className="h-4 w-4 mr-1.5" />
                  Dag
                </ToggleGroupItem>
                <ToggleGroupItem value="week" aria-label="Weekweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <Grid3X3 className="h-4 w-4 mr-1.5" />
                  Week
                </ToggleGroupItem>
                <ToggleGroupItem value="month" aria-label="Maandweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <CalendarIcon className="h-4 w-4 mr-1.5" />
                  Maand
                </ToggleGroupItem>
                <ToggleGroupItem value="year" aria-label="Jaarweergave" className="text-xs px-3 rounded-lg transition-all data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-md data-[state=on]:shadow-primary/25">
                  <LayoutGrid className="h-4 w-4 mr-1.5" />
                  Jaar
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>

        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between mt-6 p-3 rounded-xl bg-muted/30 border border-border/50">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg hover:bg-background" onClick={() => navigate("prev")}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => {
              setCurrentDate(new Date());
              if (viewType === 'list') setViewType('day');
            }} className="text-xs font-medium border-primary/30 text-primary hover:bg-primary/10">
              Vandaag
            </Button>
          </div>
          <span className="text-base font-semibold capitalize text-foreground">
            {getDateRangeLabel()}
          </span>
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg hover:bg-background" onClick={() => navigate("next")}>
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>
    </div>

    <div className="flex-1 flex flex-col overflow-auto px-4 pb-4">
      {/* Expiring Series Banner */}
      {expiringSeries.length > 0 && (
        <div className="mb-4 space-y-2">
          {expiringSeries.map((series) => (
            <div
              key={`${series.type}-${series.seriesId}`}
              className="flex items-center gap-3 p-3 rounded-lg border border-warning/50 bg-warning/10"
            >
              <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {series.type === "task" && <ClipboardList className="h-3.5 w-3.5 inline mr-1.5 text-blue-500" />}
                  {series.type === "dryice" && <Snowflake className="h-3.5 w-3.5 inline mr-1.5 text-cyan-500" />}
                  {series.type === "gascylinder" && <Cylinder className="h-3.5 w-3.5 inline mr-1.5 text-orange-500" />}
                  {series.type === "ambulance" && <Ambulance className="h-3.5 w-3.5 inline mr-1.5 text-destructive" />}
                  {series.label}
                </p>
                <p className="text-xs text-muted-foreground">
                  Reeks eindigt op {format(parseISO(series.lastDate), "d MMM yyyy", { locale: nl })} · {series.itemCount} items · elke {series.interval === 1 ? "week" : "2 weken"}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5 border-warning/50 hover:bg-warning/20"
                disabled={extendingSeriesId === series.seriesId}
                onClick={() => handleExtendSeries(series)}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", extendingSeriesId === series.seriesId && "animate-spin")} />
                {extendingSeriesId === series.seriesId ? "Bezig..." : "Verleng 1 jaar"}
              </Button>
            </div>
          ))}
        </div>
      )}
      {loading ? <div className="flex-1 py-4">
        <CalendarSkeleton className="h-full" />
      </div> : <FadeIn show={!loading} className="flex-1 flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div key={viewType} initial={{
            opacity: 0,
            y: 20,
            scale: 0.98
          }} animate={{
            opacity: 1,
            y: 0,
            scale: 1
          }} exit={{
            opacity: 0,
            y: -20,
            scale: 0.98
          }} transition={{
            duration: 0.3,
            ease: [0.4, 0, 0.2, 1]
          }} className="flex-1 flex flex-col">
            {viewType === "list" && renderListView()}
            {viewType === "day" && renderDayView()}
            {viewType === "week" && renderWeekView()}
            {viewType === "month" && renderMonthView()}
            {viewType === "year" && renderYearView()}
          </motion.div>
        </AnimatePresence>
      </FadeIn>}
    </div>

    {/* Calendar Item Dialog */}
    <CalendarItemDialog item={selectedItem && selectedItem.type !== "dryice" ? selectedItem as {
      type: "timeoff";
      data: RequestWithProfile;
    } | {
      type: "task";
      data: TaskWithProfile;
    } : null} open={dialogOpen && selectedItem?.type !== "dryice"} onOpenChange={handleCalendarDialogOpenChange} onUpdate={handleDialogUpdate} isAdmin={isAdmin} profiles={profiles} timeOffTypes={timeOffTypes} />

    {/* Dry Ice Order Dialog */}
    <DryIceOrderDialog order={selectedDryIceOrder} open={dryIceDialogOpen} onOpenChange={setDryIceDialogOpen} onUpdate={handleDialogUpdate} isAdmin={isAdmin} productTypes={dryIceProductTypes} packagingOptions={dryIcePackaging} />

    {/* Gas Cylinder Order Dialog */}
    <GasCylinderOrderDialog
      order={selectedGasCylinderOrder ? {
        ...selectedGasCylinderOrder,
        gas_type_ref: selectedGasCylinderOrder.gas_type_info ? {
          id: selectedGasCylinderOrder.gas_type_info.id,
          name: selectedGasCylinderOrder.gas_type_info.name,
          color: selectedGasCylinderOrder.gas_type_info.color,
        } : null,
      } : null}
      open={gasCylinderDialogOpen}
      onOpenChange={setGasCylinderDialogOpen}
      onUpdate={handleDialogUpdate}
      isAdmin={isAdmin}
    />

    {/* Create Menu Dialog */}
    <Dialog open={showCreateMenu} onOpenChange={setShowCreateMenu}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-primary" />
            Nieuw item aanmaken
          </DialogTitle>
          <DialogDescription>
            Wat wil je aanmaken voor {createDate ? format(createDate, "d MMMM yyyy", {
              locale: nl
            }) : "deze dag"}?
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-4">
          <Button variant="outline" className="h-24 flex flex-col items-center justify-center gap-2 hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-blue-950/30" onClick={handleCreateTask}>
            <ClipboardList className="h-8 w-8 text-blue-500" />
            <span className="font-medium">Taak</span>
          </Button>
          <Button variant="outline" className="h-24 flex flex-col items-center justify-center gap-2 hover:bg-primary/5 hover:border-primary/30" onClick={handleCreateLeave}>
            <Palmtree className="h-8 w-8 text-primary" />
            <span className="font-medium">Verlof</span>
          </Button>
          <Button variant="outline" className="h-24 flex flex-col items-center justify-center gap-2 hover:bg-cyan-50 hover:border-cyan-300 dark:hover:bg-cyan-950/30" onClick={handleCreateDryIce}>
            <Snowflake className="h-8 w-8 text-cyan-500" />
            <span className="font-medium">Droogijs</span>
          </Button>
          <Button variant="outline" className="h-24 flex flex-col items-center justify-center gap-2 hover:bg-orange-50 hover:border-orange-300 dark:hover:bg-orange-950/30" onClick={handleCreateGasCylinder}>
            <Cylinder className="h-8 w-8 text-orange-500" />
            <span className="font-medium">Cilindervulling</span>
          </Button>
          <Button variant="outline" className="h-24 flex flex-col items-center justify-center gap-2 hover:bg-red-50 hover:border-red-300 dark:hover:bg-red-950/30" onClick={handleCreateAmbulance}>
            <Ambulance className="h-8 w-8 text-red-500" />
            <span className="font-medium">Ambulance</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    {/* Create Task Dialog */}
    <CreateTaskDialog open={createTaskDialogOpen} onOpenChange={setCreateTaskDialogOpen} onCreate={handleTaskCreated} initialDate={createDate} profiles={profiles} currentUserId={currentUserId} />

    {/* Create Leave Request Dialog */}
    <CreateLeaveRequestDialog open={createLeaveDialogOpen} onOpenChange={setCreateLeaveDialogOpen} onCreate={handleLeaveRequestCreated} initialDate={createDate} profiles={profiles} currentUserId={currentUserId} currentProfileId={currentProfileId} isAdmin={isAdmin} />

    {/* Create Dry Ice Order Dialog */}
    <CreateDryIceOrderCalendarDialog open={createDryIceDialogOpen} onOpenChange={setCreateDryIceDialogOpen} onCreate={handleDryIceOrderCreated} initialDate={createDate} />

    {/* Create Gas Cylinder Order Dialog */}
    <CreateGasCylinderOrderDialog open={createGasCylinderDialogOpen} onOpenChange={setCreateGasCylinderDialogOpen} onCreated={handleGasCylinderOrderCreated} initialDate={createDate} />

    {/* Create Ambulance Trip Dialog */}
    <CreateAmbulanceTripDialog open={createAmbulanceDialogOpen} onOpenChange={setCreateAmbulanceDialogOpen} onCreate={handleAmbulanceTripCreated} initialDate={createDate} />

    {/* Ambulance Trip Dialog */}
    <AmbulanceTripDialog trip={selectedAmbulanceTrip} open={ambulanceTripDialogOpen} onOpenChange={setAmbulanceTripDialogOpen} onUpdate={handleDialogUpdate} isAdmin={isAdmin} />

    <AlertDialog open={moveSeriesDialogOpen} onOpenChange={setMoveSeriesDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Herhalende order verplaatsen</AlertDialogTitle>
          <AlertDialogDescription>
            Dit is een herhalende order. Wil je alleen deze order verplaatsen of de hele reeks?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => {
            setMoveSeriesDialogOpen(false);
            setDraggedSeriesOrder(null);
            setMoveSeriesTargetDate(null);
          }}>Annuleren</AlertDialogCancel>
          <AlertDialogAction onClick={() => handleMoveSeries('single')}>Alleen deze</AlertDialogAction>
          <AlertDialogAction onClick={() => handleMoveSeries('series')}>Hele reeks</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}