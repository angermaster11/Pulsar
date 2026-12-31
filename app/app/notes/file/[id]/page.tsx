import { DocumentPage } from "@/components/document-page";
import { isUuid } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let stored = null;
  if (isUuid(id)) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.from("files").select("name, mime, size").eq("id", id).maybeSingle();
    if (error) throw error;
    stored = data;
  }
  return <DocumentPage id={id} stored={stored} />;
}
