export interface TutorGuide {
  id: string;
  title: string;
  summary: string;
  /** The nav item it describes. The guide is offered only when that item is visible. */
  href: string;
  /** `data-tour` names the Agent can highlight on that screen. */
  targets: string[];
  steps: string[];
}

/**
 * The tutor portal's how-to text, which the AI Agent answers from. Use the exact on-screen wording,
 * and update it when a tutor screen changes.
 */
export const TUTOR_GUIDES: TutorGuide[] = [
  {
    id: "tutor.classes",
    title: "Classes",
    summary:
      "Create, edit, archive or delete a class, and set its weekly schedule and meeting link.",
    href: "/tutor/classes",
    targets: ["page-actions"],
    steps: [
      'To create a class, open "Classes" and tap "New class". It is unavailable once you reach your plan\'s class limit.',
      'Enter the "Name", then "Subject" and "Description" if you want them, and the "Starts on" date. Leave "Ends on" blank for a class with no end date.',
      'Under "Where sessions are held", choose "Platform Video Conferencing" if your plan includes it, or "Google Meet or Zoom link" and paste the "Meeting link". Then tap "Create class".',
      'To set the weekly schedule, open the class from the list. Under "Weekly schedule", tap "Add session" beside a day, set the start time and minutes, then tap "Save schedule".',
      'To change a class, open it and choose "Edit details" from its "Actions" menu. The same menu has "Archive" and "Delete". An archived class has no upcoming sessions until you choose "Restore".',
    ],
  },
  {
    id: "tutor.sessions",
    title: "Sessions",
    summary: "See, add, start, reschedule or cancel sessions, and check session attendance.",
    href: "/tutor/sessions",
    targets: ["page-header"],
    steps: [
      '"Sessions" shows your sessions across every class. Switch between "Calendar" and "List", or pick one class.',
      'Repeating sessions come from a class\'s "Weekly schedule". Open "Classes", then the class, to change it.',
      'To add a single extra session, open "Classes", then the class, and tap "Add one-off session" under "Upcoming sessions". Set the "Date", "Start time" and "Minutes".',
      'To move or cancel one session, open its actions menu and choose "Reschedule" or "Cancel session". The rest of the schedule stays the same.',
      'When a session can be joined, a "Start" button shows beside it. "Attendance" is in the same actions menu once it is available.',
    ],
  },
  {
    id: "tutor.learners",
    title: "Learners",
    summary:
      "Add or remove learners, enroll them in classes, resend invitations and reset passwords.",
    href: "/tutor/learners",
    targets: ["page-actions"],
    steps: [
      'Open "Learners" and tap "Add learner".',
      'Choose whether the learner is an adult or a child, then enter the "First name" and "Last name". Enter an "Email" for an adult or the "Guardian\'s email" for a child.',
      'Under "Enroll in classes (optional)", tick their classes, then tap "Add learner". They or their guardian are emailed an invitation. If your plan has no guardian access, a child gets a login id and temporary password to share instead.',
      'To enroll someone already on your list, open "Classes", then the class, and tap "Enroll learners".',
      'Each learner\'s actions menu can include "Resend invitation", "Reset password" and "Remove learner".',
    ],
  },
  {
    id: "tutor.join-requests",
    title: "Join requests",
    summary:
      "Accept or dismiss people who asked to join from your public page, and turn requests on.",
    href: "/tutor/join-requests",
    targets: ["page-header"],
    steps: [
      '"Join requests" lists people who asked to join from your public profile page. Use "Show" to see pending, added or dismissed requests.',
      'Tap "Add as learner" to accept someone. Check their details, choose their classes and tap "Add learner".',
      'Tap "Dismiss" to turn a request down.',
      'To start receiving requests, open "Profile" and turn on "Accept join requests" for your public page, then share its link.',
    ],
  },
  {
    id: "tutor.messages",
    title: "Messages",
    summary: "Message one learner or their guardian, or announce something to a whole class.",
    href: "/tutor/messages",
    targets: ["page-header"],
    steps: [
      'Open "Messages" and choose the "Class".',
      "Choose a learner to open your conversation, type your message and send it.",
      'To tell the whole class something, tap "Announce", write the "Announcement" and tap "Send announcement". Each learner, or their guardian, gets their own copy by email and in their messages.',
      "Only learners enrolled in the class are listed.",
    ],
  },
  {
    id: "tutor.quizzes",
    title: "Quizzes",
    summary: "Create an auto-marked quiz, add questions, publish it and see results.",
    href: "/tutor/quizzes",
    targets: ["page-actions"],
    steps: [
      'Open "Quizzes", choose the "Class" and tap "New quiz".',
      'Enter the "Title" and any "Instructions". Set when it "Opens" and "Closes". Tick "Timed" to set a "Duration (minutes)".',
      "Save the quiz's details first. You can then add questions, each with its type, points, prompt and answer.",
      'Tap "Publish" when it is ready. Learners take it in their own portal and it is marked automatically.',
      'Open the quiz and tap "Results" to see how learners did.',
    ],
  },
  {
    id: "tutor.lesson-notes",
    title: "Lesson notes",
    summary: "Write a lesson note for a class, by hand or with AI, and share it with learners.",
    href: "/tutor/lesson-notes",
    targets: ["page-actions"],
    steps: [
      'Open "Lesson notes", choose the "Class" and tap "New note".',
      'Enter the "Topic". Add a "Session date (optional)" if the note is for one day.',
      'Write it in the "Structured form" or as a "Free-form document". "Generate with AI" shows if your plan includes it.',
      'Save it, then tap "Publish" to share it with the class. After that, learners see each change as soon as you save it. "Unpublish" hides it again.',
    ],
  },
  {
    id: "tutor.resources",
    title: "Resources",
    summary: "Share notes, PDFs, audio and videos with a class.",
    href: "/tutor/resources",
    targets: ["page-actions"],
    steps: [
      'Open "Resources", choose the "Class" and tap "Add resource".',
      'Choose the "Type", such as "Rich text note", "PDF document" or "YouTube video". Audio and mp4 video show only if your plan includes them.',
      'Enter the "Title", then add the content, file or link. You can limit when it is available with "Available from" and "Available until". Tap "Add resource".',
      'A new resource is a draft. Choose "Publish" from its actions menu so learners can see it.',
      'The same menu has "Preview", "Edit", "Unpublish" and "Archive" when they apply.',
    ],
  },
  {
    id: "tutor.billing",
    title: "Plan & billing",
    summary: "See, buy, change or renew your KDLMS plan, use a coupon or stop auto-renewal.",
    href: "/tutor/billing",
    targets: ["page-header"],
    steps: [
      'Open "Plan & billing". "Current plan" shows your plan and when it ends.',
      'Under "Plans", choose "Monthly" or "Annual", then tap the button on the plan you want.',
      'Enter a "Coupon code" and tap "Apply" if you have one, then tap the pay button. You pay by card through Paystack.',
      'Turn "Renew automatically" on or off under "Current plan". When it is off, your plan stays active until its end date.',
    ],
  },
];
