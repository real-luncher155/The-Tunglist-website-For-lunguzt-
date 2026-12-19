const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function namedKey(jsonEnvName: string, singleEnvName: string, legacyEnvName: string): string {
  const raw = Deno.env.get(jsonEnvName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const key = parsed.default || Object.values(parsed)[0];
      if (typeof key === "string" && key.length > 10) return key;
    } catch {
      // Continue to the single-key/legacy fallbacks.
    }
  }
  return Deno.env.get(singleEnvName) || Deno.env.get(legacyEnvName) || "";
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const publishableKey = namedKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
const secretKey = namedKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");

function adminHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "apikey": secretKey,
    "Content-Type": "application/json"
  };
  // Legacy service_role keys are JWTs and also need the Authorization header.
  // New sb_secret keys must be sent only as apikey, never as a Bearer token.
  if (secretKey.startsWith("eyJ")) headers.Authorization = "Bearer " + secretKey;
  return headers;
}

async function adminRequest(path: string, method = "GET", body?: unknown, prefer?: string): Promise<any> {
  const headers = adminHeaders();
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(supabaseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await response.text();
  let payload: any = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch { payload = raw; }
  if (!response.ok) {
    const message = payload && (payload.message || payload.msg || payload.error_description || payload.error);
    throw new Error(message || "Supabase admin request failed (" + response.status + ").");
  }
  return payload;
}

async function authenticateCaller(req: Request): Promise<any> {
  const suppliedApiKey = req.headers.get("apikey") || "";
  if (!publishableKey || suppliedApiKey !== publishableKey) {
    throw new Error("This request did not come from the configured Tunglist app.");
  }
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    throw new Error("Please sign in before using player management.");
  }
  const response = await fetch(supabaseUrl + "/auth/v1/user", {
    headers: { apikey: publishableKey, Authorization: authorization }
  });
  if (!response.ok) throw new Error("Your sign-in session is invalid or has expired.");
  return await response.json();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  if (!supabaseUrl || !publishableKey || !secretKey) {
    return jsonResponse({ error: "Player management is not configured on the server." }, 500);
  }

  try {
    const caller = await authenticateCaller(req);
    const body = await req.json();
    const action = String(body.action || "");
    const targetUserId = String(body.targetUserId || "");

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
      return jsonResponse({ error: "Choose a valid player account." }, 400);
    }
    if (!["ban", "timeout", "lift", "rename"].includes(action)) {
      return jsonResponse({ error: "Unknown player-management action." }, 400);
    }

    const callerProfiles = await adminRequest(
      "/rest/v1/profiles?id=eq." + encodeURIComponent(caller.id) + "&select=id,role"
    );
    const callerProfile = Array.isArray(callerProfiles) ? callerProfiles[0] : null;
    if (!callerProfile || !["admin", "moderator"].includes(callerProfile.role)) {
      return jsonResponse({ error: "Only moderators and administrators can manage players." }, 403);
    }

    const callerRestrictions = await adminRequest(
      "/rest/v1/player_sanctions?user_id=eq." + encodeURIComponent(caller.id) + "&select=sanction_type"
    );
    if (Array.isArray(callerRestrictions) && callerRestrictions.some((row: any) => row.sanction_type === "ban")) {
      return jsonResponse({ error: "A banned account cannot use player-management tools." }, 403);
    }

    const targetRows = await adminRequest(
      "/rest/v1/profiles?id=eq." + encodeURIComponent(targetUserId) +
      "&select=id,username,display_name,role"
    );
    const target = Array.isArray(targetRows) ? targetRows[0] : null;
    if (!target) return jsonResponse({ error: "That player account could not be found." }, 404);

    if (target.role === "admin" && callerProfile.role !== "admin") {
      return jsonResponse({ error: "Moderators cannot manage administrator accounts." }, 403);
    }
    if (target.role === "moderator" && callerProfile.role !== "admin" && action !== "rename") {
      return jsonResponse({ error: "Only administrators can sanction moderator accounts." }, 403);
    }
    if (target.role === "admin" && action !== "rename") {
      return jsonResponse({ error: "Administrator accounts are protected from bans and timeouts." }, 403);
    }
    if (targetUserId === caller.id && action !== "rename") {
      return jsonResponse({ error: "You cannot ban or time out your own account." }, 400);
    }

    if (action === "rename") {
      const username = String(body.username || "").trim().toLowerCase();
      const displayName = String(body.displayName ?? "").trim();
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        return jsonResponse({ error: "Username must be 3–24 characters: letters, numbers or underscores." }, 400);
      }
      if (displayName.length > 40) {
        return jsonResponse({ error: "Display names can be up to 40 characters." }, 400);
      }
      await adminRequest(
        "/rest/v1/profiles?id=eq." + encodeURIComponent(targetUserId),
        "PATCH",
        { username, display_name: displayName, name_locked: true },
        "return=representation"
      );
      return jsonResponse({ ok: true, message: "Player renamed. Their public name is now locked to the staff-assigned value." });
    }

    if (action === "lift") {
      const existing = await adminRequest(
        "/rest/v1/player_sanctions?user_id=eq." + encodeURIComponent(targetUserId) + "&select=sanction_type"
      );
      const wasBanned = Array.isArray(existing) && existing.some((row: any) => row.sanction_type === "ban");
      if (wasBanned) {
        await adminRequest(
          "/auth/v1/admin/users/" + encodeURIComponent(targetUserId),
          "PUT",
          { ban_duration: "none" }
        );
      }
      await adminRequest(
        "/rest/v1/player_sanctions?user_id=eq." + encodeURIComponent(targetUserId),
        "DELETE",
        undefined,
        "return=minimal"
      );
      return jsonResponse({ ok: true, message: "Player restriction lifted." });
    }

    const existingSanction = await adminRequest(
      "/rest/v1/player_sanctions?user_id=eq." + encodeURIComponent(targetUserId) + "&select=sanction_type"
    );
    const currentlyBanned = Array.isArray(existingSanction) &&
      existingSanction.some((row: any) => row.sanction_type === "ban");
    if (action === "timeout" && currentlyBanned) {
      return jsonResponse({ error: "Lift the existing ban before applying a timeout." }, 409);
    }

    const reason = String(body.reason || "").trim();
    if (!reason || reason.length > 500) {
      return jsonResponse({ error: "Enter a reason (up to 500 characters)." }, 400);
    }

    let sanction: Record<string, unknown>;
    if (action === "ban") {
      sanction = {
        user_id: targetUserId,
        sanction_type: "ban",
        reason,
        expires_at: null,
        created_by: caller.id,
        created_at: new Date().toISOString()
      };
      // Supabase Auth also blocks new sign-ins and token refreshes. The RLS
      // checks backed by player_sanctions immediately restrict existing tokens.
      await adminRequest(
        "/auth/v1/admin/users/" + encodeURIComponent(targetUserId),
        "PUT",
        { ban_duration: "876000h" }
      );
    } else {
      const durationHours = Number(body.durationHours);
      if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 720) {
        return jsonResponse({ error: "Timeout duration must be from 1 to 720 hours." }, 400);
      }
      const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
      sanction = {
        user_id: targetUserId,
        sanction_type: "timeout",
        reason,
        expires_at: expiresAt,
        created_by: caller.id,
        created_at: new Date().toISOString()
      };
    }

    try {
      await adminRequest(
        "/rest/v1/player_sanctions?on_conflict=user_id",
        "POST",
        sanction,
        "resolution=merge-duplicates,return=minimal"
      );
    } catch (error) {
      if (action === "ban") {
        try {
          await adminRequest(
            "/auth/v1/admin/users/" + encodeURIComponent(targetUserId),
            "PUT",
            { ban_duration: "none" }
          );
        } catch (rollbackError) {
          console.error("Could not roll back Auth ban after a database error:", rollbackError);
        }
      }
      throw error;
    }

    return jsonResponse({
      ok: true,
      message: action === "ban"
        ? "Player banned from The Tunglist and blocked from signing in."
        : "Player timed out. They cannot submit runs until the timeout expires."
    });
  } catch (error) {
    console.error("manage-player failed:", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Player management failed." }, 400);
  }
});
