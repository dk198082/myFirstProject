import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CustomJobDetailsFields, initialCustomJobDetails } from "./CustomJobDetailsFields";
import { ServiceLocationPicker } from "./ServiceLocationPicker";

function nodes(root: ReactNode): ReactElement<Record<string, any>>[] {
  return Children.toArray(root).flatMap(child => isValidElement<Record<string, any>>(child)
    ? [child, ...nodes(child.props.children)] : []);
}

describe("custom job detail field changes", () => {
  const value = { ...initialCustomJobDetails(), customer_name: "Before", city: "Old city", state: "CA" };
  it("offers a numeric half-day stepper and supports clearing the saved estimate", () => {
    const onChange = vi.fn();
    const tree = nodes(CustomJobDetailsFields({ value, onChange, technicians: [] }));
    const input = tree.find(node => node.props["data-testid"] === "input-custom-job-duration")!;
    expect(input.props).toMatchObject({ type: "number", min: 0.5, step: 0.5, value: "" });
    input.props.onChange({ target: { value: "1.5" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...value, duration_days: 1.5 });
    input.props.onChange({ target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...value, duration_days: null });
  });

  it("fills customer and address from the selected service location without setting dates or a technician", () => {
    const onChange = vi.fn();
    const tree = nodes(CustomJobDetailsFields({ value, onChange, technicians: [] }));
    const picker = tree.find(node => node.type === ServiceLocationPicker)!;
    picker.props.onChange({ id: "location-42", name: "Example Customer", service_loc_id: "SITE-42", city: "Austin", state: "TX" });
    expect(onChange).toHaveBeenCalledWith({
      ...value, service_location_id: "location-42", customer_name: "Example Customer", city: "Austin", state: "TX",
    });
  });

  it("clears the service-location link while retaining the editable customer and address", () => {
    const onChange = vi.fn();
    const linked = { ...value, service_location_id: "location-42" };
    const tree = nodes(CustomJobDetailsFields({ value: linked, onChange, technicians: [] }));
    tree.find(node => node.type === ServiceLocationPicker)!.props.onChange(null);
    expect(onChange).toHaveBeenCalledWith({ ...value, service_location_id: null });
  });

  it("supports selecting and clearing technician and status, and clearing text explicitly", () => {
    const onChange = vi.fn();
    const tree = nodes(CustomJobDetailsFields({ value, onChange, technicians: [] }));
    const selects = tree.filter(node => node.props.onValueChange);
    selects[0].props.onValueChange("33333333-3333-4333-8333-333333333333");
    expect(onChange).toHaveBeenLastCalledWith({ ...value, preferred_technician_id: "33333333-3333-4333-8333-333333333333" });
    selects[0].props.onValueChange("__none");
    expect(onChange).toHaveBeenLastCalledWith({ ...value, preferred_technician_id: null });
    selects[1].props.onValueChange("Have Purchase Order");
    expect(onChange).toHaveBeenLastCalledWith({ ...value, status: "Have Purchase Order" });
    selects[1].props.onValueChange("__none");
    expect(onChange).toHaveBeenLastCalledWith({ ...value, status: null });
    tree.find(node => node.props["data-testid"] === "input-custom-job-customer")!.props.onChange({ target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...value, customer_name: null });
  });
});
