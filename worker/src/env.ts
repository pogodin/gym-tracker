export interface Env {
  DB: D1Database;
  /** Firebase project id; ID tokens must be issued for it. */
  FIREBASE_PROJECT_ID: string;
  /** "firebase" (default) or "test" (dev only: "Bearer test:<uid>" is accepted). */
  AUTH_MODE?: string;
  /** "live" (default) or "recorded" (repeatable answers for Maestro/CI, no LLM call). */
  AI_MODE?: string;
  ANTHROPIC_API_KEY?: string;
  AI_MODEL?: string;
  GH_ISSUES_TOKEN?: string;
  GH_REPO?: string;
  ENVIRONMENT?: string;
  /** Public address on the privacy policy and the account deletion page (AC-11). */
  CONTACT_EMAIL?: string;
}

export interface Vars { uid: string; anonymous: boolean }
