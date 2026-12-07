import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUnscheduleCustomBlocks } from "./useUnscheduleCustomBlocks";

const mocks = vi.hoisted(() => ({
  update: vi.fn(), updatePotential: vi.fn(), board: vi.fn(), invalidate: vi.fn(), toast: vi.fn(),
}));
vi.mock("@workspace/api-client-react", async original => ({
  ...await original<typeof import("@workspace/api-client-react")>(),
  convertWbScheduleBlockToPotentialJob: mocks.update,
  updateWbPlaceholderJob: mocks.updatePotential,
  getWbScheduleBoard: mocks.board,
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidate }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const regionId = "11111111-1111-4111-8111-111111111111";
const block = {
  id: 42, technician_id: "tech-1", block_type: "custom" as const,
  title: "Keep my title", notes: "Keep notes", customer_name: "Keep customer",
  start_time: "2026-11-25T08:00:00Z", end_time: "2026-11-25T09:00:00Z", created_at: "2026-11-24T00:00:00Z",
};
const regions = [{ regionid_id: regionId, region: "R1", technicians: [{ technician_id: "tech-1", jobs: [] }] }];
type Options = Parameters<typeof useUnscheduleCustomBlocks>[0];

function setup(overrides: Partial<Options> = {}) {
  const options: Options = {
    canEdit: true, disabled: false, regions, groupBy: "tech-region", rangeStart: "2026-11-23",
    getDragged: () => [block], endDrag: vi.fn(), onSaved: vi.fn(), ...overrides,
  };
  let result!: ReturnType<typeof useUnscheduleCustomBlocks>;
  function Harness() { result = useUnscheduleCustomBlocks(options); return null; }
  renderToStaticMarkup(<Harness />);
  return { result, options };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.update.mockResolvedValue({});
  mocks.board.mockResolvedValue({ regions });
  mocks.invalidate.mockResolvedValue(undefined);
});

describe("dropping calendar Custom blocks into Unscheduled", () => {
  it("keeps a Potential Job's identity and distinguishes equal numeric block and Potential ids", async () => {
    const { result, options } = setup({ getDragged: () => [block, { ...block, potentialJobId: block.id }] });
    await result.drop();
    expect(mocks.update).toHaveBeenCalledWith(42, { technician_id: `unassigned:custom:${regionId}` });
    expect(mocks.updatePotential).toHaveBeenCalledWith(42, { technician_id: `unassigned:custom:${regionId}`, start_time: null, end_time: null });
    expect(options.onSaved).toHaveBeenCalledWith(["block:42", "ph:42"]);
  });
  it("clears dates, retains all other fields, updates selection and refreshes both views", async () => {
    const { result, options } = setup();
    await result.drop();
    expect(mocks.update).toHaveBeenCalledWith(42, { technician_id: `unassigned:custom:${regionId}` });
    expect(options.onSaved).toHaveBeenCalledWith(["block:42"]);
    expect(options.endDrag).toHaveBeenCalledOnce();
    expect(mocks.invalidate).toHaveBeenCalledTimes(3);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Moved to Unscheduled Custom Jobs" }));
  });

  it("clears only successful selections when a group partly fails", async () => {
    mocks.update.mockRejectedValueOnce(new Error("Save failed"));
    const { result, options } = setup({ getDragged: () => [block, { ...block, id: 43 }] });
    await result.drop();
    expect(options.onSaved).toHaveBeenCalledWith(["block:43"]);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "1 moved; 1 failed", variant: "destructive" }));
    expect(mocks.invalidate).toHaveBeenCalledTimes(3);
  });

  it("refreshes after failed saves too, in case a response was lost after the write", async () => {
    mocks.update.mockRejectedValueOnce(new Error("Network response lost"));
    const { result } = setup();
    await result.drop();
    expect(mocks.invalidate).toHaveBeenCalledTimes(3);
  });

  it("resolves actual technician regions rather than service-location grouping", async () => {
    const { result } = setup({ groupBy: "service-location", regions: [] });
    await result.drop();
    expect(mocks.board).toHaveBeenCalledWith({ start: "2026-11-23", view: "week", groupBy: "tech-region" });
    expect(mocks.update).toHaveBeenCalledWith(42, expect.objectContaining({ technician_id: `unassigned:custom:${regionId}` }));
  });

  it("does not save when permission is missing, another move is busy, or a mixed group is rejected", async () => {
    await setup({ canEdit: false }).result.drop();
    await setup({ disabled: true }).result.drop();
    await setup({ getDragged: () => { throw new Error("Select only Custom blocks"); } }).result.drop();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Could not unschedule blocks" }));
  });

  it("prevents duplicate saves while a drop is in flight", async () => {
    let resolve!: () => void;
    mocks.update.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
    const { result } = setup();
    const pending = result.drop();
    await result.drop();
    expect(mocks.update).toHaveBeenCalledOnce();
    resolve();
    await pending;
  });
});
