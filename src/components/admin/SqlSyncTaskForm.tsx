import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

export type SyncStrategyType = "upsert" | "hardSync" | "incremental" | "append";

const formSchema = z
  .object({
    name: z.string().min(2, "Vul een naam in van minstens 2 karakters."),
    source_query: z.string().min(10, "De SQL-query is te kort."),
    destination_table: z.string().min(2, "Vul een geldige Supabase-doeltabel in."),
    primary_key_column: z.string().optional().default(""),
    interval_minutes: z.coerce
      .number()
      .min(0, "Gebruik 0 voor handmatig of een positief aantal minuten.")
      .default(0),
    sync_strategy: z.enum(["upsert", "hardSync", "incremental", "append"]).default("upsert"),
    watermark_column: z.string().optional().default(""),
    is_active: z.boolean().default(true),
  })
  .superRefine((vals, ctx) => {
    if (vals.sync_strategy === "hardSync" && !vals.primary_key_column?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["primary_key_column"],
        message: "Een Primary Key is verplicht bij Hard Sync.",
      });
    }
    if (vals.sync_strategy === "incremental" && !vals.watermark_column?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["watermark_column"],
        message: "Vul een watermark-kolom in voor incrementele synchronisatie.",
      });
    }
  });

export type SqlSyncTask = z.infer<typeof formSchema> & {
  id?: string;
  hard_sync?: boolean;
  updated_at?: string;
  last_sync_time?: string;
  raw_query_data?: Record<string, unknown>;
};

interface SqlSyncTaskFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  task?: SqlSyncTask;
}

const DEFAULT_VALUES: z.infer<typeof formSchema> = {
  name: "",
  source_query: "SELECT *\nFROM MijnTabel\nWHERE Datum >= GETDATE()-30",
  destination_table: "",
  primary_key_column: "",
  interval_minutes: 0,
  sync_strategy: "upsert",
  watermark_column: "",
  is_active: true,
};

export function SqlSyncTaskForm({ open, onOpenChange, onSuccess, task }: SqlSyncTaskFormProps) {
  const { toast } = useToast();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: DEFAULT_VALUES,
  });

  const watchedStrategy = form.watch("sync_strategy");

  useEffect(() => {
    if (task && open) {
      form.reset({
        name: task.name,
        source_query: task.source_query,
        destination_table: task.destination_table,
        primary_key_column: task.primary_key_column || "",
        interval_minutes: task.interval_minutes ?? 0,
        sync_strategy: task.sync_strategy || (task.hard_sync ? "hardSync" : "upsert"),
        watermark_column: task.watermark_column || "",
        is_active: task.is_active,
      });
    } else if (!open) {
      form.reset(DEFAULT_VALUES);
    }
  }, [task, open, form]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      const queryId = task?.id || `${Date.now()}`;
      const intervalVal = values.interval_minutes || 0;
      const pkVal = values.primary_key_column?.trim() || "";
      const wmVal = values.sync_strategy === "incremental" ? values.watermark_column?.trim() || "" : "";

      // Write both canonical sql-sync-app fields AND legacy aliases so desktop & web stay 100% aligned
      const mergedQueryData = {
        ...(task?.raw_query_data || {}),
        id: queryId,
        name: values.name.trim(),
        query: values.source_query,
        targetTable: values.destination_table.trim(),
        primaryKey: pkVal,
        autoSyncInterval: intervalVal,
        intervalMinutes: intervalVal,
        syncStrategy: values.sync_strategy,
        hardSync: values.sync_strategy === "hardSync",
        watermarkColumn: wmVal,
        isPaused: !values.is_active,
        enabled: values.is_active,
      };

      const payload = {
        query_id: queryId,
        name: values.name.trim(),
        target_table: values.destination_table.trim(),
        query_data: mergedQueryData,
        updated_at: new Date().toISOString(),
      };

      const { error } = await (supabase as any)
        .from("sql_sync_saved_queries")
        .upsert(payload, { onConflict: "query_id" });

      if (error) throw error;

      toast({
        title: task?.id ? "Pipeline bijgewerkt" : "Pipeline aangemaakt",
        description: task?.id
          ? `De wijzigingen voor "${values.name.trim()}" zijn opgeslagen voor de SQL Sync desktop-app.`
          : `Nieuwe synchronisatiepipeline "${values.name.trim()}" is toegevoegd.`,
      });

      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Fout bij opslaan",
        description: error.message,
        variant: "destructive",
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[680px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{task ? "Synchronisatiepipeline bewerken" : "Nieuwe Synchronisatiepipeline"}</DialogTitle>
          <DialogDescription>
            Configureer de T-SQL bronquery, Supabase-doeltabel en synchronisatiestrategie. Deze instellingen zijn direct gekoppeld aan de SOL SQL Sync desktop-app.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Pipeline-naam</FormLabel>
                    <FormControl>
                      <Input placeholder="bijv. Voorraad of Productie" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="destination_table"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Doeltabel (Supabase)</FormLabel>
                    <FormControl>
                      <Input placeholder="bijv. Voorraad" className="font-mono text-sm" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="source_query"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>T-SQL Query (MS SQL Server)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="SELECT * FROM dbo.MijnTabel"
                      className="font-mono text-xs h-40"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    De SQL-query die op de interne MS SQL Server / Ramses-database wordt uitgevoerd.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="sync_strategy"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Strategie</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Kies strategie" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="upsert">Standaard Upsert</SelectItem>
                        <SelectItem value="hardSync">Hard Sync (spiegelen)</SelectItem>
                        <SelectItem value="incremental">Incrementeel (watermark)</SelectItem>
                        <SelectItem value="append">Alleen toevoegen</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="primary_key_column"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Primary Key {watchedStrategy === "hardSync" ? "*" : "(aanbevolen)"}
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="bijv. SyncID of id" className="font-mono text-sm" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="interval_minutes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Interval (minuten)</FormLabel>
                    <FormControl>
                      <Input type="number" min={0} placeholder="0 = handmatig" {...field} />
                    </FormControl>
                    <FormDescription>0 = alleen handmatig</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {watchedStrategy === "incremental" && (
              <FormField
                control={form.control}
                name="watermark_column"
                render={({ field }) => (
                  <FormItem className="rounded-lg border border-primary/25 bg-primary/5 p-3">
                    <FormLabel>Watermark-kolom (Incrementeel) *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="bijv. Datum, updated_at of ID"
                        className="font-mono text-sm bg-background"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Oplopende kolom waarmee alleen rijen nieuwer dan de laatste run worden opgehaald.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-lg border p-3.5 bg-muted/20">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel className="cursor-pointer">Pipeline actief voor automatische planning</FormLabel>
                    <FormDescription>
                      Schakel uit om deze pipeline tijdelijk te pauzeren in de SQL Sync achtergrondservice.
                    </FormDescription>
                  </div>
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-3 pt-3 border-t">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Annuleren
              </Button>
              <Button type="submit">Pipeline opslaan</Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
