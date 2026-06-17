import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type AuthFailure = { ok: false; status: number; message: string };
type AuthSuccess = { ok: true; userId: string };

export async function verifyAuthenticatedUser(
  req: Request,
  supabaseUrl: string,
  supabaseAnonKey: string,
  expectedUserId?: string,
): Promise<AuthSuccess | AuthFailure> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error } = await authClient.auth.getUser();
  if (error || !user) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  if (expectedUserId && user.id !== expectedUserId) {
    return { ok: false, status: 403, message: "Forbidden" };
  }

  return { ok: true, userId: user.id };
}

export async function verifyElevatedRole(
  req: Request,
  supabaseUrl: string,
  supabaseAnonKey: string,
  allowedRoles: string[] = ["super_admin", "admin"],
): Promise<(AuthSuccess & { role: string }) | AuthFailure> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error: userError } = await authClient.auth.getUser();
  if (userError || !user) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  const { data: roleData, error: roleError } = await authClient
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = roleData?.role as string | undefined;
  if (roleError || !role || !allowedRoles.includes(role)) {
    return { ok: false, status: 403, message: "Forbidden" };
  }

  return { ok: true, userId: user.id, role };
}

export function authFailureResponse(
  failure: AuthFailure,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify({ error: failure.message }), {
    status: failure.status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
