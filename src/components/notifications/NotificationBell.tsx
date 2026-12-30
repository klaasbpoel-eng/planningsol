import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import type { Database } from "@/integrations/supabase/types";
import { EmptyState } from "@/components/ui/empty-state";

type Notification = Pick<
  Database["public"]["Tables"]["notifications"]["Row"],
  "id" | "user_id" | "title" | "message" | "link" | "is_read" | "created_at"
>;
type FilterTab = "all" | "unread";

const NOTIFICATIONS_QUERY_KEY = ["notifications"] as const;

async function fetchNotificationsQuery(): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, user_id, title, message, link, is_read, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("Error fetching notifications:", error);
    return [];
  }
  return (data as Notification[]) || [];
}

export function NotificationBell({ variant = "header" }: { variant?: "default" | "header" } = {}) {
  const [open, setOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: notifications = [], isLoading: loading } = useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEY,
    queryFn: fetchNotificationsQuery,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });

  const unreadCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.is_read ? 0 : 1), 0),
    [notifications],
  );

  const filteredNotifications = useMemo(() => {
    if (filterTab === "unread") return notifications.filter((n) => !n.is_read);
    return notifications;
  }, [notifications, filterTab]);

  const markAsRead = async (id: string) => {
    const previous = queryClient.getQueryData<Notification[]>(NOTIFICATIONS_QUERY_KEY);
    queryClient.setQueryData<Notification[]>(NOTIFICATIONS_QUERY_KEY, (old = []) =>
      old.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    );
    try {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id);
      if (error) throw error;
    } catch (error) {
      console.error("Error marking notification as read:", error);
      if (previous) queryClient.setQueryData(NOTIFICATIONS_QUERY_KEY, previous);
    }
  };

  const markAllAsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    const previous = queryClient.getQueryData<Notification[]>(NOTIFICATIONS_QUERY_KEY);
    queryClient.setQueryData<Notification[]>(NOTIFICATIONS_QUERY_KEY, (old = []) =>
      old.map((n) => ({ ...n, is_read: true })),
    );
    try {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .in("id", unreadIds);
      if (error) throw error;
    } catch (error) {
      console.error("Error marking all as read:", error);
      if (previous) queryClient.setQueryData(NOTIFICATIONS_QUERY_KEY, previous);
    }
  };

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.is_read) {
      markAsRead(notification.id);
    }
    if (notification.link) {
      navigate(notification.link);
      setOpen(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={unreadCount > 0 ? `Meldingen (${unreadCount} ongelezen)` : "Meldingen"}
          className={cn(
            "relative h-8 w-8 p-0 transition-colors duration-150",
            variant === "header"
              ? "text-[#565656] hover:bg-muted hover:text-[#1c4a81] dark:text-white/85 dark:hover:bg-white/12 dark:hover:text-white"
              : "text-primary hover:bg-primary/10 hover:text-primary"
          )}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#95124B] text-[10px] font-bold text-white ring-2 ring-white dark:ring-[#0b1828]">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between border-b p-3">
          <h4 className="font-semibold">Meldingen</h4>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={markAllAsRead}
              className="h-8 text-xs"
            >
              <CheckCheck className="h-3 w-3 mr-1" />
              Alles gelezen
            </Button>
          )}
        </div>

        {/* Filter tabs */}
        <div className="flex border-b px-3">
          <button
            onClick={() => setFilterTab("all")}
            className={cn(
              "px-3 py-2 text-sm font-medium border-b-2 transition-colors -mb-px",
              filterTab === "all"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            Alles
          </button>
          <button
            onClick={() => setFilterTab("unread")}
            className={cn(
              "px-3 py-2 text-sm font-medium border-b-2 transition-colors -mb-px flex items-center gap-1.5",
              filterTab === "unread"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            Ongelezen
            {unreadCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold px-1">
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        <ScrollArea className="h-[300px]">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            </div>
          ) : filteredNotifications.length === 0 ? (
            <EmptyState
              variant="notifications"
              size="sm"
            />
          ) : (
            <div className="divide-y">
              {filteredNotifications.map((notification) => (
                <div
                  key={notification.id}
                  onClick={() => handleNotificationClick(notification)}
                  className={cn(
                    "p-3 cursor-pointer transition-colors hover:bg-muted/50",
                    !notification.is_read && "bg-primary/5"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        "mt-1 h-2 w-2 rounded-full shrink-0",
                        notification.is_read ? "bg-muted" : "bg-primary"
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{notification.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {notification.message}
                      </p>
                      <p className="text-xs text-muted-foreground/70 mt-1">
                        {formatDistanceToNow(new Date(notification.created_at), {
                          addSuffix: true,
                          locale: nl,
                        })}
                      </p>
                    </div>
                    {!notification.is_read && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Markeer melding als gelezen"
                        title="Markeer als gelezen"
                        className="h-6 w-6 p-0 shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(notification.id);
                        }}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
