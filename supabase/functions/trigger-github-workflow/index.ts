import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const githubPat = Deno.env.get("GITHUB_PAT");

    if (!githubPat) {
      throw new Error("Server configuratie fout: GITHUB_PAT ontbreekt");
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Niet geautoriseerd" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Niet geautoriseerd" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: roleCheck, error: roleError } = await userClient.rpc("is_admin");
    if (roleError || !roleCheck) {
      return new Response(JSON.stringify({ error: "Alleen admins kunnen deployen" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { primary_source } = await req.json().catch(() => ({}));
    const allowedSources = ["cloud", "external_supabase"];
    const safeSource = allowedSources.includes(primary_source) ? primary_source : "cloud";

    const res = await fetch(
      "https://api.github.com/repos/klaasbpoel-eng/planningsol/actions/workflows/deploy-directadmin.yml/dispatches",
      {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${githubPat}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({
          ref: "main",
          inputs: { primary_source: safeSource },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Fout bij communicatie met GitHub: ${res.status}`);
    }

    return new Response(JSON.stringify({ message: "Deployment succesvol gestart! Het kan enkele minuten duren." }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || "Interne server fout" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
