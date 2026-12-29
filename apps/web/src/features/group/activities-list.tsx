import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";

import { ActivityRenderMap } from "~/features/clan/components/activity-renderers";
import { ActivityRow } from "~/features/clan/components/activity-row";
import { groupActivitiesQueryOptions } from "~/features/group/queries";
import { BasicPagination } from "~/shared/components/BasicPagination";

export function GroupActivitiesList() {
  const params = useParams({ from: "/group/$name" });
  const search = useSearch({ from: "/group/$name" });
  const navigate = useNavigate();

  const { data: activities } = useSuspenseQuery(
    groupActivitiesQueryOptions({
      name: params.name,
      page: search.activityPage,
    }),
  );

  const pageCount = Math.ceil(activities.total / activities.pageSize);

  const showPagination = pageCount > 1;

  return (
    <div className="relative flex flex-col">
      <p className="text-primary font-semibold">Activities</p>
      {activities.activities.map((event) => {
        const render =
          ActivityRenderMap[event.type as keyof typeof ActivityRenderMap];

        if (!render) return null;

        return (
          <ActivityRow key={event.id} username={event.account.username}>
            {/* Groups aren't clans — clan rank icons are irrelevant here. */}
            {render(event as any, { showClanRank: false })}
          </ActivityRow>
        );
      })}

      {showPagination && (
        <BasicPagination
          className="justify-end mt-6"
          totalItems={activities.total}
          pageSize={activities.pageSize}
          currentPage={activities.page}
          onPageChange={(page) => {
            navigate({
              to: "/group/$name",
              params: { name: params.name },
              search: (prev: any) => ({ ...prev, activityPage: page }),
              resetScroll: false,
            });
          }}
        />
      )}
    </div>
  );
}
