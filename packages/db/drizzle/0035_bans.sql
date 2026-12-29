CREATE TABLE "bans" (
	"account_id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"is_automatic" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refused_profiles" (
	"account_id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"sign" text,
	"is_on_hiscores" boolean DEFAULT false NOT NULL,
	"days" integer DEFAULT 1 NOT NULL,
	"is_allowed" boolean DEFAULT false NOT NULL,
	"first_refused_at" timestamp DEFAULT now() NOT NULL,
	"last_refused_at" timestamp DEFAULT now() NOT NULL
);
