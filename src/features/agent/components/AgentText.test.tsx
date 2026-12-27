import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withoutBold } from "@/features/agent/boldText";
import { AgentText } from "@/features/agent/components/AgentText";

describe("AgentText", () => {
  it("shows paragraphs, bullets and bold", () => {
    render(<AgentText text={"Please send:\n- **Gender**\n* Classroom\n\nThank **you**."} />);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Gender",
      "Classroom",
    ]);
    expect(screen.getByText("Gender").tagName).toBe("STRONG");
    expect(screen.getByText("you").tagName).toBe("STRONG");
    expect(screen.getByText("Please send:").tagName).toBe("P");
  });

  it("keeps the numbers of a list that is interrupted", () => {
    render(<AgentText text={"1. Open Bills\n\nThen:\n\n2. Tap Add"} />);
    const lists = screen.getAllByRole("list");
    expect(lists.map((list) => list.getAttribute("start"))).toEqual(["1", "2"]);
  });

  it("shows everything else as typed", () => {
    const text = "2 ** 3 and **open, <b>x</b> [a](http://b.c) # no";
    const { container } = render(<AgentText text={text} />);
    expect(container.textContent).toBe(text);
    expect(container.querySelector("b, strong, a")).toBeNull();
  });

  it("removes only the bold markers for copying", () => {
    expect(withoutBold("**A b** and **c**\n- 2 ** 3")).toBe("A b and c\n- 2 ** 3");
  });
});
