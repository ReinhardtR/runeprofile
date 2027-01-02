/** A step that did something else on both sides. */
interface Where {
  readonly scenario: string;
  readonly kind: string;
  readonly path: string;
}

/** A difference we want. */
interface Accepted {
  readonly reason: string;
  readonly what: RegExp;
  /** Where it may show up. Anywhere, if there is nothing here. */
  readonly scenario?: string;
  readonly kind?: RegExp;
  readonly path?: RegExp;
}

const ACCEPTED: ReadonlyArray<Accepted> = [
  // What we changed for our own website, bot and webhooks
  {
    reason: "Logging out only takes the cookie",
    path: /^POST \/customize\/logout$/,
    what: /^(status: 200 -> 204|header\.content-type: "application\/json" -> nothing|body: )/,
  },
  {
    reason: "Our own news links to the pages of the new admin app",
    what: /^call\[\]\.body\.embeds\[\]\.(url: "https:\/\/admin\.runeprofile\.com\/\S*" -> "https:\/\/admin\.runeprofile\.com\/|description: .* on the bans page\." -> .* in the admin app\.")/,
  },
  {
    reason: "Who isn't logged in gets an answer, not an error",
    path: /^GET \/customize\/session$/,
    what: /^(status: 401 -> 200|body: \{"code":"NotLoggedIn",.* -> "null")/,
  },
  {
    reason: "A clan that nobody is in isn't there",
    path: /^GET \/clans\/[^/]+$/,
    what: /^(status: 200 -> 404|body\.((code|message): nothing -> |total: 0 -> nothing|members: \[\] -> nothing|(name|page|nextCursor|prevCursor|hasMore|hasPrev): .* -> nothing))/,
  },
  {
    reason: "Nobody but Discord comes to the address for Discord",
    path: /^GET \/discord$/,
    what: /^(status: 200 -> 404|body: |header\.)/,
  },
  {
    reason: "Discord is refused like everyone else",
    kind: /^(of a new type|changed on the way|unsigned|too large)$/,
    path: /^POST \/discord$/,
    what: /^(body\b|header\.content-type: )/,
  },
  {
    reason: "A group has a name, like a clan",
    path: /^GET \/groups\/[^/]+$/,
    what: /^body\.(groupName: .* -> nothing|name: nothing -> )/,
  },
  {
    reason: "The example clan has no next page to go to",
    path: /^GET \/metrics\/example-clan$/,
    what: /^body\.clan\.(nextCursor|prevCursor|hasMore|hasPrev): .* -> nothing/,
  },
  {
    reason: "Players have small pictures",
    path: /^GET \/profiles\/models\/[^/]+\/(face|portrait)\b/,
    what: /^(status: 404 -> |header\.|body)/,
  },
  {
    reason: "Players have small pictures",
    path: /^(GET|POST) \/profiles\/models\b/,
    what: /^(file: extra "player-pictures\/|errors in the log: 0 -> [12] .*A model can't be drawn)/,
  },

  {
    reason: "Refusing somebody isn't logged as an error",
    what: /^errors in the log: 1 -> 0 \[\["RuneProfileError: /,
  },
  {
    reason: "Invalid input names its first problem, not all of them",
    what: /^body\.issues: \d+ -> 1 items/,
  },
  {
    reason: "Invalid input names the place in the way of Effect",
    kind: /^(model, (empty|too large)|POST instead of GET|logo, too large)$/,
    what: /^body\.issues\[\]\.path: /,
  },

  // Limits, and who we can bother
  {
    reason: "One address can only send so much as a plugin",
    path: /^POST \/(profiles(\/(models|activities|boss-records))?)(\?|$)/,
    what: /^rate limit: extra "PLUGIN_RATE_LIMIT"/,
  },
  {
    reason: "One address can only ask so much of the hiscores",
    path: /^\w+ \/hiscores\//,
    what: /^rate limit: extra "HISCORES_RATE_LIMIT"/,
  },
  {
    reason: "The hiscores see who asks",
    path: /^\w+ \/hiscores\//,
    what: /^call\[\]\.headers\.user-agent: nothing -> "RuneProfile /,
  },
  {
    reason: "Nonsense from the hiscores is their mistake, not ours",
    path: /^GET \/hiscores\/\w+\/no%20json$/,
    what: /^(body\.code: "UnexpectedError" -> "HiscoresError"|body\.message: |errors in the log: 1 -> 0 )/,
  },
  {
    reason: "Many fake profiles can't flood our own Discord",
    kind: /^fake, /,
    what: /^rate limit: extra "FAKE_PROFILE_NEWS_RATE_LIMIT"/,
  },
  {
    reason: "No message of ours can mention anyone",
    what: /^(body\.data|call\[\]\.body(\[\]\.value)?)\.allowed_mentions: nothing -> \{"parse":\[\]\}/,
  },

  {
    reason: "We remember which clan pages we told ourselves of",
    what: /^kv: extra "clan-page-told:/,
  },

  {
    reason: "A search finds more, and says more of who it finds",
    path: /^GET \/profiles\?q=/,
    what: /^body(\[\]\.(clanName|totalLevel): nothing -> |: \d+ -> \d+ items)/,
  },
  {
    reason: "A search has who supports us first",
    path: /^GET \/profiles\?q=/,
    what: /^body\[\]\.(username|accountType\.(id|key|name)|perks\b.*): /,
  },
  {
    reason: "We count the clans every hour",
    path: /^0 \* \* \* \*$/,
    what: /^kv: extra "clan-list:v1"/,
  },

  // Syncs
  {
    reason: "The same sync twice at once makes its activities only once",
    scenario: "two at once",
    kind: /^(the same sync twice|a sync and a drop)$/,
    what: /^(row (clan_)?activities: missing|kv\.value\.items\[\]\.(id|quantity): |call: 2 -> 1 items)/,
  },
  {
    reason: "Feeds don't have the activities that were made twice",
    scenario: "two at once",
    kind: /^(profile|progress|activities)$/,
    what: /^body\.(recentItems|recentActivities|events|activities)\b/,
  },
  {
    reason: "No empty row of items for who never opened their log",
    kind: /^sync, only loot$/,
    what: /^row player_items: missing .*"ids":\[\]/,
  },
  {
    reason: "Half an XP is refused",
    kind: /^half an XP$/,
    what: /^(row (accounts|player_history): missing|kv: missing|status: 200 -> 400|body\.)/,
  },
  {
    reason: "The day's XP is saved by the next sync, as half an XP was refused",
    kind: /^a name with markup$/,
    what: /^row player_history: extra/,
  },
  {
    reason: "The message about a fake profile says more",
    scenario: "a profile from a private server",
    kind: /^fake, the (first|fourth) time$/,
    what: /^call\[\]\.body\.embeds\[\]\.(description: nothing -> |fields(: \d -> 11 items|\[\]\.(name|value): )).*api\/webhooks\/owner"/,
  },
  {
    reason: "Who gets their name in a circle keeps their model",
    kind: /^circle, the last$/,
    what: /^file: "file delete" -> /,
  },
  {
    reason: "What we first hear of someone isn't news",
    scenario: "someone we know little of",
    kind: /^sync, everything$/,
    what: /^(row (clan_)?activities: missing|call: missing "POST https:\/\/discord\.com\/api\/v10\/channels\/)/,
  },
  {
    reason: "So feeds don't have it",
    scenario: "someone we know little of",
    kind: /^(profile|progress|activities)$/,
    what: /^body\.(recentActivities|events|activities)\b/,
  },
  {
    reason: "Who has no profile can't choose a page of their log",
    kind: /^default page, someone unknown$/,
    what: /^(status: 200 -> 404|body\.(code|message): )/,
  },
  {
    reason: "What admin knows of someone's items goes with their profile",
    path: /^DELETE \/profiles\//,
    what: /^kv: extra "item-discrepancy:[^"]+" "kv delete"/,
  },
  {
    reason: "Admin no longer hears of a count that the log corrects by itself",
    path: /^POST \/profiles$/,
    what: /^kv: missing "item-discrepancy:[^"]+" (?!.*"realQuantity":0\b).*"kind":"kv put"/,
  },

  // Reads
  {
    reason: "A body that isn't JSON is the asker's mistake, not ours",
    kind: /^(batch|link), (not JSON|empty)$/,
    what: /^(status: 500 -> 400|body\.|errors in the log: 1 -> 0 )/,
  },
  {
    reason: "A body that doesn't say it's JSON is refused",
    kind: /^(batch, no type|clan, not a form)$/,
    what: /^(status: 400 -> 415|header\.content-type: |body: )/,
  },
  {
    reason: "Who tries many unknown API keys has to slow down",
    kind: /^v1 with a key: /,
    what: /^rate limit(\[\]\.key)?: .*V1_RATE_LIMIT_PARTNER|^rate limit: 1 -> 2 items/,
  },
  {
    reason: "What isn't there isn't counted for the rate limit",
    kind: /^(POST|DELETE) instead of GET$/,
    path: /\/v1\//,
    what: /^rate limit: missing/,
  },
  {
    reason: "HEAD has the headers that GET has",
    kind: /^HEAD instead of GET$/,
    what: /^header\.cache-control: nothing -> /,
  },
  {
    reason: "Browsers read the headers of OPTIONS the same way",
    kind: /^OPTIONS (instead of GET$|from )/,
    what: /^header\.access-control-allow-(methods: "GET,POST,DELETE,OPTIONS" -> "GET, POST, DELETE, OPTIONS"|methods: "GET,HEAD,PUT,POST,DELETE,PATCH" -> "GET, HEAD, PUT, PATCH, POST, DELETE"|headers: nothing -> "")/,
  },

  // Supporters
  {
    reason:
      "A name of someone else, or of nobody, doesn't keep its share image",
    path: /^(POST \/profiles|DELETE \/profiles\/[^/]+|15 4 \* \* \*)$/,
    what: /^call: extra "POST https:\/\/api\.cloudflare\.com\/client\/v4\/zones\/\w+\/purge_cache"/,
  },
  {
    reason: "What makes us purge an image has a rate limit",
    path: /^POST \/customize\/(look|patreon\/disconnect)$/,
    what: /^rate limit: extra "CUSTOMIZE_RATE_LIMIT"/,
  },
  {
    reason: "A question that Patreon doesn't answer is logged once, not twice",
    what: /^errors in the log: 2 -> 1 \[\["\{\\"event\\":\\"patreon_request_failed\\"/,
  },
  {
    reason:
      "What we send to Patreon doesn't name its charset, like the standard",
    what: /^call\[\]\.headers\.content-type: "application\/x-www-form-urlencoded;charset=UTF-8" -> "application\/x-www-form-urlencoded"/,
  },
  {
    reason: "We remember which supporters we told ourselves of",
    what: /^kv: extra "patreon:told-(joined|connected):/,
  },
  {
    reason: "We hear of a profile that was connected before they paid",
    what: /^call: extra "POST https:\/\/discord\.com\/api\/webhooks\/owner" \[\{"body":\{"allowed_mentions":\{"parse":\[\]\},"embeds":\[\{"fields":\[\{"inline":true,"name":"Profile"/,
  },
  {
    reason: "We hear of a profile that was connected before they paid",
    kind: /^new member$/,
    path: /^POST \/patreon\/webhook$/,
    what: /^(call: 1 -> 2 items|call\[\]\.body\.embeds\[\]\.(title: "New Patreon member" -> "Patreon connected|fields\[\]\.(name|value)|url: nothing ->))/,
  },
  {
    reason: "A new member that Patreon sends twice is told once",
    kind: /^the same twice at once$/,
    what: /^call: 2 -> 1 items, .*"POST https:\/\/discord\.com\/api\/webhooks\/owner"/,
  },

  // Clans that someone claims
  {
    reason:
      "A clan's page says who else pays, what waits and who runs the clan",
    path: /^(GET|POST) \/customize\/clan$/,
    what: /^body\.((sharedBy|waiting|management): nothing -> null|management: nothing -> \{"canClaim":(true|false),"claim":null,"isBlocked":false,"isNameInUse":false,"renamedFrom":null,"role":(null|"owner"),"staff":\[\]\})$/,
  },
  {
    reason: "Only a page that was saved can need saving again",
    scenario: "who may change a clan's page",
    kind: /^(the deputy|an editor), reads$/,
    what: /^body\.isCovered: false -> true$/,
  },
  {
    reason: "Who didn't claim a clan can't change its page",
    scenario: "who may change a clan's page",
    kind: /^an (editor|owner)\b.*, reads$/,
    what: /^body\.(clan\.canEdit: true -> false|status: "(pending|approved|blocked)" -> null)$/,
  },
  {
    reason: "Who didn't claim a clan can't change its page",
    scenario: "a clan's page",
    kind: /^save, a member$/,
    what: /^body\.(code: "ClanSupportRequired" -> "NotClanEditor"|message: .* -> "Only the owner who claimed a clan and their staff can change its page\.")$/,
  },
  {
    reason: "Who didn't claim a clan can't change its page",
    scenario: "who may change a clan's page",
    kind: /, saves$/,
    what: /^(status: 200 -> 403|body\.(code: (nothing|"ClanSupportRequired"|"ClanPageBlocked") -> "NotClanEditor"|message: .* -> "Only the owner who claimed a clan and their staff can change its page\."|(username|hasClanPerks|isCovered|elsewhere|patreon|clan|status|page): .* -> nothing))$/,
  },
  {
    reason: "So nothing is saved, and we don't hear of it",
    scenario: "who may change a clan's page",
    kind: /^an (editor|owner)\b.*, saves$/,
    what: /^(row clan_pages: missing |row supporters: missing .*"has_patreon_clan_page":true,|call: missing "POST https:\/\/discord\.com\/api\/webhooks\/owner" )/,
  },
  {
    reason: "A page is of the clan, not of who saved it",
    scenario: "a clan's page",
    kind: /^save(, (again|without a logo|and move it))?$/,
    what: /^row (clan_pages: missing |clan_looks: extra "\d+" \{"approved_at":null,)/,
  },
  {
    reason: "A page is of the clan, not of who saved it",
    scenario: "images and links",
    kind: /^(both|nothing new|a new banner|no banner|links and more)$/,
    what: /^row (clan_pages: missing |clan_looks: extra "\d+" \{"approved_at":null,)/,
  },
  {
    reason: "And so is who pays for it",
    scenario: "a clan's page",
    kind: /^save(, (again|without a logo|and move it))?$/,
    what: /^row supporters: missing .*"has_patreon_clan_page":(true|false),/,
  },
  {
    reason: "And so is who pays for it",
    scenario: "images and links",
    kind: /^(both|nothing new|a new banner|no banner|links and more)$/,
    what: /^row supporters: missing .*"has_patreon_clan_page":true,/,
  },
  {
    reason: "And so is who pays for it",
    kind: /^(save|save, and move it|both)$/,
    path: /^POST \/customize\/clan$/,
    what: /^row clan_sponsors: extra "\d+" \{"clan_id":\d+,"patreon_user_id":/,
  },
  {
    reason: "And so is who pays for it",
    scenario: "connecting Patreon",
    kind: /^finish$/,
    what: /^row supporters(: missing .*"has_free_clan_perks":true,"has_patreon_clan_page":false,|\.has_patreon_clan_page: true -> false )/,
  },

  // Discord
  {
    reason: "Cards have the player on the right, and not our logo",
    what: /^call\[\]\.body\[\]\.value: "\d+ bytes \w+" -> "\d+ bytes \w+" \("POST https:\/\/discord\.com\/api\/v10\/channels\/[^/"]+\/messages"\)/,
  },
  {
    reason: "Many new levels share a card",
    scenario: "many of a kind",
    kind: /^news: eleven levels$/,
    what: /^call(: 2 -> 1 items|\[\]\.body(: 11 -> 2 items|\[\]\.value(: "\d+ bytes \w+" -> "|\.(embeds|attachments): 10 -> 1 items|\.attachments\[\]\.description: .* -> "[^"]+ reached 11 new levels: Attack 99, Attack 98, )))/,
  },
  {
    reason: "Many new levels share an embed",
    scenario: "many of a kind",
    kind: /^news: eleven levels, embeds$/,
    what: /^call(: 2 -> 1 items|\[\]\.body\.embeds(: 10 -> 1 items|\[\]\.(description: .* -> "Reached \*\*11\*\* new levels"|thumbnail\.url: .* -> ".*\/Stats_icon\.png")))/,
  },
  {
    reason: "Many new items share a card, and many new levels another one",
    scenario: "many of a kind",
    kind: /^news: fifty, mixed$/,
    what: /^call(: 5 -> 1 items|\[\]\.body(: 11 -> 4 items|\[\]\.value(: "\d+ bytes \w+" -> "|\.(embeds|attachments): 10 -> 3 items|\.attachments\[\]\.description: .* -> "[^"]+ (filled 25 collection log slots: Abyssal whip, |reached 24 new levels: Attack 99, ))))/,
  },
  {
    reason: "Many new items share an embed, and many new levels another one",
    scenario: "many of a kind",
    kind: /^news: fifty, mixed, embeds$/,
    what: /^call(: 5 -> 1 items|\[\]\.body\.embeds(: 10 -> 3 items|\[\]\.(url: .* -> ".*\?(n=1|tab=skills&n=2)"|description: .* -> "(Filled \*\*25\*\* collection log slots|Reached \*\*24\*\* new levels)"|thumbnail\.url: .* -> ".*\/(Collection_log|Stats_icon)\.png"|footer\.text: "Collection Log" -> "Level Up")))/,
  },

  // Checks on the hiscores
  {
    reason: "Syncs compare with the database, and keep no copy in KV",
    what: /^kv: missing "diff:/,
  },
  {
    reason: "After numbers of someone else, only a sync gives them a turn",
    path: /^\* \* \* \* \*$/,
    what: /^row hiscore_checks\.(next_check_at: null -> "infinity"|misses: 0 -> -1) /,
  },
  {
    reason: "After numbers of someone else, only a sync gives them a turn",
    kind: /^daily, after someone else$/,
    what: /^row hiscore_checks: missing /,
  },
  {
    reason: "After numbers of someone else, only a sync gives them a turn",
    kind: /^(sync, back|daily, after they are back)$/,
    what: /^row hiscore_checks: extra /,
  },
  {
    reason:
      "Turns come 58 and 88 days after a sync, so there is none after day 90",
    kind: /^daily, (plans|after (someone else|they are back))$/,
    what: /^row hiscore_checks\.next_check_at: "/,
  },
  {
    reason: "We remember when we last knew the XP of who gets another name",
    what: /^row hiscore_checks: extra .*"checked_at":null,.*"next_check_at":null,/,
  },
  {
    reason:
      "A skill that the plugin says is 0 is known, so training it is news",
    scenario: "checks of someone with a skill at 0",
    what: /^(row player_skills\.xp\[\]: -1 -> null |kv\.value\.skills: 22 -> 23 items|row hiscore_checks\.(gained_at: null -> |activity_ids: 0 -> 1 )|row activities: extra |body\.recentActivities: 0 -> 1 items)/,
  },
  {
    reason: "The hiscores are down after five requests in a row, not fewer",
    kind: /^each minute, hiscores down$/,
    what: /^kv\.value\.(until: \d+ -> 0|minutes: 2 -> 0|failures: nothing -> 3) \("hiscore-checks-paused"\)/,
  },
  {
    reason: "A check in between doesn't move the turn of the week",
    kind: /^each minute, (opened|back)$/,
    what: /^row hiscore_checks\.(confirmed|next_check)_at: "/,
  },
  {
    reason: "A sync while the game loads brings no numbers",
    kind: /^sync, loading$/,
    what: /^row accounts\.totals_day: /,
  },
  {
    reason: "So what is found after it can be too old for news",
    kind: /^each minute, after a loading sync$/,
    what: /^(row (clan_)?activities: missing|row hiscore_checks\.(raised_from|activity_ids): |call: missing "POST https:\/\/discord)/,
  },
  {
    reason: "So what is found after it can be too old for news",
    scenario: "checks around a loading sync",
    kind: /^the profile is opened$/,
    what: /^body\.recentActivities\[\]/,
  },
];

/** Why a difference is fine, or nothing if nobody said that it is. */
export const reasonFor = (where: Where, what: string) =>
  ACCEPTED.find(
    (accepted) =>
      accepted.what.test(what) &&
      (accepted.scenario ?? where.scenario) === where.scenario &&
      (accepted.kind?.test(where.kind) ?? true) &&
      (accepted.path?.test(where.path) ?? true),
  )?.reason;
