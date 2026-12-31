import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { keepServiceName } from "./keep-service-name.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const inEffect = (code: string) => `Effect.gen(function* () { ${code} });`;

const bare = (name: string) => ({ messageId: "bare", data: { name } });

new RuleTester().run("keep-service-name", keepServiceName, {
  valid: [
    {
      name: "a method that is called on its service",
      code: inEffect(`
        const activityMessages = yield* ActivityMessages;
        yield* activityMessages.post(news);
      `),
    },
    {
      name: "a plain value that is taken out",
      code: inEffect(`
        const { token } = yield* DiscordBot;
        const { files } = yield* World;
        yield* files.get(token);
      `),
    },
    {
      name: "a method that is taken out of something else",
      code: inEffect(`
        const { say } = yield* setUp;
        const { save } = yield* Player.payForPage(player);
        yield* say("Hi");
        yield* save(page);
      `),
    },
  ],
  invalid: [
    {
      name: "a method that is taken out of a service",
      code: inEffect(`
        const { post } = yield* ActivityMessages;
        yield* post(news);
      `),
      errors: [bare("post")],
    },
    {
      name: "a method with another name",
      code: inEffect(`
        const { post: tell } = yield* Discord.ActivityMessages;
        yield* tell(news);
      `),
      errors: [bare("tell")],
    },
    {
      name: "a query that is taken out of a `*-sql.ts`",
      code: inEffect(`
        const { findAll, findOne } = yield* NamesSql.make;
        yield* findAll;
        yield* pipe(findOne(id), Effect.orDie);
      `),
      errors: [bare("findAll"), bare("findOne")],
    },
    {
      name: "a method that is taken out of the service's variable later",
      code: inEffect(`
        const names = yield* Names;
        const { resolve } = names;
        const finish = names.finish;
        const later = Effect.fn(function* () {
          yield* resolve(claim);
          yield* finish();
        });
      `),
      errors: [bare("resolve"), bare("finish")],
    },
    {
      name: "a method that is taken straight out of the `yield*`",
      code: inEffect(`
        const post = (yield* ActivityMessages).post;
        yield* post(news);
      `),
      errors: [bare("post")],
    },
    {
      name: "a method that is taken out of the argument of a function",
      code: `Effect.flatMap(Background, ({ run }) => run("Posting", work));`,
      errors: [bare("run")],
    },
    {
      name: "a method that is taken out of what `use` gives",
      code: `Background.use(({ run }) => run("Posting", work));`,
      errors: [bare("run")],
    },
  ],
});
