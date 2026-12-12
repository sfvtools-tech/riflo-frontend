import type { StudioApi } from "../../shared/api/client";
import { GenerationPanel } from "./GenerationPanel";
import { LiveProjectDetail } from "./LiveProjectDetail";
import { ProjectSettings } from "./ProjectSettings";

export function LiveProjects({
  route,
  projectId,
  api,
}: {
  route: "project" | "project-settings";
  projectId: string;
  api: StudioApi;
}) {
  if (route === "project-settings") {
    return <ProjectSettings key={projectId} api={api} projectId={projectId} />;
  }
  return (
    <LiveProjectDetail key={projectId} api={api} projectId={projectId}>
      {(project, createMount) => (
        <GenerationPanel api={api} project={project} createMount={createMount} />
      )}
    </LiveProjectDetail>
  );
}
