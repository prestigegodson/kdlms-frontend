import {
  createFee,
  type FeeView,
  getBillingSettings,
  getBillPublication,
  getFeePriceGrid,
  getProspectiveBillOptions,
  getStudentBill,
  getStudentBillAdjustments,
  listFees,
  previewProspectiveBill,
  type SaveFeeRequest,
  type SavePriceRow,
  saveFeePrices,
  saveStudentBillAdjustments,
  type StudentBillFeeRow,
  updateFee,
} from "@/api/billing";
import { listTerms } from "@/api/sessions";
import { can } from "@/auth/permissions";
import { billText } from "@/features/agent/doTools/lookups";
import {
  activeLevels,
  branchFor,
  type DoContext,
  sessionFor,
} from "@/features/agent/doTools/records";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  choice,
  flag,
  ids,
  number,
  optionalChoice,
  optionalFlag,
  optionalId,
  optionalIds,
  optionalNumber,
  optionalTerms,
  optionalText,
  required,
  requiredId,
  requiredIds,
  requiredText,
  schema,
  sentenceList,
  terms,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import { applicabilityLabel } from "@/features/billing/components/FeePriceListTable";
import type { CardRow } from "@/stores/agentStore";
import { formatMoney } from "@/utils/currency";

// The API leaves out null fields, whatever its types say, so compare with `== null` in this file.

const MAX_AMOUNT = 1_000_000_000;
const APPLICABILITY = ["TERMLY", "FIRST_TERM_ONLY"] as const;
const PERIODS = ["this_term", "every_term"] as const;

const BRANCH = text("Needed only when the school has several branches");
const TERM_ID = text("From list_classes_and_terms. Use the current term unless told otherwise");

export function feeTools({ role, billing }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];

  if (can.manageFees(role, billing)) {
    tools.push(
      {
        name: "create_fee_item",
        description:
          "Propose a new fee item. It has no price until set_fee_price is used. Ask which classes it is for and whether it is compulsory.",
        parameters: schema(
          {
            name: text("Such as Tuition"),
            description: text("Optional note"),
            class_ids: ids("Classes that pay it, from list_classes_and_terms"),
            compulsory: flag("False when only chosen pupils pay it"),
            applicability: choice(
              APPLICABILITY,
              "FIRST_TERM_ONLY is charged only in the term a pupil is admitted. Defaults to TERMLY",
            ),
            term_numbers: terms("Terms it is charged in, for TERMLY. Defaults to all three"),
          },
          ["name", "class_ids", "compulsory"],
        ),
        propose: proposeNewFee,
      },
      {
        name: "update_fee_item",
        description:
          "Propose changes to a fee item. Pass only what should change. It does not change prices.",
        parameters: schema(
          {
            fee_id: text("From list_fees"),
            name: text("New name"),
            description: text("New note"),
            class_ids: ids("The full list of classes that should pay it, not only the added ones"),
            compulsory: flag("Whether every pupil in those classes pays it"),
            term_numbers: terms("The full list of terms it is charged in"),
          },
          ["fee_id"],
        ),
        propose: proposeFeeUpdate,
      },
    );
  }

  if (can.manageFeePrices(role, billing)) {
    tools.push({
      name: "set_fee_price",
      description:
        "Propose a fee item's price for whole classes in a session. It changes what every pupil in them pays. Never use it when the user names a pupil: use adjust_student_fee.",
      parameters: schema(
        {
          fee_id: text("From list_fees"),
          class_ids: ids("From list_classes_and_terms"),
          amount: number("The price"),
          session_id: text("Defaults to the current session"),
          term_number: number("Only for a fee whose price varies by term. Omit for all its terms"),
          branch_id: BRANCH,
        },
        ["fee_id", "class_ids", "amount"],
      ),
      propose: (args) => proposePrice(role, args),
    });
  }

  if (can.editStudentBills(role, billing)) {
    tools.push({
      name: "adjust_student_fee",
      description:
        "Propose what one named pupil is charged for a fee: a discount, or any other amount, higher or lower. Give exactly one of percent_off, amount_off or new_amount. Reductions are taken from the standard price.",
      parameters: schema(
        {
          student_id: text("From find_student"),
          term_id: TERM_ID,
          fee_id: text("From list_fees"),
          percent_off: number("Such as 10 for 10%"),
          amount_off: number("Amount to take off"),
          new_amount: number("Amount to charge instead"),
          applies_to: choice(PERIODS, "Defaults to this_term"),
        },
        ["student_id", "term_id", "fee_id"],
      ),
      propose: proposeAdjustment,
    });
  }

  if (can.editStudentBills(role, billing) && can.generateProspectiveBills(role, billing)) {
    tools.push({
      name: "draft_invoice",
      description:
        "Show the user a calculated bill to check. It saves, sends and publishes nothing. For a pupil in KDLMS give student_id. For a child who has not joined yet give child_name and class_id.",
      parameters: schema(
        {
          term_id: TERM_ID,
          student_id: text("From find_student"),
          child_name: text("Full name of a child who has not joined yet"),
          class_id: text("The class that child would join"),
          optional_fee_ids: ids("Optional fees to add for that child"),
          branch_id: BRANCH,
        },
        ["term_id"],
      ),
      run: async (args) => {
        const termId = requiredId(args, "term_id");
        const studentId = optionalId(args, "student_id");
        const bill = studentId
          ? await getStudentBill(studentId, termId)
          : await quote(role, args, termId);
        const money = (amount: number) => formatMoney(amount, bill.currency);
        return {
          result: `The user can now see this bill on a card. Nothing was saved or sent.\n${billText(bill)}`,
          card: {
            title: studentId ? "Bill preview" : "Prospective bill preview",
            rows: [
              { label: "Pupil", after: bill.studentName },
              { label: "Class", after: bill.levelName },
              {
                label: "Term",
                after: [bill.termName, bill.sessionName].filter(Boolean).join(", "),
              },
              ...bill.chargedLines.map(({ feeName, amount }) => ({
                label: feeName,
                after: money(amount),
              })),
              { label: "Total", after: money(bill.total) },
              ...(studentId ? [{ label: "Total due", after: money(bill.totalDue) }] : []),
            ],
            notes: ["This is only a preview. Nothing has been saved, sent or published."],
            link: studentId
              ? { label: "Open Bills", path: "/school/billing?tab=bills" }
              : { label: "Open Prospective bill", path: "/school/billing?tab=prospective" },
          },
        };
      },
    });
  }

  return tools;
}

async function quote(role: DoContext["role"], args: Args, termId: string) {
  const fullName = requiredText(args, "child_name");
  const levelId = requiredId(args, "class_id");
  const branch = await branchFor(role, args);
  const options = await getProspectiveBillOptions(levelId, termId, branch?.id);
  const extra = optionalIds(args, "optional_fee_ids") ?? [];
  const unknown = extra.find((id) => !options.fees.some((fee) => fee.feeId === id));
  if (unknown) {
    throw new ToolError(`Fee ${unknown} does not apply to that class in that term.`);
  }
  return previewProspectiveBill({
    fullName,
    guardianEmail: null,
    branchId: branch?.id ?? null,
    levelId,
    termId,
    fees: options.fees
      .filter((fee) => fee.compulsory || extra.includes(fee.feeId))
      .map((fee) => ({ feeId: fee.feeId, selected: true, overrideAmount: null })),
    extras: [],
    transportRouteId: null,
    transportDirection: null,
  });
}

const typeLabel = (compulsory: boolean) => (compulsory ? "Compulsory" : "Optional");

async function proposeNewFee(args: Args): Promise<Proposal> {
  const name = requiredText(args, "name", 100);
  const applicability = optionalChoice(args, "applicability", APPLICABILITY) ?? "TERMLY";
  const compulsory = required(optionalFlag(args, "compulsory"), "compulsory");
  const [levels, fees] = await Promise.all([
    activeLevels(requiredIds(args, "class_ids")),
    listFees(),
  ]);
  if (fees.some((fee) => fee.name.toLowerCase() === name.toLowerCase())) {
    throw new ToolError(`There is already a fee item called ${name}.`);
  }
  const request: SaveFeeRequest = {
    kind: "STANDARD",
    name,
    description: optionalText(args, "description", 500) ?? null,
    applicability,
    termNumbers:
      applicability === "TERMLY" ? (optionalTerms(args, "term_numbers") ?? [1, 2, 3]) : null,
    levelIds: levels.map((level) => level.id),
    compulsory,
    active: true,
    position: fees.reduce((highest, fee) => Math.max(highest, fee.position + 1), 0),
    priceVariesByTerm: false,
  };
  return {
    title: "Add fee item",
    rows: [
      { label: "Name", after: name },
      ...(request.description ? [{ label: "Description", after: request.description }] : []),
      { label: "Classes", after: sentenceList(levels.map((level) => level.displayName)) },
      { label: "Type", after: typeLabel(compulsory) },
      { label: "Applies", after: applicabilityLabel(request) },
    ],
    notes: ["It is not charged until you set its price."],
    confirmLabel: "Confirm",
    save: async () => {
      const fee = await createFee(request);
      return { message: `${fee.name} was added.`, forModel: `fee_id: ${fee.id}` };
    },
  };
}

async function proposeFeeUpdate(args: Args): Promise<Proposal> {
  const fee = await feeById(requiredId(args, "fee_id"));
  const levelIds = optionalIds(args, "class_ids");
  const termNumbers = optionalTerms(args, "term_numbers");
  const compulsory = optionalFlag(args, "compulsory");
  if (fee.kind === "TRANSPORT" && (levelIds || termNumbers || compulsory !== undefined)) {
    throw new ToolError("Only the school bus fee's name and note can be changed here.");
  }
  if (termNumbers && fee.applicability === "FIRST_TERM_ONLY") {
    throw new ToolError("This fee is charged only in the admission term, so it has no term list.");
  }
  if (termNumbers?.length === 1 && fee.priceVariesByTerm) {
    throw new ToolError(
      "This fee has a different price each term. Change its terms on the Fees tab instead.",
    );
  }
  // Classes it already has are kept as they are, even one that has since been archived.
  const current = new Map(fee.levels.map((level) => [level.levelId, level.levelName]));
  const added = await activeLevels((levelIds ?? []).filter((id) => !current.has(id)));
  if (levelIds?.length === 0) {
    throw new ToolError("A fee needs at least one class.");
  }
  const levelName = (id: string) =>
    current.get(id) ?? added.find((level) => level.id === id)?.displayName ?? "";
  const currentIds = Array.from(current.keys());

  const request: SaveFeeRequest = {
    kind: fee.kind,
    name: optionalText(args, "name", 100) ?? fee.name,
    description: optionalText(args, "description", 500) ?? fee.description,
    applicability: fee.applicability,
    termNumbers: termNumbers ?? fee.termNumbers,
    levelIds: levelIds ?? currentIds,
    compulsory: compulsory ?? fee.compulsory,
    active: fee.active,
    position: fee.position,
    priceVariesByTerm: fee.priceVariesByTerm,
  };
  const names = (list: string[]) => sentenceList(list.map(levelName).sort());
  const rows = changedRows([
    ["Name", fee.name, request.name],
    ["Description", fee.description ?? "", request.description ?? ""],
    ["Classes", names(currentIds), names(request.levelIds)],
    ["Type", typeLabel(fee.compulsory), typeLabel(request.compulsory)],
    ["Applies", applicabilityLabel(fee), applicabilityLabel(request)],
  ]);
  return {
    title: `Change fee item: ${fee.name}`,
    rows,
    notes: ["This applies to every branch. Bills already published will show the change too."],
    confirmLabel: "Confirm",
    save: async () => {
      await updateFee(fee.id, request);
      return { message: `${request.name} was changed.` };
    },
  };
}

async function proposePrice(role: DoContext["role"], args: Args): Promise<Proposal> {
  const feeId = requiredId(args, "fee_id");
  const levelIds = requiredIds(args, "class_ids");
  const amount = required(optionalNumber(args, "amount", 0, MAX_AMOUNT), "amount");
  const termNumber = optionalNumber(args, "term_number", 1, 3);
  const [branch, session] = await Promise.all([branchFor(role, args), sessionFor(args)]);
  const [grid, settings, sessionTerms] = await Promise.all([
    getFeePriceGrid(session.id, branch?.id),
    getBillingSettings(),
    listTerms(session.id),
  ]);
  const fee = grid.fees.find((candidate) => candidate.feeId === feeId);
  if (!fee) {
    throw new ToolError(
      "That fee can't be priced here. School bus fares are on the Transport tab.",
    );
  }
  if (termNumber !== undefined && !fee.priceVariesByTerm) {
    throw new ToolError(`${fee.feeName} has one price for all its terms. Leave term_number out.`);
  }
  if (termNumber !== undefined && !fee.termNumbers?.includes(termNumber)) {
    throw new ToolError(`${fee.feeName} is not charged in term ${termNumber}.`);
  }
  const slots =
    termNumber !== undefined ? [termNumber] : fee.priceVariesByTerm ? fee.termNumbers! : [null];
  const money = (value: number) => formatMoney(value, settings.currency);

  const prices: SavePriceRow[] = [];
  const rows: CardRow[] = [];
  const labels = new Map<string, string>();
  for (const levelId of levelIds) {
    const level = grid.levels.find((candidate) => candidate.levelId === levelId);
    if (!level || !fee.applicableLevelIds.includes(levelId)) {
      throw new ToolError(`${fee.feeName} does not apply to ${level?.levelName ?? "that class"}.`);
    }
    for (const slot of slots) {
      const before = fee.prices.find(
        (price) => price.levelId === levelId && (price.termNumber ?? null) === slot,
      )?.amount;
      if (before === amount) {
        continue;
      }
      const label = slot === null ? level.levelName : `${level.levelName}, term ${slot}`;
      labels.set(`${levelId}#${slot}`, label);
      prices.push({ feeId, levelId, termNumber: slot, amount });
      rows.push({
        label,
        before: before === undefined ? "Not set" : money(before),
        after: money(amount),
      });
    }
  }
  if (prices.length === 0) {
    throw new ToolError("Those prices are already set to that amount.");
  }

  const affected = sessionTerms.filter(
    (term) =>
      (termNumber === undefined || term.termNumber === termNumber) &&
      (!fee.termNumbers || fee.termNumbers.includes(term.termNumber)),
  );
  const publications = await Promise.all(
    affected.map((term) => getBillPublication(term.id, branch?.id)),
  );
  const published = publications.filter((entry) => entry.published).map((entry) => entry.termName);

  return {
    title: `Set price: ${fee.feeName}`,
    rows: [
      { label: "Session", after: grid.sessionName },
      { label: "Branch", after: grid.branchName },
      ...rows,
    ],
    notes: [
      "This changes the price for every pupil charged this fee in these classes.",
      ...(published.length > 0 ? [publishedNote(sentenceList(published))] : []),
    ],
    confirmLabel: "Confirm",
    save: async () => {
      const { outcomes } = await saveFeePrices(session.id, prices, branch?.id);
      const failed = outcomes.filter((outcome) => !outcome.success);
      const reasons = failed
        .map(
          ({ levelId, termNumber: slot, message }) =>
            `${labels.get(`${levelId}#${slot ?? null}`)}: ${message ?? "not saved"}`,
        )
        .join(" ");
      if (failed.length === prices.length) {
        throw new ToolError(reasons);
      }
      return {
        message:
          failed.length > 0
            ? `${prices.length - failed.length} of ${prices.length} prices were set. Not saved: ${reasons}`
            : prices.length === 1
              ? "The price was set."
              : `${prices.length} prices were set.`,
      };
    },
  };
}

async function proposeAdjustment(args: Args): Promise<Proposal> {
  const studentId = requiredId(args, "student_id");
  const termId = requiredId(args, "term_id");
  const feeId = requiredId(args, "fee_id");
  const everyTerm = optionalChoice(args, "applies_to", PERIODS) === "every_term";
  const view = await getStudentBillAdjustments(studentId, termId);
  const fee = view.fees.find((candidate) => candidate.feeId === feeId);
  if (!fee) {
    throw new ToolError(`That fee is not one of ${view.levelName}'s fees.`);
  }
  if (!fee.applicableThisTerm) {
    throw new ToolError(`${fee.feeName} is not charged in ${view.termName}.`);
  }
  if (!fee.compulsory && !fee.selected) {
    throw new ToolError(
      `${view.studentName} is not charged ${fee.feeName}, which is optional. It can be added with Edit bill on the Bills tab.`,
    );
  }
  if (everyTerm && !fee.compulsory && fee.thisTermOnly) {
    throw new ToolError(
      `${view.studentName} is charged ${fee.feeName} for this term only, so the change can only be for this term.`,
    );
  }
  const amount = adjustedAmount(args, fee);
  if (amount === fee.overrideAmount && fee.thisTermOnly === !everyTerm) {
    throw new ToolError(`${fee.feeName} is already that amount for ${view.studentName}.`);
  }
  const money = (value: number | null) =>
    value == null ? "Not set" : formatMoney(value, view.currency ?? "NGN");

  return {
    title: "Change a pupil's fee",
    rows: [
      { label: "Pupil", after: `${view.studentName} (${view.admissionNumber})` },
      { label: "Class", after: view.levelName },
      { label: "Term", after: [view.termName, view.sessionName].filter(Boolean).join(", ") },
      { label: "Standard price", after: money(fee.standardAmount) },
      { label: fee.feeName, before: money(fee.effectiveAmount), after: money(amount) },
      { label: "Applies to", after: everyTerm ? "Every term" : "This term only" },
    ],
    notes: [
      ...(view.published ? [publishedNote(view.termName)] : []),
      ...(view.advance ? [`This is an advance bill, priced for ${view.levelName}.`] : []),
    ],
    confirmLabel: "Confirm",
    save: async () => {
      // The endpoint replaces the whole bill, so everything else goes back exactly as it was read.
      await saveStudentBillAdjustments(
        studentId,
        termId,
        view.fees
          .map((row) =>
            row.feeId === feeId
              ? { ...row, overrideAmount: amount, thisTermOnly: !everyTerm }
              : row,
          )
          .filter((row) => row.selected || row.overrideAmount != null)
          .map((row) => ({
            feeId: row.feeId,
            selected: row.selected,
            overrideAmount: row.overrideAmount ?? null,
            thisTermOnly: row.thisTermOnly,
          })),
        [...view.extras]
          .sort((a, b) => a.position - b.position)
          .map((extra) => ({
            label: extra.label,
            amount: extra.amount,
            thisTermOnly: extra.thisTermOnly,
          })),
        view.transport.routeId,
        view.transport.direction,
      );
      return { message: `${fee.feeName} is now ${money(amount)} for ${view.studentName}.` };
    },
  };
}

function adjustedAmount(args: Args, fee: StudentBillFeeRow): number {
  const percentOff = optionalNumber(args, "percent_off", 0.01, 100);
  const amountOff = optionalNumber(args, "amount_off", 0.01, MAX_AMOUNT);
  const newAmount = optionalNumber(args, "new_amount", 0, MAX_AMOUNT);
  if ([percentOff, amountOff, newAmount].filter((value) => value !== undefined).length !== 1) {
    throw new ToolError("Give exactly one of percent_off, amount_off or new_amount.");
  }
  if (newAmount !== undefined) {
    return toCents(newAmount);
  }
  if (fee.standardAmount == null) {
    throw new ToolError(`${fee.feeName} has no standard price to take a discount from.`);
  }
  const reduced =
    percentOff !== undefined
      ? (fee.standardAmount * (100 - percentOff)) / 100
      : fee.standardAmount - amountOff!;
  if (reduced < 0) {
    throw new ToolError(`The discount is more than the price of ${fee.feeName}.`);
  }
  return toCents(reduced);
}

const toCents = (amount: number) => Math.round(amount * 100) / 100;

function publishedNote(termNames: string): string {
  return `Bills for ${termNames} are already published. Guardians will see the new amount in KDLMS, but any bill already emailed does not change.`;
}

async function feeById(id: string): Promise<FeeView> {
  const fee = (await listFees()).find((candidate) => candidate.id === id);
  if (!fee) {
    throw new ToolError("There is no fee item with that id.");
  }
  return fee;
}

/** Only the fields that differ, or an error for the model when none do. */
export function changedRows(fields: [label: string, before: string, after: string][]): CardRow[] {
  const rows = fields
    .filter(([, before, after]) => before !== after)
    .map(([label, before, after]) => ({ label, before: before || "Not set", after }));
  if (rows.length === 0) {
    throw new ToolError("That would change nothing.");
  }
  return rows;
}
