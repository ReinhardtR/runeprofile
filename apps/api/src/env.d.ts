// Optional vars, which `wrangler types` cannot express.
interface Env {
  /** Sent to the Wise Old Man API, which asks for a way to contact us. */
  WISE_OLD_MAN_USER_AGENT?: string;
}
