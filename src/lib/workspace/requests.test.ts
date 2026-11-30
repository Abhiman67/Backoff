import { describe, expect, it, vi } from "vitest";
import { WorkspaceReads } from "./requests";

function setup() {
  let time = 0;
  const network = vi.fn(async () => Response.json({ revision: 1 }));
  return { network, reads: new WorkspaceReads(network, () => time), advance: () => { time += 30_001; } };
}

describe("account-scoped workspace reads", () => {
  it("deduplicates revisits and clones each readable response", async () => {
    const { network, reads } = setup();
    const [one, two] = await Promise.all([reads.fetch("/api/tasks"), reads.fetch("/api/tasks")]);
    expect(await one.json()).toEqual(await two.json());
    expect(network).toHaveBeenCalledTimes(1);
  });
  it("expires reads after 30 seconds", async () => {
    const { network, reads, advance } = setup();
    await reads.fetch("/api/tasks"); advance(); await reads.fetch("/api/tasks");
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("does not share responses across account instances", async () => {
    const { network, reads } = setup();
    await reads.fetch("/api/tasks"); await new WorkspaceReads(network).fetch("/api/tasks");
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("does not reuse errors", async () => {
    const { reads, network } = setup();
    network.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    await reads.fetch("/api/tasks"); await reads.fetch("/api/tasks");
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("does not let an aborted caller cancel another tab's request", async () => {
    const { reads, network } = setup();
    const controller = new AbortController();
    const abandoned = reads.fetch("/api/tasks", { signal: controller.signal });
    const next = reads.fetch("/api/tasks"); controller.abort();
    await expect(abandoned).rejects.toThrow();
    expect(await (await next).json()).toEqual({ revision: 1 });
    expect(network).toHaveBeenCalledTimes(1);
  });
  it("cannot repopulate invalidated reads with an older in-flight response", async () => {
    const { reads, network } = setup();
    let finish = (_response: Response) => {};
    network.mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const previous = reads.fetch("/api/tasks"); reads.clear();
    await reads.fetch("/api/tasks"); finish(Response.json({ revision: 0 })); await previous;
    expect(await (await reads.fetch("/api/tasks")).json()).toEqual({ revision: 1 });
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("keeps live conversations, file bodies, private headers and writes on the network", async () => {
    const { reads, network } = setup();
    for (let i = 0; i < 2; i++) {
      await reads.fetch("/api/conversations/a"); await reads.fetch("/api/files/a");
      await reads.fetch("/api/tasks", { method: "POST" });
      await reads.fetch("/api/tasks", { headers: { Authorization: "test" } });
    }
    expect(network).toHaveBeenCalledTimes(8);
  });
  it("clears all retained data on an authorization failure", async () => {
    const { reads, network } = setup();
    await reads.fetch("/api/tasks");
    network.mockResolvedValueOnce(new Response("expired", { status: 401 }));
    await reads.fetch("/api/projects"); await reads.fetch("/api/tasks");
    expect(network).toHaveBeenCalledTimes(3);
  });
});
