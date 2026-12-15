// Type-only bridge for unit tests importing the Deno persistence adapter.
// Edge entrypoints are separately checked by the real Deno/npm resolver.
declare module "npm:@supabase/supabase-js@2.57.4" {
  export type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;
  export const createClient: typeof import("@supabase/supabase-js").createClient;
}

// Shared edge rules (Motion Director) validate with the pinned Deno zod; tests resolve it to the app's zod.
declare module "npm:zod@3.25.76" {
  export * from "zod";
}
