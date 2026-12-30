import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  QUESTION_TYPE_LABELS,
  QUIZ_QUESTION_TYPES,
} from "@/features/takeHomeQuizzes/editableQuestion";
import { pluginFor } from "@/features/takeHomeQuizzes/interactions/registry";
import { MOCK_QUESTION_TYPES } from "../admin/questionTypes";
import type { ImageGapConfig } from "./imageGap/config";
import { gapNumbers, type MultiGapConfig } from "./multiGap/config";
import type { PickFromGroupsConfig } from "./pickFromGroups/config";
import { aroundCentre, type PlotPointsConfig } from "./plotPoints/config";
import { acceptsAnswer, type PartsResponse } from "./shared/parts";

// jsdom has no layout, which ProseMirror's caret handling asks for - see RichTextField.test.tsx.
beforeAll(() => {
  document.elementFromPoint = () => null;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

const MULTI_GAP: MultiGapConfig = {
  text: "<p>A has [[1]] and B has <strong>[[2]]</strong> cm</p>",
  gaps: [
    { id: "g1", number: 1, acceptedAnswers: ["4"] },
    { id: "g2", number: 2, acceptedAnswers: ["12", "twelve"] },
  ],
};

const GROUPS: PickFromGroupsConfig = {
  groups: ["Smallest", "Largest"].map((label, index) => ({
    id: `r${index}`,
    label: `<p>${label}</p>`,
    options: ["3.07", "37"].map((text) => ({ id: `${label}-${text}`, label: `<p>${text}</p>` })),
    correctOptionId: index === 0 ? "Smallest-3.07" : "Largest-37",
  })),
};

const PICTURE: ImageGapConfig = {
  imageFileId: "f1",
  imageAspect: 2,
  gaps: [{ id: "g1", box: { x: 0.25, y: 0.5, w: 0.2, h: 0.1 }, acceptedAnswers: ["169"] }],
};

const GRID: PlotPointsConfig = {
  xMin: -5,
  xMax: 5,
  yMin: -5,
  yMax: 5,
  joinPoints: true,
  points: [
    { id: "p1", x: 1, y: 0 },
    { id: "p2", x: 3, y: 5 },
  ],
};

const image = (fileId: string, alt: string) => <img src={`/${fileId}`} alt={alt} />;

/** Plays `config` as a learner; the returned function reads the latest answer. */
function play(type: string, config: object): () => PartsResponse {
  const plugin = pluginFor(type)!;
  let latest: PartsResponse = { parts: {} };
  function Harness() {
    const [value, setValue] = useState<PartsResponse | null>(null);
    return (
      <plugin.Player
        config={plugin.toPlayerView(config)}
        value={value}
        onChange={(next: PartsResponse) => {
          latest = next;
          setValue(next);
        }}
        disabled={false}
        renderImage={image}
      />
    );
  }
  render(<Harness />);
  return () => latest;
}

function review(type: string, config: object, response: PartsResponse) {
  const plugin = pluginFor(type)!;
  const { parts } = plugin.score(config, response, 1, "PARTIAL");
  render(
    <plugin.Review
      config={config}
      response={response}
      parts={parts}
      renderImage={image}
      perspective="self"
    />,
  );
}

function author<C extends object>(type: string, initial: C): () => C {
  const plugin = pluginFor(type)!;
  let latest = initial;
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <Suspense fallback="Loading">
        <plugin.Author
          value={value}
          onChange={(next: C) => {
            latest = next;
            setValue(next);
          }}
          disabled={false}
          idPrefix="q"
        />
      </Suspense>
    );
  }
  render(<Harness />);
  return () => latest;
}

it("offers the types answered in parts for mock exams, not take-home quizzes", () => {
  const parted = ["MULTI_GAP", "PICK_FROM_GROUPS", "IMAGE_GAP", "PLOT_POINTS"];
  expect(MOCK_QUESTION_TYPES).toEqual(expect.arrayContaining([...parted, "SEQUENCE"]));
  expect(Object.keys(QUESTION_TYPE_LABELS).sort()).toEqual(
    [...QUIZ_QUESTION_TYPES, ...parted].sort(),
  );
});

it("keeps every answer out of the learner's view", () => {
  for (const [type, config] of [
    ["MULTI_GAP", MULTI_GAP],
    ["PICK_FROM_GROUPS", GROUPS],
    ["IMAGE_GAP", PICTURE],
    ["PLOT_POINTS", GRID],
  ] as const) {
    const view = JSON.stringify(pluginFor(type)!.toPlayerView(config));
    expect(view).not.toMatch(/accepted|correct|"points"|"x":3/);
  }
});

describe("acceptsAnswer", () => {
  it.each([
    ["1,000", "1000", true],
    ["\u22122", "-2", true],
    [".50", "0.5", true],
    ["-0", "0", true],
    ["10,00", "1000", false],
    ["1/2", "0.5", false],
    ["2", "-2", false],
    [" ", "0", false],
  ])("%s for %s: %s", (answer, expected, accepted) => {
    expect(acceptsAnswer([expected], answer)).toBe(accepted);
  });
});

describe("multiple gaps", () => {
  it("types into the gaps, keeping focus between letters", async () => {
    const answer = play("MULTI_GAP", MULTI_GAP);
    await userEvent.type(screen.getByLabelText("Gap 1"), "4");
    await userEvent.type(screen.getByLabelText("Gap 2"), "12");
    expect(answer()).toEqual({ parts: { g1: "4", g2: "12" } });
    await userEvent.clear(screen.getByLabelText("Gap 1"));
    expect(answer()).toEqual({ parts: { g2: "12" } });
  });

  it("reviews each gap", () => {
    review("MULTI_GAP", MULTI_GAP, { parts: { g1: "4" } });
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first).getByLabelText("Correct")).toBeInTheDocument();
    expect(second).toHaveTextContent("Gap 2Your answer: No answerCorrect answer: 12 or twelve");
  });

  it("finds each gap once, but not one split by formatting", () => {
    expect(gapNumbers("<p>[[2]] [[1]] [[2]] [[<em>3</em>]] [4]</p>")).toEqual([1, 2]);
  });

  it("takes one accepted answer per line", async () => {
    const config = author("MULTI_GAP", MULTI_GAP);
    await userEvent.type(await screen.findByLabelText("Gap 1"), "{enter}four");
    expect(config().gaps[0].acceptedAnswers).toEqual(["4", "four"]);
  });
});

describe("pick from groups", () => {
  it("picks one option in each group", async () => {
    const answer = play("PICK_FROM_GROUPS", GROUPS);
    await userEvent.click(
      within(screen.getByRole("group", { name: "Smallest" })).getByRole("radio", { name: "37" }),
    );
    await userEvent.click(
      within(screen.getByRole("group", { name: "Largest" })).getByRole("radio", { name: "37" }),
    );
    expect(answer()).toEqual({ parts: { r0: "Smallest-37", r1: "Largest-37" } });
  });

  it("reviews each group", () => {
    review("PICK_FROM_GROUPS", GROUPS, { parts: { r0: "Smallest-37", r1: "Largest-37" } });
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("SmallestYour answer: 37Correct answer: 3.07");
    expect(within(second).getByLabelText("Correct")).toBeInTheDocument();
  });

  it("copies the options of the group above under new ids", async () => {
    const config = author("PICK_FROM_GROUPS", GROUPS);
    await userEvent.click(await screen.findByLabelText("Group 1: option 2 is correct"));
    await userEvent.click(screen.getByRole("button", { name: /Copy options/ }));
    const [above, copy] = config().groups;
    expect(above.correctOptionId).toBe("Smallest-37");
    expect(copy.options.map(({ label }) => label)).toEqual(above.options.map(({ label }) => label));
    expect(copy.options[0].id).not.toBe(above.options[0].id);
    expect(copy.correctOptionId).toBeNull();
  });
});

describe("gaps on a picture", () => {
  it("types into a box placed on the picture", async () => {
    const answer = play("IMAGE_GAP", PICTURE);
    const gap = screen.getByLabelText("Gap 1");
    expect(gap).toHaveStyle({ left: "25%", top: "50%" });
    await userEvent.type(gap, "169");
    expect(answer()).toEqual({ parts: { g1: "169" } });
  });

  it("reviews each box and edits its answers", async () => {
    review("IMAGE_GAP", PICTURE, { parts: { g1: "170" } });
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Gap 1Your answer: 170Correct answer: 169",
    );
    const config = author("IMAGE_GAP", { ...PICTURE, imageFileId: null });
    await userEvent.type(await screen.findByLabelText("Answer to gap 1"), "0");
    expect(config().gaps[0]).toEqual({ ...PICTURE.gaps[0], acceptedAnswers: ["1690"] });
  });
});

describe("plot points", () => {
  it("places and removes points with the keyboard, up to the number asked for", () => {
    const answer = play("PLOT_POINTS", GRID);
    const grid = screen.getByRole("application");
    const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(grid, { key }));
    press("ArrowRight", "Enter", "ArrowUp", "Enter", "ArrowUp", "Enter");
    expect(answer()).toEqual({ parts: { p1: "1,0", p2: "1,1" } });
    expect(screen.getByText(/2 of 2 points placed/)).toBeInTheDocument();
    press("ArrowDown", "Enter");
    expect(answer()).toEqual({ parts: { p1: "1,0" } });
  });

  it("places a tapped point at the nearest crossing", () => {
    const answer = play("PLOT_POINTS", GRID);
    const grid = screen.getByRole("application");
    // 10 squares of 10 units and a margin of 8 on every side.
    vi.spyOn(grid, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 232, 232));
    fireEvent.click(grid, { clientX: 2 * (8 + 80) + 5, clientY: 2 * 8 - 5 });
    expect(answer()).toEqual({ parts: { p1: "3,5" } });
  });

  it("shows which points were right and which were missed", () => {
    review("PLOT_POINTS", GRID, { parts: { p1: "3,5", p2: "-1,0" } });
    expect(screen.getByText("(3, 5) right")).toBeInTheDocument();
    expect(screen.getByText("(\u22121, 0) wrong")).toBeInTheDocument();
    expect(screen.getByText("Correct points:").parentElement).toHaveTextContent("(1, 0), (3, 5)");
  });

  it("drops points left outside a smaller grid", async () => {
    const config = author("PLOT_POINTS", GRID);
    await userEvent.selectOptions(await screen.findByLabelText("y to"), "4");
    expect(config().points).toEqual([GRID.points[0]]);
  });

  it("joins a rectangle's corners without crossing", () => {
    const corners = [
      { x: 3, y: 5 },
      { x: -1, y: -2 },
      { x: -1, y: 5 },
      { x: 3, y: -2 },
    ];
    const joined = aroundCentre(corners);
    joined.forEach((corner, index) => {
      const next = joined[(index + 1) % 4];
      expect(corner.x === next.x || corner.y === next.y).toBe(true);
    });
  });
});
