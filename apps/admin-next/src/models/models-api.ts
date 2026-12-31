import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

/** What the player last uploaded, also when the website can't show it. */
const Model = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array());

export class ModelNotFound extends Schema.TaggedError<ModelNotFound>()(
  "ModelNotFound",
  { message: Schema.String },
  { httpApiStatus: 404 },
) {}

export class ModelsApi extends HttpApiGroup.make("models")
  .add(
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({
        username: Schema.NonEmptyString,
        kind: Schema.Literals(["player", "pet"]),
      }),
      success: Model,
      error: ModelNotFound,
    }),
  )
  .prefix("/models") {}
