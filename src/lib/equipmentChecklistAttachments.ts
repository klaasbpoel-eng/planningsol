import { supabase } from "@/integrations/supabase/client";

export const CHECKLIST_ATTACHMENTS_TABLE = "equipment_checklist_attachments";
export const CHECKLIST_ATTACHMENTS_BUCKET = "equipment-checklist-attachments";
export const MAX_CHECKLIST_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

export interface EquipmentChecklistAttachment {
  id: string;
  checklist_id: string;
  file_name: string;
  storage_path: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  created_at: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function sanitizeStorageFileName(name: string): string {
  const base = name.replace(/\.pdf$/i, "");
  const clean = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return `${clean || "bijlage"}.pdf`;
}

export function validateChecklistPdfFile(file: Pick<File, "name" | "type" | "size">): string | null {
  const isPdfType = file.type === "application/pdf";
  const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
  if (!isPdfType && !isPdfExt) {
    return `"${file.name}" is geen PDF-bestand. Alleen .pdf-bestanden zijn toegestaan.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is leeg.`;
  }
  if (file.size > MAX_CHECKLIST_PDF_BYTES) {
    return `"${file.name}" is te groot (${formatFileSize(file.size)}). Maximaal 15 MB per PDF.`;
  }
  return null;
}

export async function fetchAllChecklistAttachments(): Promise<EquipmentChecklistAttachment[]> {
  const { data, error } = await supabase
    .from(CHECKLIST_ATTACHMENTS_TABLE as any)
    .select("*")
    .order("created_at", { ascending: true });
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return [];
    throw error;
  }
  return (data as unknown as EquipmentChecklistAttachment[]) || [];
}

export async function fetchChecklistAttachments(
  checklistId: string,
): Promise<EquipmentChecklistAttachment[]> {
  if (!checklistId) return [];
  const { data, error } = await supabase
    .from(CHECKLIST_ATTACHMENTS_TABLE as any)
    .select("*")
    .eq("checklist_id", checklistId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as EquipmentChecklistAttachment[]) || [];
}

export async function uploadChecklistPdf(
  checklistId: string,
  file: File,
  userId: string,
): Promise<EquipmentChecklistAttachment> {
  const err = validateChecklistPdfFile(file);
  if (err) throw new Error(err);

  const safeName = sanitizeStorageFileName(file.name);
  const storagePath = `${checklistId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(CHECKLIST_ATTACHMENTS_BUCKET)
    .upload(storagePath, file, {
      contentType: "application/pdf",
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { data, error: insertError } = await supabase
    .from(CHECKLIST_ATTACHMENTS_TABLE as any)
    .insert({
      checklist_id: checklistId,
      file_name: file.name,
      storage_path: storagePath,
      file_size: file.size,
      mime_type: "application/pdf",
      uploaded_by: userId,
    })
    .select("*")
    .single();

  if (insertError) {
    await supabase.storage.from(CHECKLIST_ATTACHMENTS_BUCKET).remove([storagePath]);
    throw insertError;
  }

  return data as unknown as EquipmentChecklistAttachment;
}

export async function getChecklistAttachmentUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(CHECKLIST_ATTACHMENTS_BUCKET)
    .createSignedUrl(storagePath, 300);
  if (error || !data?.signedUrl) throw error ?? new Error("Kon downloadlink niet aanmaken.");
  return data.signedUrl;
}

export async function downloadChecklistAttachmentBytes(storagePath: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage
    .from(CHECKLIST_ATTACHMENTS_BUCKET)
    .download(storagePath);
  if (error || !data) throw error ?? new Error("Kon PDF-bijlage niet ophalen.");
  return new Uint8Array(await data.arrayBuffer());
}

export async function deleteChecklistAttachment(
  att: Pick<EquipmentChecklistAttachment, "id" | "storage_path">,
): Promise<void> {
  const { error: dbError } = await supabase
    .from(CHECKLIST_ATTACHMENTS_TABLE as any)
    .delete()
    .eq("id", att.id);
  if (dbError) throw dbError;

  const { error: storageError } = await supabase.storage
    .from(CHECKLIST_ATTACHMENTS_BUCKET)
    .remove([att.storage_path]);
  if (storageError) {
    console.warn("Kon opslagbestand niet verwijderen:", storageError);
  }
}
