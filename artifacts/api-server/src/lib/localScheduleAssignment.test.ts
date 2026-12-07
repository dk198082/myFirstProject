import { describe, expect, it } from "vitest";
import { bookingResourceSchema, localScheduleAssignmentSchema, unassignedRegionId } from "./localScheduleAssignment.js";

const regionId = "11111111-1111-4111-8111-111111111111";
const key = `unassigned:${regionId}`;

describe("local schedule assignment keys", () => {
  it("allows a regional queue without assigning a technician", () => {
    expect(localScheduleAssignmentSchema.parse(key)).toBe(key);
    expect(unassignedRegionId(key)).toBe(regionId);
  });
  it("preserves existing technician assignments", () => {
    expect(localScheduleAssignmentSchema.parse(regionId)).toBe(regionId);
    expect(bookingResourceSchema.parse(regionId)).toBe(regionId);
    expect(unassignedRegionId(regionId)).toBeNull();
  });
  it.each(["", "unassigned", "unassigned:R1", "unassigned:null", `UNASSIGNED:${regionId}`, `unassigned:${regionId}:extra`])(
    "rejects malformed queue key %s", input => {
      expect(localScheduleAssignmentSchema.safeParse(input).success).toBe(false);
    },
  );
  it.each([key, "unassigned:R1", `UNASSIGNED:${regionId}`])(
    "never allows a queue key into a Dynamics booking", input => {
      expect(bookingResourceSchema.safeParse(input).success).toBe(false);
    },
  );
});
