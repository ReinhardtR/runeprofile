import { Layer } from "effect";

import { Gate } from "../access/gate.ts";
import { ApiRoutes } from "./api-routes.ts";
import { Files } from "./files.ts";
import { Pages } from "./pages.ts";

export const Routes = Layer.mergeAll(Gate, ApiRoutes, Files, Pages);
