import type { StudioApi } from "../../shared/api/client";
import { GenerationPanel } from "./GenerationPanel";
import { LiveProjectDetail } from "./LiveProjectDetail";

export function LiveProjects({
  route,
  projectId,
  api,
}: {
  route: "project" | "project-settings";
  projectId: string;
  api: StudioApi;
}) {
  // /projects/:id/settings is the workspace with Details open.
  return (
    <LiveProjectDetail key={projectId} api={api} projectId={projectId} initialDetailsOpen={route === "project-settings"}>
      {(project, createMount, openDetails) => (
        <GenerationPanel api={api} project={project} createMount={createMount} onOpenDetails={openDetails} />
      )}
    </LiveProjectDetail>
  );
}
