import { z } from "zod";
import { PLATFORM_SYSTEM_POLICY, streamAi } from "@/lib/ai";
import { db } from "@/lib/db";
import { createTaskInputSchema } from "@/lib/tools/internal/tasks";
import { buildBoundedContext, renderContextText } from "./context";
import { buildPlan } from "./planner";
import type { PlanStep } from "./types";

const proposal = z.object({
  finding: z.string().trim().min(1).max(600),
  task: z.unknown().optional(),
  draft: z.object({ title: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(10_000) }).nullable().optional(),
});
const suggestedTask = createTaskInputSchema.pick({ title: true, priority: true });

export function requestsResume(goal: string): boolean {
  return /\b(?:resume|cv)\b/i.test(goal) && /\b(?:create|draft|make|write|build|prepare)\b/i.test(goal);
}

export function placeholderResumeSteps(): PlanStep[] {
  const body = `# [YOUR NAME]
[City, Country] · [Phone] · [Email] · [LinkedIn] · [GitHub]

## Professional Summary
[Write 2–3 sentences about your SDE target, strongest verified skills, and relevant experience. Include years or outcomes only when you can support them.]

## Technical Skills
- **Programming languages:** [List languages you can discuss confidently]
- **Frameworks and libraries:** [List relevant frameworks]
- **Databases:** [List databases you have used]
- **Tools and platforms:** [List tools, cloud platforms, and development workflows]

## Education
### [Degree and major]
[College or university] · [City, Country] · [Start year – Graduation year]
- Relevant coursework: [Course 1], [Course 2], [Course 3]

## Experience
### [Role or internship] · [Organization]
[Month Year – Month Year] · [Location or Remote]
- [Describe a contribution you personally made, the technologies used, and a result you can verify.]
- [Add another evidence-based achievement; do not include estimated metrics as facts.]

## Projects
### [Project name] · [Month Year – Month Year]
- **Technologies:** [Verified technologies]
- [Explain the problem, your contribution, and a demonstrable outcome.]
- [GitHub or live project link]

## Additional Information
- Certifications: [Relevant certification and issuer, if applicable]
- Activities or awards: [Relevant item, if applicable]
`;
  return [
    { kind: "draft", title: "Resume template prepared", description: "Prepared an ATS-friendly SDE resume template with placeholders only. No profile, files, tasks, or conversation history were used or sent to an AI provider.", requiresApproval: false },
    { kind: "tool", title: "Save draft to Files & notes", description: "Save the SDE resume template as a private Markdown file.", requiresApproval: false, toolName: "create_draft", input: { title: "SDE Resume Template", body } },
  ];
}

export type WorkspacePlanInput = {
  userId: string;
  agentId: string;
  currentGoal: string;
  conversationId?: string;
  projectId?: string;
  fileIds: string[];
  canProposeTask: boolean;
  retrievalMode?: "semantic" | "lexical";
};

export async function buildWorkspacePlanInput(input: WorkspacePlanInput) {
  const needsResume = requestsResume(input.currentGoal);
  const [context, tasks] = await Promise.all([
    buildBoundedContext(input),
    db.task.findMany({
      where: { ownerId: input.userId, dueDate: { not: null }, status: { notIn: ["done", "completed", "cancelled"] } },
      orderBy: { dueDate: "asc" },
      take: 15,
      select: { title: true, dueDate: true, externalProvider: true, status: true },
    }),
  ]);
  return {
    system: PLATFORM_SYSTEM_POLICY + `
For this run return ONLY JSON {"finding":"short result","task":null,"draft":null} or
{"finding":"short result","task":{"title":"concrete next step","priority":"medium"},"draft":{"title":"filename without extension","body":"complete Markdown document"}}.
The JSON contract replaces the response footer. Use the workspace evidence.
Name the relevant task or file when available. Say when evidence is missing.
Suggest a new planner task only if it adds value and is distinct from existing work.
${needsResume ? "The student explicitly requested a CV/resume. You MUST create a complete, editable Markdown resume draft in the draft field. Use only facts supported by the supplied profile and workspace files. Never invent employers, dates, degrees, skills, achievements, or metrics. Mark missing personal/contact/education details with clear [PLACEHOLDER] text. Use a conventional ATS-friendly structure and tailor wording to the requested role. Set task to null; saving the resume is the requested deliverable." : "Only create a draft if the goal explicitly asks you to write or prepare a document. Otherwise return draft:null."}
${input.canProposeTask ? "The application may ask the student to approve a task." : "Return task:null. This run reports suggestions only."}`,
    message: input.currentGoal,
    output: { kind: "workspace_plan" as const },
    context: JSON.stringify({
      date: new Date().toISOString(),
      role: context.agent.role,
      history: context.recentMessages.slice(-6),
      workspace: renderContextText(context),
      openDatedTasks: tasks.map(task => ({ ...task, title: task.title.slice(0, 200) })),
    }),
    history: [],
  };
}

export async function planWorkspaceRun(input: WorkspacePlanInput): Promise<PlanStep[]> {
  const needsResume = requestsResume(input.currentGoal);
  if (needsResume && /\bplaceholder\b/i.test(input.currentGoal)) return placeholderResumeSteps();
  let reply = "";
  for await (const event of streamAi(await buildWorkspacePlanInput(input))) {
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "done" && event.messageId === "mock-workspace-plan") {
      if (needsResume) throw new Error("Resume generation needs a live AI provider. Mock mode cannot create a personalized CV.");
      return input.canProposeTask ? buildPlan(input.currentGoal) : [{ kind: "draft", title: "Workspace findings", description: "Demo mode is enabled. Connect an AI provider for a live workspace review.", requiresApproval: false }];
    }
    if (event.type === "message_delta") reply += event.text;
    if (reply.length > 16_000) throw new Error("The agent plan exceeded its response limit.");
  }
  return parseWorkspacePlan(reply, input);
}

export function parseWorkspacePlan(reply: string, input: WorkspacePlanInput): PlanStep[] {
  const needsResume = requestsResume(input.currentGoal);
  let raw: unknown;
  try { raw = JSON.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "")); }
  catch { throw new Error("The AI provider returned a plan that was not valid JSON."); }
  const parsed = proposal.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => `${issue.path.join(".") || "response"}:${issue.code}`).join(", ");
    const shape = raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? Object.entries(raw).map(([key, value]) => `${key}:${Array.isArray(value) ? "array" : value === null ? "null" : typeof value}`).join(", ")
      : Array.isArray(raw) ? "array" : typeof raw;
    throw new Error(`The AI provider returned an invalid plan (${fields || "unexpected format"}; received ${shape}).`);
  }
  const taskResult = parsed.data.task == null ? null : suggestedTask.safeParse(parsed.data.task);
  const task = taskResult?.success ? taskResult.data : null;
  const draft = parsed.data.draft ?? null;
  if (needsResume && !draft) throw new Error("The AI provider did not return the requested resume draft. Please retry.");
  const { finding } = parsed.data;
  const steps: PlanStep[] = [{ kind: "draft", title: "Workspace findings", description: finding, requiresApproval: false }];
  if (draft) {
    steps.push({
      kind: "tool", title: "Save draft to Files & notes", description: `Save ${draft.title} as a private Markdown file.`,
      requiresApproval: false, toolName: "create_draft", input: draft,
    });
  }
  if (!draft && input.canProposeTask && task) {
    steps.push({
      kind: "tool", title: "Add a planner task", description: `${task.title}\n\n${finding}`,
      requiresApproval: true, toolName: "create_task", input: { ...task, projectId: input.projectId },
    });
  }
  return steps;
}

export async function workspaceRunFinding(runId: string) {
  const step = await db.agentStep.findFirst({
    where: { runId, kind: "draft", title: "Workspace findings", status: "completed" },
    select: { description: true },
  });
  return step?.description;
}
