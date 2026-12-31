import { definePlugin } from "@oxlint/plugins";

import { definitionsAtModuleLevel } from "./definitions-at-module-level.ts";
import { keepServiceName } from "./keep-service-name.ts";
import { keyedChildInList } from "./keyed-child-in-list.ts";
import { logCauses } from "./log-causes.ts";
import { nestedListKey } from "./nested-list-key.ts";
import { noBrowserGlobalsInRender } from "./no-browser-globals-in-render.ts";
import { noDanglingExpect } from "./no-dangling-expect.ts";
import { noDuplicateMount } from "./no-duplicate-mount.ts";
import { noHardcodedRoute } from "./no-hardcoded-route.ts";
import { noIndexKey } from "./no-index-key.ts";
import { noModelSpread } from "./no-model-spread.ts";
import { noModuleLevelMutableState } from "./no-module-level-mutable-state.ts";
import { noNoopMessage } from "./no-noop-message.ts";
import { noOverriddenKitAttributes } from "./no-overridden-kit-attributes.ts";
import { noRawEventAttribute } from "./no-raw-event-attribute.ts";
import { noWholeSearchKey } from "./no-whole-search-key.ts";
import { onlyThemeLook } from "./only-theme-look.ts";
import { pointerLeaves } from "./pointer-leaves.ts";
import { preferMessageConstructor } from "./prefer-message-constructor.ts";

export default definePlugin({
  meta: { name: "runeprofile" },
  rules: {
    "definitions-at-module-level": definitionsAtModuleLevel,
    "keep-service-name": keepServiceName,
    "keyed-child-in-list": keyedChildInList,
    "log-causes": logCauses,
    "nested-list-key": nestedListKey,
    "no-browser-globals-in-render": noBrowserGlobalsInRender,
    "no-dangling-expect": noDanglingExpect,
    "no-duplicate-mount": noDuplicateMount,
    "no-hardcoded-route": noHardcodedRoute,
    "no-index-key": noIndexKey,
    "no-model-spread": noModelSpread,
    "no-module-level-mutable-state": noModuleLevelMutableState,
    "no-noop-message": noNoopMessage,
    "no-overridden-kit-attributes": noOverriddenKitAttributes,
    "no-raw-event-attribute": noRawEventAttribute,
    "no-whole-search-key": noWholeSearchKey,
    "only-theme-look": onlyThemeLook,
    "pointer-leaves": pointerLeaves,
    "prefer-message-constructor": preferMessageConstructor,
  },
});
