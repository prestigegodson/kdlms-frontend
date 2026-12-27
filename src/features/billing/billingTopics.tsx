import type { ReactNode } from "react";
import type { Role } from "@/api/types";
import { can } from "@/auth/permissions";
import type { BillingTab } from "@/features/billing/billingTabs";
import { Bullets, Steps, Tip, Ui } from "@/features/billing/components/HelpText";

export interface BillingTopic {
  id: string;
  title: string;
  /** One line telling the AI Agent when to use this topic. Not shown on screen. */
  summary: string;
  /** The tab it describes. */
  tab: BillingTab;
  /** `data-tour` names of the controls it mentions, for the AI Agent to highlight. */
  targets?: string[];
  body: ReactNode;
}

/** The caller's Fees & Bills permissions, which decide the topics and steps they see. */
export function billingAccess(role: Role | undefined, entitled: boolean): BillingAccess {
  return {
    manageFees: can.manageFees(role, entitled),
    manageSettings: can.manageBillingSettings(role, entitled),
    managePrices: can.manageFeePrices(role, entitled),
    manageTransport: can.manageTransport(role, entitled),
    managePayments: can.manageFeePayments(role, entitled),
    manageAdvanceBills: can.manageAdvanceBills(role, entitled),
    prospectiveBills: can.generateProspectiveBills(role, entitled),
    editStudentBills: can.editStudentBills(role, entitled),
    publishBills: can.publishBills(role, entitled),
  };
}

interface BillingAccess {
  manageFees: boolean;
  manageSettings: boolean;
  managePrices: boolean;
  manageTransport: boolean;
  managePayments: boolean;
  manageAdvanceBills: boolean;
  prospectiveBills: boolean;
  editStudentBills: boolean;
  publishBills: boolean;
}

/** The guide's topics, in the order a school sets billing up. Each shows only to roles that can use it. */
export function billingTopics(access: BillingAccess): BillingTopic[] {
  const all: (BillingTopic | false)[] = [
    {
      id: "overview",
      title: "How it all fits together",
      summary: "The billing cycle from set-up to carrying balances forward.",
      tab: "bills",
      body: (
        <>
          <p>Billing follows the same cycle every term:</p>
          <Steps>
            <li>
              <b>Set up</b> your currency, bank accounts and fees (once, then update as needed).
            </li>
            <li>
              <b>Price</b> the fees for each branch and session.
            </li>
            <li>
              <b>Check and publish</b> the term's bills so parents can see and download them.
            </li>
            <li>
              <b>Review payments</b> parents send in, or record payments made at the school.
            </li>
            <li>
              <b>Carry forward</b>: unpaid balances move to the next term's bill, and overpayments
              become credit.
            </li>
          </Steps>
          <Tip>Pick a topic from the Help menu at any time to jump straight to it.</Tip>
        </>
      ),
    },
    access.manageSettings && {
      id: "settings",
      title: "Settings: currency and bank details",
      summary: "Set the currency, bank accounts and payment instructions printed on bills.",
      tab: "settings",
      targets: ["billing-save-settings"],
      body: (
        <>
          <p>Everything here is printed on every bill.</p>
          <Steps>
            <li>
              Open the <Ui>Settings</Ui> tab.
            </li>
            <li>
              Enter the <Ui>Currency</Ui> code, e.g. NGN.
            </li>
            <li>
              Tap <Ui>Add bank account</Ui> for each account parents can pay into. Use the arrows to
              set their order.
            </li>
            <li>
              Under <Ui>Instructions</Ui>, add anything parents should know, such as payment
              deadlines or what to write as the payment reference.
            </li>
            <li>
              Tap <Ui>Save settings</Ui>.
            </li>
          </Steps>
        </>
      ),
    },
    {
      id: "fees",
      title: "Fees: what the school charges for",
      summary: "Add or change fees and other payment items, and choose who pays optional ones.",
      tab: "fees",
      targets: access.manageFees ? ["billing-add-fee"] : [],
      body: (
        <>
          <p>
            The <Ui>Fees</Ui> tab lists every fee by name. Amounts are set on the Prices tab, not
            here.
          </p>
          <Bullets>
            <li>
              <b>Compulsory</b> fees are charged to every pupil in the classes the fee applies to.
            </li>
            <li>
              <b>Optional</b> fees (e.g. swimming) are only charged to pupils who are opted in.
            </li>
            <li>
              A fee is charged either every session in the terms you pick, or <b>once</b>, in the
              pupil&apos;s own admission term (e.g. an admission fee).
            </li>
            <li>
              <b>Other payment items</b> (e.g. a Christmas party) are things parents can pay for
              outside the bill. They never count toward the term&apos;s fees.
            </li>
          </Bullets>
          {access.manageFees ? (
            <Steps>
              <li>
                Tap <Ui>Add fee</Ui>.
              </li>
              <li>
                Choose the <Ui>Kind</Ui>: <Ui>Standard fee</Ui>, or <Ui>School bus (transport)</Ui>{" "}
                for the bus fee (only one per school).
              </li>
              <li>
                Give it a <Ui>Name</Ui>, choose when it <Ui>Applies</Ui>, which <Ui>Terms</Ui> and
                which <Ui>Classes</Ui>, and whether it is compulsory. Tick <Ui>Per term</Ui> if the
                price differs from term to term.
              </li>
              <li>
                To see or change who is opted into an optional fee, open the fee&apos;s{" "}
                <Ui>Actions</Ui> menu and choose <Ui>Pupils</Ui>.
              </li>
              <li>
                Add other payment items with <Ui>Add item</Ui>. A suggested amount is optional.
              </li>
            </Steps>
          ) : (
            <p>Only the school admin can add or change fees. You can view them here.</p>
          )}
        </>
      ),
    },
    access.managePrices && {
      id: "prices",
      title: "Prices: how much each fee costs",
      summary: "Set how much each fee costs per class, or copy last session's prices.",
      tab: "prices",
      targets: ["billing-copy-prices"],
      body: (
        <>
          <p>Prices are set for each branch and session, by class.</p>
          <Steps>
            <li>
              Open the <Ui>Prices</Ui> tab and choose the branch and <Ui>Session</Ui>.
            </li>
            <li>
              Tap a fee to price it. Enter the amount for each class, or use <Ui>Set all to</Ui> to
              give every class the same amount, then <Ui>Apply</Ui>.
            </li>
            <li>
              A fee marked <Ui>Not fully priced</Ui> still has a class without a price.
            </li>
            <li>
              To reuse last session&apos;s prices, tap <Ui>Copy from another session</Ui>, choose
              the <Ui>Source session</Ui> and branches, then <Ui>Copy prices</Ui>.
            </li>
          </Steps>
          <Tip>
            A compulsory fee with no price for a class is not charged to that class, so price
            everything before publishing.
          </Tip>
        </>
      ),
    },
    access.manageTransport && {
      id: "transport",
      title: "Transport: the school bus",
      summary: "Set up bus routes and fares, and choose which pupils ride.",
      tab: "transport",
      targets: ["billing-add-route", "billing-copy-fares"],
      body: (
        <>
          <p>
            The <Ui>Transport</Ui> tab has three parts, for one branch and session at a time.
          </p>
          <Steps>
            <li>
              <b>Routes</b>: tap <Ui>Add route</Ui> for each pickup area.
            </li>
            <li>
              <b>Fares</b>: enter each route&apos;s <Ui>One way</Ui> and <Ui>Two ways</Ui> fare.
              Leave a direction blank to stop offering it. <Ui>Copy from another session</Ui> reuses
              last session&apos;s fares.
            </li>
            <li>
              <b>Riders</b>: pick a classroom, then set each pupil&apos;s <Ui>Route</Ui> and{" "}
              <Ui>Direction</Ui>, or <Ui>Not riding</Ui>.
            </li>
          </Steps>
          <p>A rider&apos;s fare is added to their bill as one more line.</p>
        </>
      ),
    },
    {
      id: "bills",
      title: "Bills: checking and publishing",
      summary:
        "Check and publish bills. Change one pupil's bill: give a discount or scholarship, waive a fee or add a charge.",
      tab: "bills",
      targets: [
        "billing-filters",
        ...(access.editStudentBills ? ["billing-edit-bill"] : []),
        ...(access.publishBills ? ["billing-publish"] : []),
      ],
      body: (
        <>
          <Steps>
            <li>
              Open the <Ui>Bills</Ui> tab and choose the branch, session, term and class.
            </li>
            <li>
              Each pupil&apos;s row shows a status badge (<Ui>Unpaid</Ui>,{" "}
              <Ui>Pending confirmation</Ui>, <Ui>Part-paid</Ui>, <Ui>Paid in full</Ui> or{" "}
              <Ui>Credit</Ui>) and these amounts:
              <Bullets>
                <li>
                  <Ui>Total</Ui>: this term&apos;s bill
                </li>
                <li>
                  <Ui>Paid</Ui>: confirmed payments, plus anything pending
                </li>
                <li>
                  <Ui>Balance</Ui>: what&apos;s left on this term
                </li>
                <li>
                  <Ui>Outstanding</Ui>: unpaid from earlier terms
                </li>
                <li>
                  <Ui>Total due</Ui>: balance plus outstanding
                </li>
              </Bullets>
            </li>
            <li>Tap a pupil to see their full bill. You can download it as a PDF from there.</li>
            {access.editStudentBills && (
              <li>
                To change one pupil&apos;s bill, tap <Ui>Edit bill</Ui>. You can override any
                fee&apos;s amount, tick or untick their optional fees, change their bus route, or{" "}
                <Ui>Add charge</Ui> for something extra (this term only, or recurring). Then{" "}
                <Ui>Save</Ui>. Parents only see final amounts, never a &quot;discount&quot;.
              </li>
            )}
            <li>
              To download every bill in the class at once, use <Ui>Download ZIP</Ui>.
            </li>
            {access.publishBills && (
              <li>
                When the bills are right, tap <Ui>Publish bills</Ui>. KDLMS first warns you about
                anything missing, such as an unpriced fee. Once published, parents can see and
                download their child&apos;s bill.
              </li>
            )}
            {access.publishBills && (
              <li>
                Pupils admitted after publishing can be sent theirs with{" "}
                <Ui>Send bills to new pupils</Ui>. <Ui>Unpublish</Ui> hides the term&apos;s bills
                from parents again.
              </li>
            )}
          </Steps>
        </>
      ),
    },
    access.managePayments && {
      id: "payments",
      title: "Payments: reviewing and recording",
      summary: "Confirm or reject payments parents sent, record a payment, or correct one.",
      tab: "payments",
      targets: ["billing-record-payment"],
      body: (
        <>
          <p>
            When a parent logs a payment with proof on their Fees page, it waits on the{" "}
            <Ui>Payments</Ui> tab until you review it. The number on the tab shows how many are
            waiting.
          </p>
          <Steps>
            <li>Open a pending payment and look at the proof of payment.</li>
            <li>
              For each child, choose <Ui>Confirm</Ui> or <Ui>Reject</Ui>. When confirming, check the{" "}
              <Ui>Confirmed amount</Ui> and choose <Ui>Part payment</Ui> or <Ui>Paid in full</Ui>.
              When rejecting, give a reason; the parent sees it.
            </li>
            <li>
              Tap <Ui>Submit review</Ui>. The parent is told, and a receipt is issued for what you
              confirmed.
            </li>
          </Steps>
          <p>
            <b>A parent paid at the school?</b> Tap <Ui>Record payment</Ui>, pick the pupil or
            pupils and amounts, then <Ui>Record &amp; confirm</Ui> (or <Ui>Save as pending</Ui> to
            review later).
          </p>
          <p>
            <b>Made a mistake on a confirmed payment?</b> Open the pupil&apos;s bill and use{" "}
            <Ui>Correct amount</Ui> or <Ui>Void</Ui>.
          </p>
          <p>
            Filter by status, method, date or type (<Ui>School fees</Ui> or <Ui>Other payments</Ui>
            ), search by pupil or payer, and use <Ui>Export CSV</Ui> for your records. The summary
            at the top shows what&apos;s billed, confirmed, pending and outstanding for the term.
          </p>
          <Tip>
            Choosing <Ui>Paid in full</Ui> when a little is still owed closes the term anyway. The
            rest shows on the bill as &quot;Less: settled by the school&quot;.
          </Tip>
        </>
      ),
    },
    {
      id: "outstanding",
      title: "Outstanding balances from earlier terms",
      summary: "Find who owes from earlier terms and how the debt carries forward.",
      tab: "bills",
      targets: ["billing-filters"],
      body: (
        <>
          <p>
            When you publish a new term&apos;s bills, anything still unpaid from earlier{" "}
            <b>published</b> terms is carried forward. You don&apos;t add it by hand.
          </p>
          <Steps>
            <li>
              On the <Ui>Bills</Ui> tab, choose the <b>current</b> term and a class. The{" "}
              <Ui>Outstanding</Ui> column shows what each pupil owes from earlier terms.
            </li>
            <li>
              Tick <Ui>Owing from earlier terms</Ui> to list only those pupils.
            </li>
            <li>
              Tap a pupil. Their bill has a line per unpaid term, e.g. &quot;Outstanding – First
              Term 2025/2026&quot;, then the <Ui>Total due</Ui>. Parents see the same lines.
            </li>
          </Steps>
          <p>
            <b>To see the debt in the term it was owed</b>, change the term on the <Ui>Bills</Ui>{" "}
            tab to that earlier term. The <Ui>Balance</Ui> column and status badge show what is
            still unpaid there.
          </p>
          {access.managePayments && (
            <p>
              When a payment comes in, it pays the <b>oldest unpaid term first</b>, then the current
              term. The payment form shows &quot;Left to pay … including … from earlier terms&quot;.
            </p>
          )}
        </>
      ),
    },
    access.managePayments && {
      id: "credit",
      title: "Overpayments and credit",
      summary: "Use, or undo the use of, money a parent overpaid.",
      tab: "bills",
      targets: ["billing-filters"],
      body: (
        <>
          <p>
            If a parent pays more than a term&apos;s bill, the extra is kept as <b>credit</b> for
            that pupil. It is not used automatically; you choose where it goes.
          </p>
          <Steps>
            <li>
              On the <Ui>Bills</Ui> tab, open the pupil. A pupil who overpaid shows a{" "}
              <Ui>Credit</Ui> badge.
            </li>
            <li>
              Under <b>Payments</b>, the <b>Credit wallet</b> shows how much credit there is and
              which term it was overpaid in.
            </li>
            <li>
              Tap <Ui>Apply credit</Ui>, choose the term to pay under <Ui>Apply to</Ui>, check the{" "}
              <Ui>Amount</Ui>, choose <Ui>Part payment</Ui> or <Ui>Paid in full</Ui>, then{" "}
              <Ui>Apply credit</Ui>.
            </li>
          </Steps>
          <p>
            That term&apos;s bill now shows &quot;Less: credit brought forward&quot;. To undo it,
            tap <Ui>Reverse</Ui> in the wallet&apos;s history and give a reason; the term owes the
            amount again.
          </p>
        </>
      ),
    },
    access.manageAdvanceBills && {
      id: "advance",
      title: "Advance bills: billing before promotion",
      summary: "Bill next session's fees before pupils are promoted.",
      tab: "advance",
      targets: ["billing-filters"],
      body: (
        <>
          <p>
            Use this to bill next session&apos;s fees before pupils have been promoted. For example,
            bill this year&apos;s Primary 3 pupils at Primary 4 prices.
          </p>
          <Steps>
            <li>
              Open <Ui>Advance bills</Ui>. Choose the branch, a class in the current session, and
              the upcoming session.
            </li>
            <li>
              Under <Ui>Billing class</Ui>, choose the class they will be billed at, then{" "}
              <Ui>Save</Ui>.
            </li>
            <li>
              Pick a term to see the bills it would generate. <Ui>Exclude</Ui> any pupil who
              shouldn&apos;t be billed, or use <Ui>Edit bill</Ui>.
            </li>
            <li>
              Bills are sent when that term is published on the <Ui>Bills</Ui> tab.
            </li>
          </Steps>
        </>
      ),
    },
    access.prospectiveBills && {
      id: "prospective",
      title: "Prospective bill: a quote for a new child",
      summary: "Quote fees for a child who isn't admitted yet.",
      tab: "prospective",
      targets: ["billing-preview-quote"],
      body: (
        <>
          <p>For a child who isn&apos;t admitted yet, e.g. when a parent asks what fees will be.</p>
          <Steps>
            <li>
              Open <Ui>Prospective bill</Ui> and pick the branch, class, session and term.
            </li>
            <li>
              Enter the <Ui>Child&apos;s full name</Ui>. Adjust fees or bus route, or{" "}
              <Ui>Add charge</Ui>, if needed.
            </li>
            <li>
              Tap <Ui>Preview</Ui>, then <Ui>Download PDF</Ui> or <Ui>Email guardian</Ui>.
            </li>
          </Steps>
          <p>Nothing is saved; this is a one-off quote.</p>
        </>
      ),
    },
    {
      id: "faq",
      title: "Common questions",
      summary: "Why a parent can't see a bill, a fee is missing, and similar problems.",
      tab: "bills",
      body: (
        <Bullets>
          <li>
            <b>Why can&apos;t a parent see their bill?</b> The term&apos;s bills aren&apos;t
            published yet for that branch.
          </li>
          <li>
            <b>Why is there no outstanding amount from last term?</b> Only published terms carry
            forward. Check that the earlier term was published.
          </li>
          <li>
            <b>Why is a pupil&apos;s bill missing a fee?</b> The fee may have no price for their
            class, or, if optional, they may not be opted in.
          </li>
          <li>
            <b>Can parents see edits I make to a bill?</b> They see the final amounts only.
          </li>
          <li>
            <b>A payment was confirmed by mistake.</b> Use <Ui>Void</Ui> or <Ui>Correct amount</Ui>{" "}
            on the pupil&apos;s bill.
          </li>
        </Bullets>
      ),
    },
  ];
  return all.filter((topic): topic is BillingTopic => topic !== false);
}
